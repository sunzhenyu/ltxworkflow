lock table public.generations,public.waffo_orders,public.waffo_wallets in access exclusive mode;
do $$ begin
 if exists(select from public.waffo_orders) or exists(select from public.waffo_wallets)
 or exists(select from public.generations where waffo_owner is not null)
 or exists(select from public.waffo_outputs) then raise exception 'preserve Waffo history'; end if;
end $$;
drop function public.waffo_lock(text,text,text),public.waffo_sync(text,text,text),public.waffo_restate(uuid),public.waffo_release(uuid,text),
 public.waffo_apply(text,text,uuid,text,text,text,text,jsonb),public.waffo_charge(uuid,text,text,boolean);
drop table public.waffo_allocations,public.waffo_outputs,public.waffo_events,public.waffo_entries,public.waffo_orders,public.waffo_wallets;
alter table public.generations drop constraint wallet_phase,drop column waffo_owner,drop column waffo_store,drop column sift,
 add constraint wallet_phase check ((wallet_owner is null) = (phase is null));
