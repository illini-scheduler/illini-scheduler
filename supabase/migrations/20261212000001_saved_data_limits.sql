-- Limits on accounts' saved data (DECISIONS D154.7). Saves are counted per account in the database, so the limit holds
-- across every running copy of the API, unlike the per-address limit each copy counts in memory: 30 a minute, far
-- over the site's one every few seconds while a student edits. And an account nobody has signed in to for a year is
-- deleted, so saved plans don't outlive their student. `seen_at` is when the account was last read, at most once a day.
alter table private.saved_data add column seen_at timestamptz not null default now();
alter table private.saved_data add column minute_start timestamptz not null default now();
alter table private.saved_data add column minute_saves integer not null default 0;

-- As before (20261212000000_saved_data_packed.sql), and notes the read in `seen_at`, at most once a day.
create or replace function public.my_saved(who text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  out jsonb;
begin
  update private.saved_data s set seen_at = now() where s.account = who and s.seen_at < now() - interval '1 day';
  select jsonb_build_object(
    'data', s.data,
    'packed', replace(encode(s.packed, 'base64'), E'\n', ''),
    'updated_at', s.updated_at,
    'bytes', coalesce(octet_length(s.packed), octet_length(s.data::text))
  ) into out
  from private.saved_data s
  where s.account = who;
  return out;
end
$$;

-- As before, but answers text: when it was saved (as my_saved writes it), 'too_many' past 30 saves in a minute for
-- the account, or null for an account hash, text or size the table doesn't take.
drop function public.save_packed(text, text);
create function public.save_packed(who text, packed text)
returns text
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  bytes bytea;
  at timestamptz;
  row_start timestamptz;
  row_saves integer;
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
  select s.minute_start, s.minute_saves into row_start, row_saves from private.saved_data s where s.account = who for update;
  if found and row_start > clock_timestamp() - interval '1 minute' and row_saves >= 30 then
    return 'too_many';
  end if;
  insert into private.saved_data (account, data, packed, updated_at, seen_at, minute_start, minute_saves)
  values (who, null, bytes, clock_timestamp(), now(), clock_timestamp(), 1)
  on conflict (account) do update set
    data = null,
    packed = excluded.packed,
    updated_at = excluded.updated_at,
    seen_at = excluded.seen_at,
    minute_start = case when private.saved_data.minute_start > clock_timestamp() - interval '1 minute' then private.saved_data.minute_start else clock_timestamp() end,
    minute_saves = case when private.saved_data.minute_start > clock_timestamp() - interval '1 minute' then private.saved_data.minute_saves + 1 else 1 end
  returning updated_at into at;
  return to_jsonb(at) #>> '{}';
end
$$;

revoke all on function public.my_saved(text) from public, anon, authenticated;
grant execute on function public.my_saved(text) to service_role;
revoke all on function public.save_packed(text, text) from public, anon, authenticated;
grant execute on function public.save_packed(text, text) to service_role;

-- Deletes every account neither read nor saved for 365 days; answers how many went. Run daily by pg_cron.
create function private.forget_unused_saved()
returns integer
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  n integer;
begin
  delete from private.saved_data s where greatest(s.seen_at, s.updated_at) < now() - interval '365 days';
  get diagnostics n = row_count;
  return n;
end
$$;
revoke all on function private.forget_unused_saved() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('forget-unused-saved', '41 6 * * *', 'select private.forget_unused_saved()');
  end if;
end
$$;
