-- Accounts keep their saved data gzip-compressed, 50 KB at most (#153, DECISIONS D154.6), so 10,000 full accounts
-- fit in the free plan's 500 MB. The site compresses before sending and keeps in the browser only what doesn't fit
-- (web/lib/account.ts); the API unpacks every upload to check its keys before it's saved, so what's stored is still
-- only the keys in SYNC_KEYS. `packed` is the gzip of the saved values' JSON. Rows saved before this keep `data`
-- until their next save, which moves them to `packed`.
alter table private.saved_data alter column data drop not null;
alter table private.saved_data add column packed bytea check (packed is null or octet_length(packed) <= 50000);
alter table private.saved_data add constraint saved_data_something check (data is not null or packed is not null);

-- The account's saved data (`packed` as base64, or `data` for a row from before), when it last changed and how many
-- bytes it takes, or null when nothing is saved.
create or replace function public.my_saved(who text)
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select jsonb_build_object(
    'data', s.data,
    'packed', replace(encode(s.packed, 'base64'), E'\n', ''),
    'updated_at', s.updated_at,
    'bytes', coalesce(octet_length(s.packed), octet_length(s.data::text))
  )
  from private.saved_data s
  where s.account = who
$$;

-- Saves the whole set at once, compressed, replacing what was there. Answers when it was saved, or null for an
-- account hash the table doesn't take, text that isn't base64, or more than 50,000 bytes.
create function public.save_packed(who text, packed text)
returns timestamptz
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  bytes bytea;
  at timestamptz;
begin
  if who is null or who !~ '^[0-9a-f]{64}$' or packed is null or length(packed) > 70000 then
    return null;
  end if;
  begin
    bytes := decode(packed, 'base64');
  exception when others then
    return null;
  end;
  if octet_length(bytes) = 0 or octet_length(bytes) > 50000 then
    return null;
  end if;
  insert into private.saved_data (account, data, packed, updated_at)
  values (who, null, bytes, clock_timestamp())
  on conflict (account) do update set data = null, packed = excluded.packed, updated_at = excluded.updated_at
  returning updated_at into at;
  return at;
end
$$;

revoke all on function public.my_saved(text) from public, anon, authenticated;
grant execute on function public.my_saved(text) to service_role;
revoke all on function public.save_packed(text, text) from public, anon, authenticated;
grant execute on function public.save_packed(text, text) to service_role;
