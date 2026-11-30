-- pgTAP tests for supabase/migrations (docs/BACKEND.md). `supabase test db` runs every file here in a transaction
-- that is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

create table public.rls_check (id int primary key, note text);
grant select, insert on public.rls_check to anon;
insert into public.rls_check values (1, 'only the owner may read this');

select ok(
  (select relrowsecurity from pg_class where oid = 'public.rls_check'::regclass),
  'CREATE TABLE in public turns on row-level security'
);

create table public.rls_check_as as select 1 as id;
select ok(
  (select relrowsecurity from pg_class where oid = 'public.rls_check_as'::regclass),
  'CREATE TABLE AS in public turns on row-level security'
);

set local role anon;
select is((select count(*)::int from public.rls_check), 0, 'the public key reads no rows without a policy');
select throws_ok(
  $$ insert into public.rls_check values (2, 'x') $$,
  '42501',
  null,
  'the public key writes no rows without a policy'
);
select isnt(public.keepalive(), null, 'the public key can call keepalive()');
reset role;

select ok(
  not has_function_privilege('anon', 'public.rls_auto_enable()', 'execute'),
  'the public key cannot call the trigger function'
);

select * from finish();
rollback;
