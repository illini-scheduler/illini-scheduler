-- pgTAP tests for step 3 of the review form (supabase/migrations/20261215000000_review_step3.sql, #535, D163).
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

select has_column('public', 'course_reviews', 'final_other', 'course_reviews shows the final''s typed format');
select has_column('public', 'course_reviews', 'midterms', 'course_reviews shows how many midterms');
select has_column('public', 'course_reviews', 'midterm_where', 'course_reviews shows where the midterms were');

create function pg_temp.post(who text, extra jsonb)
returns text language sql as $$
  select public.post_review(jsonb_build_object(
    'subject', 'GEOL', 'number', '104', 'term', '2026-fa', 'professor', 'smith|ann', 'hours', 5, 'major', false,
    'attendance', 'optional', 'difficulty', 2, 'again', true, 'quality', 4, 'tags', '[]'::jsonb, 'comment', '',
    'reviewer', encode(sha256(who::bytea), 'hex')) || extra)
$$;
grant execute on function pg_temp.post(text, jsonb) to service_role;

set local role service_role;
select is(pg_temp.post('a1', '{}'), 'posted', 'step 3 stays optional');
select is(pg_temp.post('a2', '{"final_format": "other", "final_other": "Group poster", "midterms": 2, "midterm_where": "cbtf"}'), 'posted', 'a typed final and midterms are kept');
select is(pg_temp.post('a3', '{"final_format": "in_person", "final_other": "Group poster"}'), 'invalid', 'typed text needs Other');
select is(pg_temp.post('a4', '{"final_format": "other", "final_other": " padded "}'), 'invalid', 'typed text is trimmed');
select is(pg_temp.post('a5', '{"midterms": 5}'), 'invalid', 'midterms go up to 4, meaning 4 or more');
select is(pg_temp.post('a6', '{"midterms": 0, "midterm_where": "cbtf"}'), 'invalid', 'no midterms, so nowhere');
select is(pg_temp.post('a7', '{"midterm_where": "cbtf"}'), 'invalid', 'where needs how many');
select is(pg_temp.post('a8', '{"syllabus": {"midterms": 2}}'), 'invalid', 'midterms are no longer syllabus facts');
reset role;

set local role anon;
select results_eq(
  $$select final_other, midterms::int, midterm_where from public.course_reviews where subject = 'GEOL' and number = '104' and final_other is not null$$,
  $$values ('Group poster'::text, 2, 'cbtf'::text)$$,
  'the public sees the answers'
);
select results_eq(
  $$select count(*)::int from public.course_reviews where subject = 'GEOL' and number = '104'$$,
  $$values (2)$$,
  'only the two valid reviews were stored'
);
reset role;

select * from finish();
rollback;
