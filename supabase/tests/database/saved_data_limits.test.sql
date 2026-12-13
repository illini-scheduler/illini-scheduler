-- pgTAP tests for supabase/migrations/20261212000001_saved_data_limits.sql (D154.7): 30 saves a minute per account,
-- and accounts unused for a year are deleted.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

create function pg_temp.h(who text) returns text language sql as $$ select encode(sha256(who::bytea), 'hex') $$;
-- saves `n` times for `who` and answers how many were taken ('q80=' is two bytes)
create function pg_temp.save_n(who text, n integer) returns integer language plpgsql as $$
declare
  taken integer := 0;
  r text;
begin
  for i in 1..n loop
    r := public.save_packed(who, 'q80=');
    if r is not null and r <> 'too_many' then
      taken := taken + 1;
    end if;
  end loop;
  return taken;
end
$$;
-- saves once and answers whether the save's time is the one my_saved then reads
create function pg_temp.save_matches(who text) returns boolean language plpgsql as $$
declare
  r text;
begin
  r := public.save_packed(who, 'q80=');
  return r = public.my_saved(who) ->> 'updated_at';
end
$$;

select ok(not has_function_privilege('anon', 'private.forget_unused_saved()', 'execute'), 'the public key cannot run the cleanup');

-- new functions are closed by default (D159): the helpers the service role calls are granted here
grant execute on function pg_temp.h(text) to service_role;
grant execute on function pg_temp.save_n(text, integer) to service_role;
grant execute on function pg_temp.save_matches(text) to service_role;
set local role service_role;
select is(pg_temp.save_n(pg_temp.h('a'), 30), 30, '30 saves in a minute are taken');
select is(public.save_packed(pg_temp.h('a'), 'q80='), 'too_many', 'the 31st is refused');
select is(pg_temp.save_n(pg_temp.h('b'), 1), 1, 'another account is counted apart');
select ok(pg_temp.save_matches(pg_temp.h('b')), 'a save answers its time as my_saved writes it');
reset role;

-- a year unused: gone; read last month: kept
update private.saved_data set seen_at = now() - interval '400 days', updated_at = now() - interval '400 days' where account = pg_temp.h('a');
update private.saved_data set seen_at = now() - interval '30 days', updated_at = now() - interval '400 days' where account = pg_temp.h('b');
select is(private.forget_unused_saved(), 1, 'deletes the account unused for a year');
select is((select count(*)::int from private.saved_data where account = pg_temp.h('b')), 1, 'keeps the one read last month');

-- reading notes it, at most once a day
update private.saved_data set seen_at = now() - interval '2 days' where account = pg_temp.h('b');
set local role service_role;
select ok(public.my_saved(pg_temp.h('b')) is not null, 'the account is read');
reset role;
select ok((select seen_at > now() - interval '1 minute' from private.saved_data where account = pg_temp.h('b')), 'reading the account notes when');

select * from finish();
rollback;
