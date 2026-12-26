-- Apply transactionally after 20261227. No data backfill.
create table public.creem_bindings (
  owner text primary key, store text not null, customer text unique not null,
  account text unique not null, held boolean not null default false,
  unique(owner,account,store)
);
create table public.creem_events (
  id text primary key, kind text not null, subject text not null,
  customer text not null references public.creem_bindings(customer),
  received_at timestamptz not null default now()
);
-- Reviewed stills only. Service credentials cannot approve.
create table public.reviewed_stills (
  digest text primary key check(digest ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null
);
alter table public.generations
  add column wallet_owner text,
  add column wallet_account text,
  add column wallet_store text,
  add foreign key(wallet_owner,wallet_account,wallet_store)
    references public.creem_bindings(owner,account,store) match full,
  add column input_digest text,
  add column quote integer,
  add column moderation_id text unique,
  add column debit_id text unique,
  add column reversal_id text unique,
  add column phase text check(phase in ('screening','debiting','submitting','queued','reversing','failed','completed')),
  add constraint wallet_phase check ((wallet_owner is null) = (phase is null)),
  add constraint wallet_failure check (phase is null or status <> 'failed' or credits_charged=0);
create unique index one_wallet_job on public.generations(wallet_owner)
 where phase not in ('failed','completed');
create unique index one_wallet_request on public.generations(fal_request_id) where phase is not null;
revoke all on public.creem_bindings, public.creem_events, public.reviewed_stills from public,anon,authenticated,service_role;
grant select, insert on public.creem_bindings,public.creem_events to service_role;
grant update(held) on public.creem_bindings to service_role;
grant select on public.reviewed_stills to service_role;
-- A repeated delivery never re-applies the hold after a manual release.
create function public.hold_creem_customer() returns trigger language plpgsql
security invoker set search_path=public as $$
begin
  if new.kind in ('dispute.created','refund.created') then
    update creem_bindings set held=true where customer=new.customer;
  end if;
  return new;
end;
$$;
revoke execute on function public.hold_creem_customer() from public,anon,authenticated;
grant execute on function public.hold_creem_customer() to service_role;
create trigger hold_creem_customer after insert on public.creem_events
 for each row execute function public.hold_creem_customer();
