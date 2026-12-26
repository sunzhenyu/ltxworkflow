-- Forward-only compatibility for old clients. No account or ledger edits.
create or replace function get_or_init_credits(p_user_id text)
returns integer language sql stable as $$
  select coalesce((select balance from public.user_credits where user_id=p_user_id), 0);
$$;
