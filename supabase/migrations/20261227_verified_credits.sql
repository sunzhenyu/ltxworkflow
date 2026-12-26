-- Review before application. No backfill: mixed legacy balances need reconciliation.
alter table public.user_credits
  add column if not exists paid_balance integer not null default 0
    check (paid_balance between 0 and balance),
  add column if not exists billing_hold boolean not null default false;

-- A historical spend reference alone does not establish the funding source.
alter table public.credit_transactions
  add column if not exists paid_debit boolean not null default false;
create unique index if not exists uniq_paid_debit_job
  on public.credit_transactions(ref_id) where paid_debit;
create index if not exists idx_job_refunds
  on public.credit_transactions(ref_id) where reason='refund';

-- Keep the purchase invariant even if the earlier idempotency migration was missed.
create unique index if not exists uniq_credit_purchase_ref
  on public.credit_transactions(ref_id) where reason='purchase';

-- All new spend, purchase and failed-job refunds use this transaction.
create or replace function public.apply_paid_credit(
  p_user_id text, p_amount integer, p_reason text, p_ref_id text
) returns integer language plpgsql security invoker set search_path = public as $$
declare
  account user_credits%rowtype;
  verified boolean := false;
  job generations%rowtype;
  debit credit_transactions%rowtype;
  prior credit_transactions%rowtype;
begin
  if p_amount is null or p_amount <= 0 or nullif(btrim(p_ref_id),'') is null
     or nullif(btrim(p_user_id),'') is null then
    raise exception 'Invalid amount or reference';
  end if;
  if p_reason in ('spend','refund') then
    p_ref_id := p_ref_id::uuid::text;
  end if;
  insert into user_credits(user_id) values (p_user_id) on conflict do nothing;
  select * into strict account from user_credits where user_id = p_user_id for update;
  if p_reason = 'spend' then
    if account.billing_hold or account.paid_balance < p_amount then return -1; end if;
    if exists (select 1 from credit_transactions where user_id=p_user_id
        and reason='spend' and ref_id=p_ref_id) then raise exception 'Repeated debit'; end if;
    update user_credits set balance=balance-p_amount, paid_balance=paid_balance-p_amount
      where user_id=p_user_id;
    insert into credit_transactions(user_id,delta,reason,ref_id,paid_debit)
      values(p_user_id,-p_amount,'spend',p_ref_id,true);
    return account.paid_balance-p_amount;
  elsif p_reason = 'refund' then
    -- A failed generation insert can leave a paid debit with no job row.
    -- A legacy job without a verified debit may only restore the total.
    select * into debit from credit_transactions where paid_debit and ref_id=p_ref_id;
    if found then
      if debit.user_id <> p_user_id or debit.reason <> 'spend' or debit.delta <> -p_amount then
        raise exception 'Refund does not match debit';
      end if;
      verified := true;
    end if;
    select * into job from generations where id=p_ref_id::uuid;
    if found then
      if job.user_id <> p_user_id or job.credits_charged <> p_amount or job.status <> 'failed' then
        raise exception 'Refund does not match failed job';
      end if;
    elsif not verified then
      raise exception 'Missing failed job or verified debit';
    end if;
    select * into prior from credit_transactions where reason='refund' and ref_id=p_ref_id;
    if found then
      if prior.user_id <> p_user_id or prior.delta <> p_amount then
        raise exception 'Conflicting refund';
      end if;
      return account.balance;
    end if;
  elsif p_reason = 'purchase' then
    verified := true;
  else
    raise exception 'Invalid credit operation';
  end if;
  update user_credits set balance=balance+p_amount,
    paid_balance=paid_balance + case when verified then p_amount else 0 end
    where user_id=p_user_id;
  insert into credit_transactions(user_id,delta,reason,ref_id)
    values(p_user_id,p_amount,p_reason,p_ref_id);
  return account.balance+p_amount;
end;
$$;
revoke execute on function public.apply_paid_credit(text,integer,text,text) from public, anon, authenticated;
grant execute on function public.apply_paid_credit(text,integer,text,text) to service_role;

-- A failed status and its credit restoration must commit or roll back together.
-- A transient failure leaves the job pollable. Replays are safe under the account lock.
create or replace function public.refund_failed_generation()
returns trigger language plpgsql security invoker set search_path = public as $$
begin
  perform public.apply_paid_credit(new.user_id, new.credits_charged, 'refund', new.id::text);
  return new;
end;
$$;
revoke execute on function public.refund_failed_generation() from public, anon, authenticated;
grant execute on function public.refund_failed_generation() to service_role;
drop trigger if exists refund_failed_generation on public.generations;
create trigger refund_failed_generation after update of status on public.generations
  for each row when (old.status in ('pending','running') and new.status='failed'
    and new.credits_charged > 0) execute function public.refund_failed_generation();

-- App reads and writes these tables through server-only clients. Retire writes
-- through old RPCs, including explicit grants made before this migration.
revoke all on public.user_credits, public.credit_transactions, public.generations,
  public.user_subscriptions from public, anon, authenticated;
revoke execute on function public.grant_credits(text,integer,text,text),
  public.try_deduct_credits(text,integer,text,text) from public, anon, authenticated, service_role;
revoke execute on function public.get_or_init_credits(text) from public, anon, authenticated;
grant execute on function public.get_or_init_credits(text) to service_role;
grant select, insert, update on public.user_credits, public.generations,
  public.user_subscriptions to service_role;
grant select, insert on public.credit_transactions to service_role;
