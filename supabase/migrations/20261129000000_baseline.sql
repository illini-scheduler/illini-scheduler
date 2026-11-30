-- The first migration (docs/BACKEND.md, #311). It stores nothing about students.

-- Row-level security on every new table in public: a table created without it would be readable and writable by
-- anyone with the public key once it's granted to anon. This event trigger turns it on as each table is created, so
-- a migration only has to add the policies.
create or replace function public.rls_auto_enable()
returns event_trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  cmd record;
begin
  for cmd in
    select * from pg_event_trigger_ddl_commands()
    where command_tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      and object_type in ('table', 'partitioned table')
      and schema_name = 'public'
  loop
    execute format('alter table %s enable row level security', cmd.object_identity);
  end loop;
end;
$$;

revoke execute on function public.rls_auto_enable() from public, anon, authenticated;

drop event trigger if exists rls_auto_enable;
create event trigger rls_auto_enable
  on ddl_command_end
  when tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
  execute function public.rls_auto_enable();

-- Called by .github/workflows/keepalive.yml through the REST API with the publishable key (#312): Supabase pauses a
-- free project after a week without database requests. It reads no table and returns only the time.
create or replace function public.keepalive()
returns timestamptz
language sql
stable
as $$ select now() $$;

revoke execute on function public.keepalive() from public;
grant execute on function public.keepalive() to anon, authenticated;
