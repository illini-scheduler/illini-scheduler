-- pgTAP tests for compressed saved data (supabase/migrations/20261212000000_saved_data_packed.sql, D154.6): only the
-- API saves it, 50,000 bytes at most, and a save moves a row from before to `packed`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

select ok(not has_function_privilege('anon', 'public.save_packed(text, text)', 'execute'), 'the public key cannot save');
select ok(not has_function_privilege('authenticated', 'public.save_packed(text, text)', 'execute'), 'a signed-in user cannot call save_packed directly');

create function pg_temp.h(who text) returns text language sql as $$ select encode(sha256(who::bytea), 'hex') $$;
create function pg_temp.b64(n integer) returns text language sql as $$
  select replace(encode(decode(repeat('ab', n), 'hex'), 'base64'), E'\n', '')
$$;

-- new functions are closed by default (D159): the helpers the service role calls are granted here
grant execute on function pg_temp.h(text) to service_role;
grant execute on function pg_temp.b64(integer) to service_role;
set local role service_role;
select isnt(public.save_packed(pg_temp.h('a'), pg_temp.b64(100)), null, 'saving 100 bytes answers when');
select is(public.my_saved(pg_temp.h('a')) ->> 'packed', pg_temp.b64(100), 'and reads back as the same base64, on one line');
select is((public.my_saved(pg_temp.h('a')) ->> 'bytes')::int, 100, 'and says it takes 100 bytes');
select isnt(public.save_packed(pg_temp.h('a'), pg_temp.b64(50000)), null, '50,000 bytes are taken');
select is(public.save_packed(pg_temp.h('a'), pg_temp.b64(50001)), null, '50,001 bytes are refused');
select is(public.save_packed(pg_temp.h('a'), 'not base64!'), null, 'text that is not base64 is refused');
select is(public.save_packed('not a hash', pg_temp.b64(10)), null, 'a bad account hash is refused');

-- a row saved before compression moves to packed at its next save
select isnt(public.save_mine(pg_temp.h('b'), '{"illini-score-weights": "x"}'::jsonb), null, 'a row from before');
select isnt(public.save_packed(pg_temp.h('b'), pg_temp.b64(10)), null, 'saved again, compressed');
select is(public.my_saved(pg_temp.h('b')) -> 'data', 'null'::jsonb, 'loses its uncompressed data when saved again');

select * from finish();
rollback;
