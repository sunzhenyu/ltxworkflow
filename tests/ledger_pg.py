"""Run from any directory with python3 tests/ledger_pg.py. Never uses an existing cluster."""
import json
import os
from pathlib import Path
import shutil
import subprocess as sp
import tempfile
import time

MIGRATIONS = Path(__file__).resolve().parents[1] / "supabase" / "migrations"
BASE = [
    "create_subscription_tables", "20260427_add_pro_until",
    "20260505_create_workflow_packs", "20260506_create_credits_and_generations",
    "20260508_credit_transactions_idempotency", "20260509_add_fal_queue_urls",
    "20260510_reduce_welcome_credits", "20260703_reduce_welcome_credits_to_5",
]
PAUSE = ["20261226_retire_welcome", "20261227_verified_credits"]


def check(actual, expected, label):
    if actual != expected:
        raise AssertionError(f"{label}: expected {expected!r}, got {actual!r}")
    print(f"PASS {label}: {actual}")


def exercise(root):
    # No inherited PG*, service file, home directory, user psqlrc or password prompt.
    env = dict(PATH=os.environ["PATH"], HOME=str(root), LC_ALL="C", PGCONNECT_TIMEOUT="3")
    data = root / "data"
    ctl = ["pg_ctl", "-D", str(data), "-w"]
    client = ["psql", "-XqAtw", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose",
              "-h", str(root), "-p", "56432", "-U", "qa_owner", "-d", "postgres"]

    def run(*command):
        sp.run(command, env=env, check=True, stdout=sp.DEVNULL)

    def sql(statement, role="service_role", expected_error=None):
        result = sp.run(client, input=f"SET ROLE {role};\n{statement}\n", text=True,
                        env=env, capture_output=True, timeout=15)
        if expected_error:
            if result.returncode and f"ERROR:  {expected_error}:" in result.stderr:
                return expected_error
            raise AssertionError(f"Expected {expected_error}, got {result.stderr or result.stdout}")
        if result.returncode:
            raise AssertionError(result.stderr)
        return result.stdout.strip()

    def migrate(names):
        for name in names:
            sql("BEGIN;\n" + (MIGRATIONS / (name + ".sql")).read_text() + "\nCOMMIT;", "qa_owner")

    run("initdb", "-D", str(data), "-U", "qa_owner", "--auth-host=reject",
        "--auth-local=trust", "--no-locale", "--encoding=UTF8")
    with (data / "postgresql.conf").open("a") as config:
        config.write(f"""
listen_addresses = ''
port = 56432
unix_socket_directories = '{root}'
unix_socket_permissions = 0700
statement_timeout = 10000
idle_in_transaction_session_timeout = 15000
""")
    try:
        run(*ctl, "-l", str(root / "log"), "start")
        check(sql("select current_setting('listen_addresses')='' and inet_server_addr() is null "
                  "and current_setting('unix_socket_permissions')='0700';", "qa_owner"), "t", "socket only")
        print("PostgreSQL", sql("show server_version;", "qa_owner"))
        sql("create role anon; create role authenticated; create role service_role;", "qa_owner")
        migrate(BASE)
        sql("""
        -- Model pre-existing API grants explicitly. No managed auth or storage schema required.
        grant select, insert, update, delete on user_credits, credit_transactions,
          generations, user_subscriptions to anon, authenticated, service_role;
        grant execute on all functions in schema public to anon, authenticated, service_role;
        select get_or_init_credits('mixed');
        select grant_credits('mixed', 10, 'purchase', 'old-order');
        select try_deduct_credits('mixed', 6, 'spend');
        insert into user_subscriptions(user_id, subscription_id, status) values ('mixed','old-sub','active');
        insert into generations(id,user_id,mode,model,resolution,duration_seconds,status,credits_charged)
        values ('00000000-0000-0000-0000-000000000001','mixed','i2v','fake','1080p',6,'running',6);
        """, "qa_owner")
        history = """select jsonb_agg(to_jsonb(t)-'paid_debit' order by id) from credit_transactions t;
                     select to_jsonb(g) from generations g;
                     select to_jsonb(s) from user_subscriptions s;
                     select user_id,balance,created_at,updated_at from user_credits;"""
        before = sql(history)
        migrate(PAUSE)
        check(sql(history) == before, True, "preserved rows, balances, orders, jobs and subscriptions")
        check(sql("select get_or_init_credits('new');"), "0", "new account balance")
        check(sql("select count(*) from user_credits where user_id='new';"), "0", "no welcome row")
        cases(sql, migrate, client, env)
    finally:
        if (data / "postmaster.pid").exists():
            run(*ctl, "stop", "-m", "fast")
        if (data / "postmaster.pid").exists():
            raise RuntimeError("Temporary server still running")


def cases(sql, migrate, client, env):
    def race(first, second, label, conflict=False):
        # Deliberately leave A uncommitted until PostgreSQL reports B waiting on A.
        # Both psql sessions target only the generated socket and drop to service_role.
        with sp.Popen(client, env=env, stdin=sp.PIPE, stdout=sp.PIPE, stderr=sp.PIPE,
                      text=True) as a, sp.Popen(client, env=env, stdin=sp.PIPE, stdout=sp.PIPE,
                                                stderr=sp.PIPE, text=True) as b:
            try:
                for proc in (a, b):
                    proc.stdin.write("set role service_role; select pg_backend_pid();\n")
                    proc.stdin.flush()
                pid_a, pid_b = int(a.stdout.readline()), int(b.stdout.readline())
                a.stdin.write(f"begin; {first};\n")
                a.stdin.flush()
                result_a = a.stdout.readline().strip()
                b.stdin.write(second + ";\n")
                b.stdin.flush()
                until = time.monotonic() + 5
                while sql(f"select {pid_a}=any(pg_blocking_pids({pid_b}));", "qa_owner") != "t":
                    if time.monotonic() > until:
                        raise AssertionError(label + " did not contend")
                    time.sleep(0.02)
                a.stdin.write("commit;\n")
                _, err_a = a.communicate(timeout=5)
                result_b, err_b = b.communicate(timeout=5)
                if a.returncode:
                    raise AssertionError(err_a)
                if conflict:
                    if not b.returncode or "ERROR:  23505:" not in err_b:
                        raise AssertionError("Expected unique constraint rollback " + err_b)
                    result_b = "23505"
                elif b.returncode:
                    raise AssertionError(err_b)
                print("PASS concurrent lock wait:", label)
                return result_a, result_b.strip()
            finally:
                for proc in (a, b):
                    if proc.poll() is None:
                        proc.terminate()

    def credit(account, amount, reason, ref):
        return f"select apply_paid_credit('{account}',{amount},'{reason}','{ref}')"

    def balance(account):
        return sql(f"select balance,paid_balance,billing_hold from user_credits where user_id='{account}'")

    def job(num):
        return f"00000000-0000-0000-0000-{num:012d}"

    def reject(statement, label, state="P0001", role="service_role"):
        check(sql(statement, role, state), state, label)

    for role in ("anon", "authenticated", "service_role"):
        reject("select grant_credits('mixed',6,'purchase','retired')", role+" legacy grant", "42501", role)
        reject("select try_deduct_credits('mixed',6,'spend','retired')", role+" legacy debit", "42501", role)
        if role != "service_role":
            reject(credit("mixed", 6, "purchase", "retired"), role+" paid RPC", "42501", role)
            check(sql("""select bool_or(has_table_privilege(current_user,t,priv))
                         from unnest(array['user_credits','credit_transactions','generations','user_subscriptions']) t
                         cross join unnest(array['SELECT','INSERT','UPDATE','DELETE']) priv""", role),
                  "f", role+" no direct account or ledger access")
    reject("update user_credits set paid_balance=balance+1", "paid cannot exceed total", "23514")
    check(sql(credit("mixed", 6, "spend", job(2))), "-1", "unverified legacy blocked")
    check(balance("mixed"), "9|0|f", "legacy preserved")
    check(sql(credit("new", 6, "spend", job(3))), "-1", "no credit for new user")
    check(balance("new"), "0|0|f", "no spendable gift")
    sql(credit("mixed", 5, "purchase", "small-pack"))
    check(sql(credit("mixed", 6, "spend", job(4))), "-1", "no gift top-up")
    check(balance("mixed"), "14|5|f", "insufficient spend unchanged")
    sql(credit("mixed", 1, "purchase", "top-up"))
    check(race(credit("mixed", 6, "spend", job(5)), credit("mixed", 6, "spend", job(6)),
               "last paid credits"), ("0", "-1"), "only first debit committed")
    check(balance("mixed"), "9|0|f", "preserved unverified portion")

    for ref in ("creem-checkout-order", "creem-sub-renew-sub_demo-2026-01-01T00:00:00.000Z"):
        grant = credit("buyer", 60, "purchase", ref)
        check(race(grant, grant, ref, conflict=True), ("60" if "checkout" in ref else "120", "23505"),
              "single committed grant")
        reject(grant, "sequential replay rolled back", "23505")
        reject(credit("other", 60, "purchase", ref), "order cannot transfer", "23505")
        check(sql(f"select count(*),sum(delta) from credit_transactions where ref_id='{ref}'"),
              "1|60", "one ledger conversion")
    check(balance("buyer"), "120|120|f", "replays did not increment balance")
    check(sql("select count(*) from user_credits where user_id='other'"), "0", "losing insert rolled back")
    grant = credit("buyer", 60, "purchase", "retry-order")
    sql(f"begin; {grant}; rollback;")
    check(balance("buyer"), "120|120|f", "rollback before delivery")
    check(sql(grant), "180", "retry after rollback")
    reject(credit("mixed", 6, "refund", job(6)), "no refund for rejected spend")
    reject(credit("buyer", 6, "refund", job(5)), "wrong owner")
    reject(credit("mixed", 5, "refund", job(5)), "wrong amount")
    check(balance("mixed"), "9|0|f", "invalid claims did not reserve refund")
    refund = credit("mixed", 6, "refund", job(5))
    check(race(refund, refund, "orphan debit reversal"), ("15", "15"), "one refund on insert failure")
    check(balance("mixed"), "15|6|f", "paid portion restored once")
    check(sql(credit("mixed", 6, "refund", job(5).replace("-", ""))), "15", "same UUID retry")
    reject(credit("mixed", 6, "spend", job(5)), "same job cannot spend twice")

    legacy = credit("mixed", 6, "refund", job(1))
    reject(legacy, "cannot refund running job")
    sql(f"update generations set status='failed' where id='{job(1)}'")
    check(sql(legacy), "21", "legacy refund replay")
    check(balance("mixed"), "21|6|f", "old unlinked refund restores total only")

    sql(credit("mixed", 6, "spend", job(7)))
    sql(f"""insert into generations(id,user_id,mode,model,resolution,duration_seconds,status,credits_charged)
            values ('{job(7)}','mixed','i2v','fake','1080p',6,'running',6)""")
    fail = f"update generations set status='failed' where id='{job(7)}' and status='running' returning status"
    # Synthetic constraint fails the final ledger write after the balance update.
    sql("alter table credit_transactions add constraint simulate_failure check(reason <> 'refund') not valid",
        "qa_owner")
    reject(fail, "refund insert failure", "23514")
    check(sql(f"select status from generations where id='{job(7)}'"), "running", "job remains retryable")
    check(balance("mixed"), "15|0|f", "failed transaction left no partial refund")
    sql("alter table credit_transactions drop constraint simulate_failure", "qa_owner")
    check(race(fail, fail, "failure polls"), ("failed", ""), "single transition on retry")
    check(sql(credit("mixed", 6, "refund", job(7))), "21", "repeat refund ignored")
    check(balance("mixed"), "21|6|f", "paid refund committed exactly once")
    check(sql("select count(*),sum(delta) from credit_transactions where reason='refund'"),
          "3|18", "legacy, insert failure, failed job")
    hold = """insert into user_credits(user_id,billing_hold) values ('mixed',true)
              on conflict(user_id) do update set billing_hold=excluded.billing_hold returning billing_hold"""
    check(race(hold, credit("mixed", 6, "spend", job(8)), "reversal hold"), ("t", "-1"),
          "hold wins before spend")
    sql(hold)
    sql(credit("mixed", 6, "purchase", "held-purchase"))
    check(balance("mixed"), "27|12|t", "hold survives new purchase")
    sql(credit("buyer", 6, "spend", job(9)))
    sql(f"""insert into generations(id,user_id,mode,model,resolution,duration_seconds,status,credits_charged)
            values ('{job(9)}','buyer','i2v','fake','1080p',6,'completed',6)""")
    reject(credit("buyer", 6, "refund", job(9)), "completed job cannot refund")
    check(balance("buyer"), "174|174|f", "completed job remains charged")
    migrate(PAUSE)
    check(balance("mixed"), "27|12|t", "migration rerun preserves verified credits and hold")
    check(sql("""select count(*) from user_credits u where balance <>
         coalesce((select sum(delta) from credit_transactions t where t.user_id=u.user_id),0)"""),
          "0", "unbalanced accounts")


    wallet=["20261228_creem_wallet"]
    migrate(wallet)
    rollback=(MIGRATIONS.parent / "rollback" / (wallet[0]+".sql")).read_text()
    sql("begin;"+rollback+"commit;", "qa_owner")
    check(sql("select to_regclass('public.creem_bindings') is null"), "t", "empty rollback")
    migrate(wallet)
    reject("select * from creem_bindings", "no client binding reads", "42501", "authenticated")
    reject("insert into reviewed_stills values(repeat('0',64),now())","no self approval","42501")
    sql("insert into creem_bindings(owner,store,customer,account) values ('u','s','cust_1','cca_1')")
    orders=["20261229_creem_orders"]
    migrate(orders)
    undo=(MIGRATIONS.parent/"rollback"/(orders[0]+".sql")).read_text()
    sql("begin;"+undo+"commit;","qa_owner")
    check(sql("select to_regclass('public.creem_orders') is null"), "t", "empty orders rollback")
    migrate(orders)
    reject("select * from creem_orders","private orders","42501","authenticated")
    order="insert into creem_orders values(gen_random_uuid(),'ch_mock','u','cca_1','s','prod_mock',60,499,true)"
    reject(order.replace("'u'","'other'"),"order ownership","23503")
    sql(order)
    reject(order,"duplicate checkout","23505")
    reject("begin;"+undo+"commit;","protect orders","P0001","qa_owner")
    reject(rollback,"protect existing bindings","P0001","qa_owner")
    event="insert into creem_events values('evt','refund.created','ref','cust_1') on conflict(id) do nothing"
    sql(event)
    check(sql("select held from creem_bindings"),"t","refund hold")
    sql("update creem_bindings set held=false")
    sql(event)
    check(sql("select held from creem_bindings"),"f","duplicate event ignored")
    insert="""insert into generations(user_id,mode,model,resolution,duration_seconds,wallet_owner,wallet_store,
          wallet_account,phase,credits_charged) values('mixed','i2v','fake','1080p',6,'u','s','cca_1','queued',6) returning phase"""
    check(race(insert,insert,"wallet single flight",True),("queued","23505"),"one active job")
    reject("update generations set status='failed' where phase='queued'","legacy refund guard","23514")
    sql("update generations set status='failed',phase='failed',credits_charged=0 where phase='queued'")
    check(balance("mixed"),"27|12|t","wallet job never credits legacy ledger")
    check(sql(insert),"queued","fresh attempt after reversal")

    name = "20261230_waffo"
    migrate([name])
    undo = (MIGRATIONS.parent/"rollback"/(name+".sql")).read_text()
    sql("begin;"+undo+"commit;", "qa_owner")
    migrate([name])
    reject("select * from waffo_entries", "private Waffo ledger", "42501", "authenticated")
    reject("update waffo_outputs set decision='allow'", "no app output approval", "42501")
    def order_w(n, mode="prod", owner="u"):
        sql(f"""insert into waffo_orders(ref,mode,store,owner,email,product,credits,cents)
        values('{job(n)}','{mode}','s','{owner}','test@example.invalid','PROD_x',60,499);
        update waffo_orders set session_id='cs_{n}' where ref='{job(n)}'""")
    def deliver(n, kind='order.completed', mode='prod', ev=None, facts=None):
        if kind == "checkout.completed":
            return f"select waffo_apply('{mode}','s','{job(n)}','ORD_{n}',null,'{kind}','cs_{n}','{{}}')"
        info = json.dumps(facts if facts is not None else {"charged":499})
        return f"select waffo_apply('{mode}','s','{job(n)}','ORD_{n}','PAY_{n}','{kind}','{ev or 'PAY_'+str(n)}','{info}')"
    def wallet(mode="prod"):
        return sql(f"select balance-reserved,reserved from waffo_wallets where mode='{mode}' and owner='u'")
    def refund(n, idx, amt, original=499):
        return deliver(n,"refund.succeeded",ev=f"REF_{n}_{idx}",facts={"refund":amt,"original":original})
    def dispute(n, at, status, filed=False):
        return deliver(n,"chargeback.filed" if filed else "chargeback.updated",ev=f"CHB_{n}_{at}",
                       facts={"case":f"CHB_{n}","status":status,"at":f"2026-01-0{at}T12:00:00Z"})
    def state(n):
        return sql(f"select state,remaining,review_reason,refunded_cents from waffo_orders where ref='{job(n)}'")
    def funded(n):
        order_w(n)
        sql(deliver(n,"checkout.completed"))
        sql(deliver(n))
    def spend(n,cost):
        sql(f"""insert into generations(id,user_id,mode,model,resolution,duration_seconds,waffo_owner,waffo_store,
        phase,credits_charged,quote,moderation_id,sift) values ('{job(n)}','mixed','i2v','fake','1080p',6,
        'u','s','debiting',0,{cost},'REQ_{n}','{{"action":"allow","requestId":"REQ_{n}"}}')""")
        return f"select waffo_charge('{job(n)}','u','s',false)"
    order_w(20, "test")
    reject(deliver(20), "test checkout cannot fund production", "P0002")
    reject(deliver(20,mode="test"), "no client fulfillment", "42501", "anon")
    grant_test = deliver(20,mode="test")
    race(grant_test,grant_test,"concurrent order delivery without checkout event")
    check(wallet("test"),"60|0","order alone grants before redirect")
    check(sql("select count(*) from waffo_entries where kind='pack'"),"1","one pack without session event")
    reject(deliver(20,"checkout.completed","test").replace("ORD_20","ORD_conflict"),
           "late conflicting checkout rejected","P0001")
    reject(deliver(20,mode="test",facts={"charged":539}),"conflicting payment replay","P0001")
    reject(deliver(20,mode="test").replace("PAY_20","PAY_conflict"),"same order second payment","P0001")
    sql(deliver(20,"checkout.completed","test"))
    check((wallet("test"),wallet()),("60|0",""),"isolated Test credits")
    order_w(21)
    sql(deliver(21,"checkout.completed"))
    check(wallet(),"","checkout alone does not grant")
    reject(deliver(21).replace("ORD_21","ORD_wrong"),"order conflicts with earlier checkout","P0001")
    grant=deliver(21)
    race(grant,grant,"Waffo replay")
    check(wallet(),"60|0","single Waffo grant")
    order_w(22,owner='other')
    reject(deliver(22).replace('PAY_22','PAY_21'),"payment cannot cross accounts","23505")
    reject("begin;"+undo+"commit;", "Waffo rollback preserves history", "P0001", "qa_owner")
    sql(f"""insert into generations(id,user_id,mode,model,resolution,duration_seconds,waffo_owner,waffo_store,
      phase,credits_charged,quote,moderation_id,sift) values ('{job(23)}','mixed','i2v','fake','1080p',6,
      'u','s','debiting',0,6,'REQ_test','{{"action":"review","requestId":"REQ_test"}}')""")
    debit=f"select waffo_charge('{job(23)}','u','s',false)"
    check(sql(debit),"f","Prompt Sift review blocks debit")
    sql("""update generations set sift='{"action":"allow","requestId":"REQ_test"}' where waffo_owner='u'""")
    reject(debit.replace("'u'","'other'"),"cross-account debit","P0002")
    check(race(debit,debit,"Waffo debit"),("t","f"),"exactly once spend")
    check(wallet(),"54|0","only production spent")
    reverse=debit.replace("false","true")
    check(race(reverse,reverse,"Waffo failed job"),("t","f"),"exactly once repayment")
    check(wallet(),"60|0","Waffo failure restored")
    order_w(24)
    # No checkout event, including when a refund competes with the first grant.
    race(deliver(24),refund(24,1,499),"grant vs full refund")
    check((wallet(),state(24)),("60|0","refunded|0||499"),"net zero refund without wallet freeze")
    order_w(25)
    sql(deliver(25,"checkout.completed"))
    race(dispute(25,1,"ACTION_REQUIRED",True),deliver(25),"chargeback before grant")
    check(wallet(),"60|60","late payment cannot override chargeback")
    sql(dispute(25,3,"WITHDRAWN"))
    sql(dispute(25,2,"UNDER_REVIEW"))
    check(wallet(),"120|0","withdrawn case ignores delayed status")
    sql(dispute(25,4,"LOST"))
    check(state(25),"review|60|chargeback_lost|0","chargeback loss needs review")
    sql(dispute(25,5,"WON"))
    check(wallet(),"120|0","reopened chargeback won")
    sql(deliver(25,"refund.failed",ev="REF_failed",facts={}))
    check(wallet(),"120|0","failed refund changes nothing")
    sql(deliver(25,"dispute.created",ev="DSP_25",facts={"status":"open"}))
    sql(deliver(25,"dispute.updated",ev="DSP_25_updated",facts={"status":"closed"}))
    check(wallet(),"120|0","customer complaint is not a chargeback")
    debit=spend(26,6)
    check(sql(debit),"t","spend FIFO")
    sql(f"update generations set phase='completed',status='completed' where id='{job(26)}'")
    race(refund(21,1,150),refund(21,2,100),"two partial refunds")
    sql(refund(21,1,150))
    check((wallet(),state(21)),("60|54","review|54|partial_refund|250"),"partial replay reserves only unused units")
    debit=spend(27,6)
    check(sql(debit),"t","unrelated pack still spendable")
    check(state(25),"credited|54||0","spend skipped suspended order")
    sql(refund(21,3,249))
    check((wallet(),state(21)),("54|0","refunded|0||499"),"cumulative full refund after spend")
    check(sql("select delta from waffo_entries where kind='refund' and ref='"+job(21)+"'"),"-54","no debt against other orders")
    race(refund(25,1,499),debit.replace("false","true"),"refund vs failed job reversal")
    check(wallet(),"0|0","reversal cannot revive refunded credits")
    order_w(28)
    sql(refund(28,1,None))
    sql(deliver(28))
    sql(deliver(28,"checkout.completed"))
    check(state(28),"review|60|refund_unconfirmed|0","missing amount before grant held for review")
    release=f"select waffo_release('{job(28)}','QA evidence')"
    reject(release,"app cannot override review","42501")
    sql(release,"qa_owner")
    sql(refund(28,1,None))
    check(wallet(),"60|0","manual release audited and duplicate cannot reopen")
    check(sql("select reviewed_by from waffo_events where event='REF_28_1'"),"qa_owner","review author recorded")
    funded(29)
    sql(refund(29,1,500))
    check(state(29),"review|60|refund_unconfirmed|499","over-limit refund remains review")
    funded(30)
    sql(refund(30,1,499,500))
    check(state(30),"review|60|refund_unconfirmed|499","mismatched original charge cannot revoke")
    funded(31)
    debit=spend(32,66)
    check(sql(debit),"t","one job across two unrelated packs")
    check(sql(f"select count(*) from waffo_allocations where job='{job(32)}'"),"2","job retains both source lots")
    sql(refund(31,1,100))
    sql(debit.replace("false","true"))
    check(wallet(),"60|180","failed job restores reserved and available lots separately")
    check(sql("select sum(delta) from waffo_entries where mode='prod'"),"240","Waffo ledger reconciles")
    sql(dispute(31,1,"ACTION_REQUIRED",True))
    sql(dispute(31,2,"WITHDRAWN"))
    check(wallet(),"60|180","withdrawal cannot release a separate partial refund")
    order_w(33)
    sql(deliver(33,"checkout.completed"))
    sql(deliver(33,facts={"charged":539}))
    sql(refund(33,1,499,539))
    check(state(33),"review|60|partial_refund|499","tax included in charged amount")
    sql(refund(33,2,40,539))
    check(state(33),"refunded|0||539","gross charge reached exactly")
    check(wallet(),"60|180","other reservations preserved")
    order_w(34, "test", "race")
    race(deliver(34,mode="test"),deliver(34,"checkout.completed","test"),"order and checkout race")
    check(state(34),"credited|60||0","concurrent checkout cannot duplicate or undo grant")
    order_w(35, "test", "race")
    sql(deliver(35,"refund.succeeded","test","REF_35",{"refund":499,"original":499}))
    sql(deliver(35,mode="test"))
    check(state(35),"refunded|0||499","full refund delivered before order without session event")
    sql(deliver(35,"checkout.completed","test"))
    check(state(35),"refunded|0||499","late checkout cannot revive refunded order")
    check(wallet("test"),"60|0","test untouched")
    check(balance("mixed"),"27|12|t","legacy untouched")
    check(sql("select held from creem_bindings"),"f","Creem wallet untouched")


if __name__ == "__main__":
    root = Path(tempfile.mkdtemp(prefix="ltxpg-", dir="/tmp"))
    try:
        exercise(root)
    finally:
        if not (root / "data" / "postmaster.pid").exists():
            shutil.rmtree(root)
            print("Temporary cluster removed")
