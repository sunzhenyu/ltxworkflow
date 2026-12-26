-- Apply transactionally after 20261228. No legacy imports or wallet writes.
create table public.creem_orders (
  request_id uuid primary key,
  checkout_id text unique not null,
  owner text not null, account text not null, store text not null,
  product text not null, credits integer not null check(credits>0),
  cents integer not null check(cents>0),
  deferred_ack boolean not null,
  created_at timestamptz not null default now(),
  foreign key(owner,account,store) references public.creem_bindings(owner,account,store)
);
create index creem_owner_orders on public.creem_orders(owner,created_at desc);
revoke all on public.creem_orders from public,anon,authenticated,service_role;
grant select,insert on public.creem_orders to service_role;
alter table public.creem_events add column grant_reference text,
 add column grant_units text, add column reversed_id text;
create index creem_order_grant on public.creem_events(customer,grant_reference) where grant_reference is not null;
create index creem_order_reversal on public.creem_events(customer,reversed_id) where reversed_id is not null;
