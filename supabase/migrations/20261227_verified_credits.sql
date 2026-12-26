-- Review before application. No backfill: mixed legacy balances need reconciliation.
alter table public.user_credits
  add column if not exists paid_balance integer not null default 0
    check (paid_balance between 0 and balance),
  add column if not exists billing_hold boolean not null default false;

-- All new spend, purchase and failed-job refunds use this transaction.
-- The existing purchase reference unique index must be in place.
create or replace function public.apply_paid_credit(
  p_user_id text, p_amount integer, p_reason text, p_ref_id text
) returns integer language plpgsql security invoker set search_path = public as $$
declare
  account user_credits%rowtype;
  verified boolean := false;
begin
  if p_amount is null or p_amount <= 0 or nullif(p_ref_id,'') is null then
    raise exception 'Invalid amount or reference';
  end if;
  insert into user_credits(user_id) values (p_user_id) on conflict do nothing;
  select * into strict account from user_credits where user_id = p_user_id for update;
  if p_reason = 'spend' then
    if account.billing_hold or account.paid_balance < p_amount then return -1; end if;
    if exists (select 1 from credit_transactions where user_id=p_user_id
        and reason='spend' and ref_id=p_ref_id) then raise exception 'Repeated debit'; end if;
    update user_credits set balance=balance-p_amount, paid_balance=paid_balance-p_amount
      where user_id=p_user_id;
    insert into credit_transactions(user_id,delta,reason,ref_id)
      values(p_user_id,-p_amount,'spend',p_ref_id);
    return account.paid_balance-p_amount;
  elsif p_reason = 'refund' then
    if exists (select 1 from credit_transactions where user_id=p_user_id
        and reason='refund' and ref_id=p_ref_id) then return account.balance; end if;
    -- Historical debits had no job reference. Preserve their refunds as unverified.
    verified := exists (select 1 from credit_transactions where user_id=p_user_id
      and reason='spend' and ref_id=p_ref_id and delta=-p_amount);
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
