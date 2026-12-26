-- Before traffic only. After traffic preserve all records and pause via flags.
do $$ begin
  if exists(select from public.generations where phase is not null)
    or exists(select from public.creem_bindings) or exists(select from public.reviewed_stills)
    then raise exception 'Retain audit data'; end if;
end $$;
alter table public.generations drop column phase, drop column wallet_owner, drop column wallet_account,
 drop column wallet_store, drop column input_digest, drop column quote, drop column moderation_id,
 drop column debit_id, drop column reversal_id;
drop table public.creem_events, public.creem_bindings, public.reviewed_stills;
drop function public.hold_creem_customer();
