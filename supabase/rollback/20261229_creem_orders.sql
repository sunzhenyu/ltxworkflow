-- Transaction only, before rollback of 20261228.
lock table public.creem_orders,public.creem_events in access exclusive mode;
do $$ begin
 if exists(select from public.creem_orders) or exists(select from public.creem_events
 where grant_reference is not null or reversed_id is not null or grant_units is not null) then
 raise exception 'Preserve checkout or delivery records';
 end if;
end $$;
drop table public.creem_orders;
alter table public.creem_events drop column grant_reference, drop column grant_units, drop column reversed_id;
