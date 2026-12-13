-- pgTAP tests for how the course is run on reviews (supabase/migrations/20261209000000_review_course_run.sql, #456,
-- DECISIONS D148).
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

select has_column('public', 'course_reviews', 'final_format', 'course_reviews shows the final''s format');
select has_column('public', 'course_reviews', 'platforms', 'course_reviews shows where assignments were turned in');
select has_column('public', 'course_reviews', 'textbook', 'course_reviews shows whether the textbook was needed');

create function pg_temp.post(who text, extra jsonb)
returns text language sql as $$
  select public.post_review(jsonb_build_object(
    'subject', 'GEOL', 'number', '102', 'term', '2026-fa', 'hours', 5, 'major', false, 'attendance', 'optional',
    'difficulty', 2, 'again', true, 'quality', 4, 'tags', '[]'::jsonb, 'comment', '',
    'reviewer', encode(sha256(who::bytea), 'hex')) || extra)
$$;
-- new functions are closed by default (D159): the helpers the service role calls are granted here
grant execute on function pg_temp.post(text, jsonb) to service_role;
set local role service_role;
select is(
  pg_temp.post('r1', '{"final_format": "in_person", "platforms": ["Canvas", "PrairieLearn"], "textbook": "required"}'),
  'posted', 'post_review saves the final, the platforms and the textbook'
);
select is(pg_temp.post('r2', '{}'), 'posted', 'all three are optional');
select is(pg_temp.post('r3', '{"platforms": ["Smartphysics"]}'), 'posted', 'a typed platform is fine');
select is(pg_temp.post('r4', '{"final_format": "essay"}'), 'invalid', 'a final format outside the list is refused');
select is(pg_temp.post('r5', '{"textbook": "maybe"}'), 'invalid', 'a textbook answer outside the list is refused');
select is(pg_temp.post('r6', '{"platforms": ["Canvas", "Gradescope", "WebAssign", "Blackboard"]}'), 'invalid', 'more than 3 platforms are refused');
select is(pg_temp.post('r7', jsonb_build_object('platforms', jsonb_build_array(repeat('x', 41)))), 'invalid', 'a platform over 40 characters is refused');
reset role;
set local role anon;
select results_eq(
  $$select final_format, platforms, textbook from public.course_reviews where subject = 'GEOL' and number = '102' and final_format is not null$$,
  $$values ('in_person'::text, array['Canvas', 'PrairieLearn']::text[], 'required'::text)$$,
  'the public sees the answers'
);
reset role;

select * from finish();
rollback;
