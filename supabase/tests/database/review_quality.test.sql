-- pgTAP tests for quality, grade and course tags on reviews (supabase/migrations/20261207000000_review_quality_grade.sql,
-- #426, DECISIONS D134).
begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

-- What the public sees
select has_column('public', 'course_reviews', 'quality', 'course_reviews shows the quality rating');
select has_column('public', 'course_reviews', 'course_tags', 'course_reviews shows the course tags');
select hasnt_column('public', 'course_reviews', 'grade', 'course_reviews never shows a review''s grade');
select ok(has_table_privilege('anon', 'public.course_review_grades', 'select'), 'the public key reads course_review_grades');
select ok(
  not has_table_privilege('anon', 'public.course_review_grades', 'insert, update, delete'),
  'the public key cannot write through course_review_grades'
);
select hasnt_column('public', 'course_review_grades', 'reviewer', 'course_review_grades has no reviewer column');

-- Posting
create function pg_temp.post(who text, num text, quality int, grade text, course_tags jsonb, professor text default 'smith|jo')
returns text language sql as $$
  select public.post_review(jsonb_build_object(
    'subject', 'GEOL', 'number', num, 'term', '2026-fa', 'professor', professor, 'hours', 5, 'major', false,
    'attendance', 'optional', 'difficulty', 2, 'again', true, 'quality', quality, 'grade', grade,
    'course_tags', course_tags, 'tags', '[]'::jsonb, 'comment', '', 'reviewer', encode(sha256(who::bytea), 'hex')))
$$;
-- new functions are closed by default (D159): the helpers the service role calls are granted here
grant execute on function pg_temp.post(text, text, int, text, jsonb, text) to service_role;
set local role service_role;
select is(pg_temp.post('q1', '100', 5, 'A-', '["Curved exams", "Projects"]'), 'posted', 'post_review saves quality, a grade and course tags');
select is(
  public.post_review(jsonb_build_object(
    'subject', 'GEOL', 'number', '100', 'term', '2026-fa', 'hours', 5, 'major', false, 'attendance', 'optional',
    'difficulty', 2, 'again', true, 'tags', '[]'::jsonb, 'comment', '', 'reviewer', encode(sha256('q2'::bytea), 'hex'))),
  'invalid', 'a new review needs a quality rating'
);
select is(pg_temp.post('q3', '100', 6, null, '[]'), 'invalid', 'quality is 1 to 5');
select is(pg_temp.post('q4', '100', 3, 'E', '[]'), 'invalid', 'a grade must be one of the list');
select is(pg_temp.post('q5', '100', 3, null, '["Clear lectures"]'), 'invalid', 'course tags come from the course list');
select is(pg_temp.post('q6', '100', 3, null, '["Projects", "Projects"]'), 'invalid', 'a course tag is picked once');
select is(pg_temp.post('q7', '100', 3, null, null), 'posted', 'no grade and no course tags is fine');
reset role;
select is((select grade from private.reviews where reviewer = encode(sha256('q7'::bytea), 'hex')), null, 'no grade is stored as null');
select is(
  (select course_tags from private.reviews where reviewer = encode(sha256('q7'::bytea), 'hex')), '{}'::text[],
  'no course tags is stored as an empty list'
);

-- Grade totals: GEOL 100 has 1 graded review so far (q1, smith|jo). Add 3 more for smith|jo and 1 with no professor:
-- the course reaches 5 graded first, the professor only at 5 of their own.
set local role service_role;
do $$
begin
  perform pg_temp.post('g' || i, '100', 4, g, '[]') from unnest(array['B+', 'P', 'W']) with ordinality as x(g, i);
end $$;
reset role;
set local role anon;
select is((select count(*)::int from public.course_review_grades where subject = 'GEOL'), 0, 'no grades show under 5');
reset role;
set local role service_role;
do $$ begin perform pg_temp.post('none', '100', 4, 'C', '[]', null); end $$;
reset role;
set local role anon;
select is(
  (select row(graded, a, b, c, pass, withdrew)::text from public.course_review_grades where subject = 'GEOL' and professor is null),
  row(5, 1, 1, 1, 1, 1)::text,
  'the course shows its grades by letter once 5 reviews give one'
);
select is(
  (select count(*)::int from public.course_review_grades where subject = 'GEOL' and professor = 'smith|jo'), 0,
  'a professor with 4 graded reviews shows none'
);
reset role;
set local role service_role;
do $$ begin perform pg_temp.post('g5', '100', 4, 'A+', '[]'); end $$;
reset role;
set local role anon;
select is(
  (select graded from public.course_review_grades where subject = 'GEOL' and professor = 'smith|jo'), 5,
  'the professor shows once 5 of their reviews give a grade'
);
reset role;

select * from finish();
rollback;
