-- pgTAP tests for the syllabus facts switch (supabase/migrations/20261229000000_syllabus_auto.sql, #563, D185).
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

create function pg_temp.post(who text, facts jsonb)
returns text language sql as $$
  select public.post_review(jsonb_build_object(
    'subject', 'GEOL', 'number', '104', 'term', '2026-fa', 'professor', 'smith|ann', 'hours', 5, 'major', false,
    'attendance', 'optional', 'difficulty', 2, 'again', true, 'quality', 4, 'tags', '[]'::jsonb, 'comment', '',
    'reviewer', encode(sha256(who::bytea), 'hex'), 'syllabus', facts))
$$;
grant execute on function pg_temp.post(text, jsonb) to service_role;
create function pg_temp.facts(who text)
returns text language sql security definer as $$
  select facts_status from private.reviews where reviewer = encode(sha256(who::bytea), 'hex') and subject = 'GEOL' and number = '104'
$$;
grant execute on function pg_temp.facts(text) to service_role;
create function pg_temp.review(who text)
returns uuid language sql security definer as $$
  select public_id from private.reviews where reviewer = encode(sha256(who::bytea), 'hex') and subject = 'GEOL' and number = '104'
$$;
grant execute on function pg_temp.review(text) to service_role;

set local role service_role;
select is(public.syllabus_auto(), true, 'automatic is the default');
select is(pg_temp.post('a1', '{"cutoffs": "curved"}'), 'posted', 'a1 is posted');
select is(pg_temp.facts('a1'), 'approved', 'on auto, new facts show at once');
select is(pg_temp.post('a2', '{"cutoffs": "curved", "link": "https://example.edu/geol104.html"}'), 'posted', 'a2 is posted');
select is(pg_temp.facts('a2'), 'waiting', 'on auto, a set with a link still waits');
select is(pg_temp.post('a3', null), 'posted', 'a3 is posted');
select is(pg_temp.facts('a3'), null, 'a review without facts still has no facts status');
select ok(exists (select 1 from public.shown_syllabus_facts() f where f.id = pg_temp.review('a1')), 'shown facts are listed');
select ok(not exists (select 1 from public.shown_syllabus_facts() f where f.id = pg_temp.review('a2')), 'waiting facts are not');
select is(public.decide_syllabus(pg_temp.review('a1'), 'reject', 'Made up', 'someone'), 'rejected', 'shown facts can be removed');
select is(pg_temp.facts('a1'), 'rejected', 'and stay removed on auto');

select is(public.set_syllabus_auto(false, 'someone'), 'manual', 'the switch turns to manual');
select is(pg_temp.post('m1', '{"cutoffs": "curved"}'), 'posted', 'm1 is posted');
select is(pg_temp.facts('m1'), 'waiting', 'on manual, new facts wait');
select is(public.set_syllabus_auto(true, 'someone'), 'auto', 'and back to automatic');
select is(pg_temp.facts('m1'), 'waiting', 'which leaves the ones already waiting alone');
select is(public.set_syllabus_auto(false, 'not a handle!'), 'invalid', 'a bad handle changes nothing');
reset role;

select * from finish();
rollback;
