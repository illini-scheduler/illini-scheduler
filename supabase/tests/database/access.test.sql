-- pgTAP: what the public key (anon) and a signed-in browser (authenticated) can reach (#469, DECISIONS D149.5). A new
-- function, table or view fails here until it's revoked from them, or added to an allow-list below on purpose.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

-- functions in public, not from an extension, that anon or authenticated may execute
create function pg_temp.open_functions(who text)
returns text[] language sql as $$
  select coalesce(array_agg(p.proname::text order by p.proname), '{}')
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
    and has_function_privilege(who, p.oid, 'execute')
$$;
select is(pg_temp.open_functions('anon'), array['keepalive'], 'the public key may run keepalive() and no other function');
select is(pg_temp.open_functions('authenticated'), array['keepalive'], 'a signed-in browser may run keepalive() and no other function');

-- tables and views in public and private, not from an extension, that anon or authenticated may read
create function pg_temp.readable(who text)
returns text[] language sql as $$
  select coalesce(array_agg(n.nspname || '.' || c.relname order by n.nspname, c.relname), '{}')
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('public', 'private')
    and c.relkind in ('r', 'v', 'm', 'p', 'f')
    and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'e')
    and (has_table_privilege(who, c.oid, 'select') or has_table_privilege(who, c.oid, 'insert')
      or has_table_privilege(who, c.oid, 'update') or has_table_privilege(who, c.oid, 'delete'))
$$;
select is(pg_temp.readable('anon'), array['public.course_review_grades', 'public.course_review_summaries', 'public.course_reviews'],
  'the public key reaches only the three public review views');
select is(pg_temp.readable('authenticated'), array['public.course_review_grades', 'public.course_review_summaries', 'public.course_reviews'],
  'a signed-in browser reaches only the three public review views');

select ok(not has_schema_privilege('anon', 'private', 'usage') and not has_schema_privilege('authenticated', 'private', 'usage'),
  'the private schema is closed to the public key and to signed-in browsers');

select is(
  (select coalesce(array_agg(c.relname::text order by c.relname), '{}') from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'private' and c.relkind = 'r' and not c.relrowsecurity),
  '{}'::text[],
  'every table in private has row-level security on'
);

-- the views a stranger can read never show who wrote a review or their grade
select is(
  (select coalesce(array_agg(column_name::text order by column_name), '{}') from information_schema.columns
   where table_schema = 'public' and table_name in ('course_reviews', 'course_review_summaries', 'course_review_grades')
     and column_name in ('reviewer', 'reporter', 'grade', 'created_at', 'email')),
  '{}'::text[],
  'the public views have no reviewer, reporter, grade, posting time or address'
);

-- a new table, sequence or function is closed until a migration grants it (D159): made here, then rolled back
create table public.access_probe (id bigint generated always as identity primary key);
create function public.access_probe_fn() returns int language sql as 'select 1';
select ok(
  not has_table_privilege('anon', 'public.access_probe', 'select') and not has_table_privilege('authenticated', 'public.access_probe', 'select')
    and not has_sequence_privilege('anon', 'public.access_probe_id_seq', 'usage') and not has_sequence_privilege('authenticated', 'public.access_probe_id_seq', 'usage'),
  'a new table and its sequence are closed to the public key and to signed-in browsers'
);
select ok(
  not has_function_privilege('anon', 'public.access_probe_fn()', 'execute') and not has_function_privilege('authenticated', 'public.access_probe_fn()', 'execute'),
  'a new function is closed to the public key and to signed-in browsers'
);

-- a function that runs as its owner fixes its search_path, so a caller's objects can't stand in for pg_catalog's
select is(
  (select coalesce(array_agg(n.nspname || '.' || p.proname order by n.nspname, p.proname), '{}')
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'private') and p.prosecdef
     and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')),
  '{}'::text[],
  'every security definer function sets its search_path'
);

select * from finish();
rollback;
