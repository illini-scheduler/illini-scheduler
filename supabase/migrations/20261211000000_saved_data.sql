-- Accounts (#151, #153, #154, DECISIONS D154): a signed-in student's plans, My courses, About you and settings, kept
-- so they come back on another device. One row per account: `account` is a keyed hash of the student's address made
-- with a different prefix from the reviews' `reviewer`, so the two can't be matched by hash. The address is never
-- stored. `data` holds the browser's own saved values, key by key, as the site writes them (web/lib/account.ts
-- SYNC_KEYS); where you live is never one of them. Only the service role (the API) reads or writes it, and nothing
-- here is ever public, shared or sold.
create table private.saved_data (
  account text primary key check (account ~ '^[0-9a-f]{64}$'),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 100000),
  updated_at timestamptz not null default now()
);
alter table private.saved_data enable row level security;
revoke all on private.saved_data from public, anon, authenticated;

-- The account's saved data and when it last changed, or null when nothing is saved.
create function public.my_saved(who text)
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select jsonb_build_object('data', s.data, 'updated_at', s.updated_at)
  from private.saved_data s
  where s.account = who
$$;

-- Saves the whole set at once, replacing what was there (the site merges first, web/lib/account.ts). Answers when
-- it was saved, or null for an account hash or data the table doesn't take.
create function public.save_mine(who text, body jsonb)
returns timestamptz
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  at timestamptz;
begin
  if who is null or who !~ '^[0-9a-f]{64}$' or body is null or jsonb_typeof(body) <> 'object'
     or octet_length(body::text) > 100000 then
    return null;
  end if;
  insert into private.saved_data (account, data, updated_at)
  values (who, body, clock_timestamp())
  on conflict (account) do update set data = excluded.data, updated_at = excluded.updated_at
  returning updated_at into at;
  return at;
end
$$;

-- Deletes the account's saved data; answers 1 when there was some, 0 when not.
create function public.delete_saved(who text)
returns integer
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  n integer;
begin
  delete from private.saved_data s where s.account = who;
  get diagnostics n = row_count;
  return n;
end
$$;

revoke all on function public.my_saved(text) from public, anon, authenticated;
grant execute on function public.my_saved(text) to service_role;
revoke all on function public.save_mine(text, jsonb) from public, anon, authenticated;
grant execute on function public.save_mine(text, jsonb) to service_role;
revoke all on function public.delete_saved(text) from public, anon, authenticated;
grant execute on function public.delete_saved(text) to service_role;
