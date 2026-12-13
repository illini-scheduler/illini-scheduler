-- pgTAP tests for accounts' saved data (supabase/migrations/20261211000000_saved_data.sql, #153, #154): one row per
-- account hash, only through the API, and deleting leaves nothing behind.
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

-- Only the service role (the API) may run them, and nobody reads the table directly
select ok(not has_function_privilege('anon', 'public.my_saved(text)', 'execute'), 'the public key cannot read saved data');
select ok(not has_function_privilege('authenticated', 'public.my_saved(text)', 'execute'), 'a signed-in user cannot call my_saved directly');
select ok(not has_function_privilege('anon', 'public.save_mine(text, jsonb)', 'execute'), 'the public key cannot save');
select ok(not has_function_privilege('authenticated', 'public.delete_saved(text)', 'execute'), 'a signed-in user cannot call delete_saved directly');
select ok(not has_table_privilege('authenticated', 'private.saved_data', 'select'), 'a signed-in user cannot read the table');

create function pg_temp.h(who text) returns text language sql as $$ select encode(sha256(who::bytea), 'hex') $$;

-- new functions are closed by default (D159): the helpers the service role calls are granted here
grant execute on function pg_temp.h(text) to service_role;
set local role service_role;
select is(public.my_saved(pg_temp.h('a')), null, 'nothing saved yet');
select isnt(public.save_mine(pg_temp.h('a'), '{"illini-scheduler:plans:v1": "{}"}'::jsonb), null, 'saving answers when');
select is(public.my_saved(pg_temp.h('a')) #>> '{data,illini-scheduler:plans:v1}', '{}', 'and it reads back as saved');
select isnt(public.save_mine(pg_temp.h('a'), '{"illini-score-weights": "x"}'::jsonb), null, 'saving again');
select ok(not (public.my_saved(pg_temp.h('a')) -> 'data') ? 'illini-scheduler:plans:v1', 'replaces the whole set');
select is(public.my_saved(pg_temp.h('b')), null, 'another account sees nothing of it');
select is(public.save_mine('not a hash', '{}'::jsonb), null, 'a bad account hash is refused');
select is(public.save_mine(pg_temp.h('a'), jsonb_build_object('k', repeat('x', 100001))), null, 'more than 100 KB is refused');
select is(public.delete_saved(pg_temp.h('a')), 1, 'deleting answers 1');
-- only the owner reads the table itself: the service role goes through the functions
reset role;
select is((select count(*)::int from private.saved_data), 0, 'and leaves no row behind');

select * from finish();
rollback;
