-- Apply in one transaction after 20261229. No changes to Creem bindings.
create table public.waffo_wallets (
 mode text check(mode in ('test','prod')), store text, owner text,
 balance integer not null default 0, reserved integer not null default 0 check(reserved between 0 and balance),
 primary key(mode,store,owner)
);
create table public.waffo_orders (
 ref uuid primary key, mode text not null check(mode in ('test','prod')), store text not null,
 owner text not null, email text not null, product text not null,
 credits integer not null, cents integer not null,
 check((credits,cents) in ((60,499),(200,1499),(600,3999))),
 session_id text, remote_id text, payment text,
 state text not null default 'pending' check(state in ('pending','credited','review','refunded')),
 funded boolean not null default false, remaining integer not null default 0 check(remaining between 0 and credits),
 charged_cents bigint, refunded_cents bigint not null default 0, review_reason text,
 created_at timestamptz not null default now(),
 unique(mode,store,session_id), unique(mode,store,remote_id), unique(mode,store,payment)
);
create index waffo_history on public.waffo_orders(mode,store,owner,created_at desc);
create table public.waffo_events (
 mode text, store text, kind text, event text, ref uuid not null references public.waffo_orders,
 facts jsonb not null, reviewed_by text, reviewed_at timestamptz, review_note text,
 received_at timestamptz not null default now(), primary key(mode,store,kind,event)
);
create index waffo_events_order on public.waffo_events(ref,kind);
create table public.waffo_entries (
 mode text, store text, owner text not null, kind text check(kind in ('pack','refund','debit','reverse')),
 ref uuid, delta integer not null, created_at timestamptz not null default now(),
 primary key(mode,store,kind,ref), foreign key(mode,store,owner) references public.waffo_wallets
);
alter table public.generations drop constraint wallet_phase,
 add column waffo_owner text, add column waffo_store text, add column sift jsonb,
 add constraint wallet_phase check(num_nonnulls(wallet_owner,waffo_owner) = (phase is not null)::int
 and (waffo_owner is null)=(waffo_store is null));
-- Only production credits can fund an actual job.
create unique index waffo_active on public.generations(waffo_owner) where phase not in ('failed','completed');
create table public.waffo_outputs (
 job uuid primary key references public.generations, url text not null,
 decision text check(decision in ('allow','block')), reviewer text, reviewed_at timestamptz,
 check(decision is null or (reviewer is not null and reviewed_at is not null))
);
revoke all on public.waffo_wallets,public.waffo_orders,public.waffo_events,public.waffo_entries,public.waffo_outputs from public,anon,authenticated,service_role;
grant select on public.waffo_wallets,public.waffo_orders,public.waffo_events,public.waffo_entries,public.waffo_outputs to service_role;
grant insert(ref,mode,store,owner,email,product,credits,cents),update(session_id) on public.waffo_orders to service_role;
grant insert(job,url) on public.waffo_outputs to service_role;

-- Each debit remembers exactly which purchases funded it, even across packs.
create table public.waffo_allocations (
 job uuid references public.generations, ref uuid references public.waffo_orders,
 units integer not null check(units>0), primary key(job,ref)
);
revoke all on public.waffo_allocations from public,anon,authenticated,service_role;
grant select on public.waffo_allocations to service_role;

-- Serialize events, spend and reversal on one wallet. No lock across channels.
create function public.waffo_lock(m text,s text,u text) returns void
language sql set search_path='' as $$
 select pg_advisory_xact_lock(hashtextextended(jsonb_build_array(m,s,u)::text,0));
$$;
create function public.waffo_sync(m text,s text,u text) returns void
language sql set search_path='' as $$
 insert into public.waffo_wallets(mode,store,owner,balance,reserved)
 select m,s,u,sum(remaining),coalesce(sum(remaining) filter(where state='review'),0)
 from public.waffo_orders where mode=m and store=s and owner=u and funded
 having count(*)>0
 on conflict(mode,store,owner) do update set balance=excluded.balance,reserved=excluded.reserved;
$$;

-- Recompute from durable facts. An unresolved refund is a reservation, never a write-off.
create function public.waffo_restate(r uuid) returns void
language plpgsql set search_path='' as $$
declare o public.waffo_orders; total bigint; uncertain boolean; partial_open boolean;
 reason text; remaining_units integer; full_return boolean; latest_case text;
begin
 select * into strict o from public.waffo_orders where ref=r for update;
 select coalesce(sum((facts->>'refund')::bigint),0),
   coalesce(bool_or((facts->>'refund') is null or (facts->>'original')::bigint is distinct from o.charged_cents
                    or o.charged_cents is null),false),
   coalesce(bool_or(reviewed_by is null),false)
 into total,uncertain,partial_open from public.waffo_events where ref=r and kind='refund.succeeded';
 full_return := o.charged_cents is not null and total=o.charged_cents and not uncertain;
 if partial_open then
   reason := case when uncertain or total>o.charged_cents then 'refund_unconfirmed'
                  when not full_return then 'partial_refund' end;
 end if;

 -- Only the latest signed status of each case matters. Unknown states stay in review.
 -- Equal timestamps with conflicting outcomes are treated conservatively.
 with cases as (
   select facts,reviewed_by,dense_rank() over(partition by facts->>'case'
      order by (facts->>'at')::timestamptz desc) as priority
   from public.waffo_events where ref=r and kind in ('chargeback.filed','chargeback.updated')
 )
 select max(case when facts->>'status' in ('LOST','ACCEPTED','EXPIRED') then 'chargeback_lost' else 'chargeback' end)
 into latest_case from cases where priority=1 and reviewed_by is null
 and coalesce(facts->>'status','') not in ('WON','WITHDRAWN','SETTLED');
 reason := coalesce(reason,latest_case);
 if not o.funded and o.charged_cents is not null and
    exists(select from public.waffo_events where ref=r and kind='order.completed'
           and mode=o.mode and store=o.store and event=o.payment) then
   insert into public.waffo_wallets(mode,store,owner) values(o.mode,o.store,o.owner) on conflict do nothing;
   insert into public.waffo_entries(mode,store,owner,kind,ref,delta) values(o.mode,o.store,o.owner,'pack',r,o.credits);
   o.funded := true;
   o.remaining := o.credits;
 end if;
 remaining_units := o.remaining;
 if o.funded and (full_return or o.state='refunded') then
   if o.state<>'refunded' then
     insert into public.waffo_entries(mode,store,owner,kind,ref,delta) values(o.mode,o.store,o.owner,'refund',r,-remaining_units);
   end if;
   remaining_units := 0;
   o.state := 'refunded';
   reason := null;
 elsif reason is not null then o.state := 'review';
 elsif o.funded then o.state := 'credited';
 else o.state := 'pending';
 end if;
 update public.waffo_orders set state=o.state,remaining=remaining_units,funded=o.funded,
   review_reason=reason,refunded_cents=least(total,coalesce(o.charged_cents,0)) where ref=r;
 perform public.waffo_sync(o.mode,o.store,o.owner);
end $$;

-- Operator-only release after documented reconciliation. New cases reopen review.
create function public.waffo_release(r uuid, evidence text) returns void
language plpgsql set search_path='' as $$
declare o public.waffo_orders;
begin
 select * into strict o from public.waffo_orders where ref=r;
 perform public.waffo_lock(o.mode,o.store,o.owner);
 if nullif(trim(evidence),'') is null or not exists(select from public.waffo_orders where ref=r and state='review')
 then raise exception 'review requires evidence and open order'; end if;
 update public.waffo_events set reviewed_by=current_user,reviewed_at=now(),review_note=evidence
 where ref=r and kind in ('refund.succeeded','chargeback.filed','chargeback.updated') and reviewed_by is null;
 perform public.waffo_restate(r);
end $$;

create function public.waffo_apply(p_mode text,p_store text,p_ref uuid,p_order text,p_payment text,p_kind text,p_event text,p_facts jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare o public.waffo_orders;
begin
 select * into strict o from public.waffo_orders where ref=p_ref and mode=p_mode and store=p_store;
 perform public.waffo_lock(p_mode,p_store,o.owner);
 select * into strict o from public.waffo_orders where ref=p_ref for update;
 if p_kind not in ('dispute.created','dispute.updated','order.completed','checkout.completed','refund.succeeded','refund.failed','chargeback.filed','chargeback.updated')
    or p_order is null or o.session_id is null or p_event is null
    or (p_kind='order.completed' and o.charged_cents is not null
        and o.charged_cents is distinct from (p_facts->>'charged')::bigint)
    or (p_kind='order.completed' and (p_payment is null or p_payment<>p_event or
        (p_facts->>'charged') is null or (p_facts->>'charged')::bigint<o.cents))
    or (p_kind='checkout.completed' and (p_event<>o.session_id or p_payment is not null))
    or (p_kind like 'refund.%' and p_payment is null)
    or (p_kind='refund.succeeded' and (p_facts->>'refund')::bigint<=0)
    or (p_kind like 'chargeback.%' and (p_facts->>'case' is null or p_facts->>'at' is null))
    or o.remote_id <> p_order or o.payment <> p_payment then raise exception 'invalid binding'; end if;
 insert into public.waffo_events(mode,store,kind,event,ref,facts) values(p_mode,p_store,p_kind,p_event,p_ref,p_facts)
 on conflict do nothing;
 if not found then
   if not exists(select from public.waffo_events where mode=p_mode and store=p_store and kind=p_kind and event=p_event and ref=p_ref)
     then raise unique_violation using message='event bound elsewhere'; end if;
   return;
 end if;
 -- A failed refund cannot establish payment ownership or change entitlement.
 if p_kind in ('refund.failed','dispute.created','dispute.updated') then return; end if;
 update public.waffo_orders set remote_id=p_order,payment=coalesce(payment,p_payment),
   charged_cents=case when p_kind='order.completed' then (p_facts->>'charged')::bigint else charged_cents end
 where ref=p_ref;
 -- Session events only reconcile the saved session and remote order.
 if p_kind='checkout.completed' then return; end if;
 perform public.waffo_restate(p_ref);
end $$;

create function public.waffo_charge(p_job uuid,p_owner text,p_store text,p_reverse boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare j public.generations; amount integer; units_left integer; take integer; lot record;
begin
 perform public.waffo_lock('prod',p_store,p_owner);
 select * into strict j from public.generations where id=p_job and waffo_owner=p_owner and waffo_store=p_store for update;
 if p_reverse is null then return false; end if;
 if p_reverse then
   if j.phase not in ('submitting','queued') or j.credits_charged<>j.quote or
    not exists(select 1 from public.waffo_entries where kind='debit' and ref=p_job and owner=p_owner and store=p_store and mode='prod')
    then return false; end if;
   -- A failed job can restore a reservation, but cannot revive a refunded pack.
   with restored as (
     update public.waffo_orders o set remaining=o.remaining+a.units from public.waffo_allocations a
     where a.job=p_job and a.ref=o.ref and o.state<>'refunded' returning a.units
   ) select coalesce(sum(units),0) into amount from restored;
 else
   if j.phase<>'debiting' or j.quote is null or j.quote<1 or j.moderation_id is null
      or j.sift->>'action' is distinct from 'allow' or j.sift->>'requestId' is distinct from j.moderation_id
      then return false; end if;
   if not exists(select from public.waffo_wallets where mode='prod' and owner=p_owner and store=p_store
      and balance-reserved>=j.quote) then return false; end if;
   amount := -j.quote;
   units_left := j.quote;
   for lot in select ref,remaining from public.waffo_orders where mode='prod' and store=p_store and owner=p_owner
       and state='credited' and remaining>0 order by created_at,ref for update loop
     take := least(units_left,lot.remaining);
     insert into public.waffo_allocations values(p_job,lot.ref,take);
     update public.waffo_orders set remaining=remaining-take where ref=lot.ref;
     units_left := units_left-take;
     exit when units_left=0;
   end loop;
   if units_left<>0 then raise exception 'unbalanced wallet'; end if;
 end if;
 perform public.waffo_sync('prod',p_store,p_owner);
 insert into public.waffo_entries(mode,store,owner,kind,ref,delta)
 values('prod',p_store,p_owner,case when p_reverse then 'reverse' else 'debit' end,p_job,amount);
 if p_reverse then
   update public.generations set phase='failed',status='failed',credits_charged=0,
    completed_at=now(),error_message='Generation failed. Debit reversed subject to order refunds.' where id=p_job;
 else
   update public.generations set phase='submitting',credits_charged=j.quote where id=p_job;
 end if;
 return true;
end $$;
revoke all on function public.waffo_lock(text,text,text),public.waffo_sync(text,text,text),public.waffo_restate(uuid),
 public.waffo_release(uuid,text),public.waffo_apply(text,text,uuid,text,text,text,text,jsonb),public.waffo_charge(uuid,text,text,boolean)
 from public,anon,authenticated,service_role;
grant execute on function public.waffo_apply(text,text,uuid,text,text,text,text,jsonb),public.waffo_charge(uuid,text,text,boolean) to service_role;
