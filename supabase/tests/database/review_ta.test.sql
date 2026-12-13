-- pgTAP tests for a class taught by a teaching assistant (supabase/migrations/20261208000000_review_ta.sql,
-- DECISIONS D137).
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

select has_column('public', 'course_reviews', 'ta', 'course_reviews shows whether a teaching assistant taught it');

create function pg_temp.post(who text, professor text, ta jsonb)
returns text language sql as $$
  select public.post_review(jsonb_build_object(
    'subject', 'GEOL', 'number', '101', 'term', '2026-fa', 'professor', professor, 'ta', ta, 'hours', 5,
    'major', false, 'attendance', 'optional', 'difficulty', 2, 'again', true, 'quality', 4, 'tags', '[]'::jsonb,
    'comment', '', 'reviewer', encode(sha256(who::bytea), 'hex')))
$$;
-- new functions are closed by default (D159): the helpers the service role calls are granted here
grant execute on function pg_temp.post(text, text, jsonb) to service_role;
set local role service_role;
select is(pg_temp.post('t1', null, 'true'), 'posted', 'post_review saves a review taught by a teaching assistant');
select is(pg_temp.post('t2', 'smith|jo', 'true'), 'invalid', 'a review names a professor or a teaching assistant, not both');
select is(pg_temp.post('t3', 'smith|jo', null), 'posted', 'leaving ta out is fine');
reset role;
select is((select ta from private.reviews where reviewer = encode(sha256('t3'::bytea), 'hex')), false, 'ta left out is stored as false');
set local role anon;
select is(
  (select ta from public.course_reviews where subject = 'GEOL' and number = '101' and professor is null), true,
  'the public sees that a teaching assistant taught it'
);
reset role;

select * from finish();
rollback;
