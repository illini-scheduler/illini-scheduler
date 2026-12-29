-- pgTAP tests for syllabus facts on reviews (supabase/migrations/20261214000000_syllabus_facts.sql, #529, D162).
begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

select has_column('public', 'course_reviews', 'syllabus', 'course_reviews shows approved syllabus facts');
select hasnt_column('public', 'course_reviews', 'facts_status', 'course_reviews never shows the facts'' status');

create function pg_temp.post(who text, prof text, facts jsonb)
returns text language sql as $$
  select public.post_review(jsonb_build_object(
    'subject', 'GEOL', 'number', '103', 'term', '2026-fa', 'professor', prof, 'hours', 5, 'major', false,
    'attendance', 'optional', 'difficulty', 2, 'again', true, 'quality', 4, 'tags', '[]'::jsonb, 'comment', '',
    'reviewer', encode(sha256(who::bytea), 'hex'), 'syllabus', facts))
$$;
grant execute on function pg_temp.post(text, text, jsonb) to service_role;
create function pg_temp.facts(who text)
returns text language sql security definer as $$
  select facts_status from private.reviews where reviewer = encode(sha256(who::bytea), 'hex') and subject = 'GEOL' and number = '103'
$$;
grant execute on function pg_temp.facts(text) to service_role;

-- these are the rules on manual; syllabus_auto.test.sql has automatic (#563)
insert into private.syllabus_setting (auto, changed_by) values (false, 'test');

set local role service_role;
select is(pg_temp.post('s1', 'smith|ann', null), 'posted', 'facts are optional');
select is(pg_temp.facts('s1'), null, 'a review without facts has no facts status');
select is(
  pg_temp.post('s2', 'smith|ann', '{"weights": [{"part": "Homework", "pct": 30, "drop": 2}, {"part": "Final exam", "pct": 70}], "attendance": "graded"}'),
  'posted', 'weights that add to 100 are kept'
);
select is(pg_temp.facts('s2'), 'waiting', 'new facts wait for a check');
select is(pg_temp.post('s3', 'smith|ann', '{"weights": [{"part": "Homework", "pct": 30}, {"part": "Final exam", "pct": 60}]}'), 'invalid', 'weights that add to 90 are refused');
select is(pg_temp.post('s4', 'smith|ann', '{"weights": [{"part": "Homework", "pct": 50}, {"part": "Homework", "pct": 50}]}'), 'invalid', 'a part named twice is refused');
select is(pg_temp.post('s5', 'smith|ann', '{"syllabus_text": "Week 1..."}'), 'invalid', 'syllabus text is never taken');
select is(pg_temp.post('s6', 'smith|ann', '{"link": "https://canvas.illinois.edu/courses/1/syllabus"}'), 'invalid', 'a Canvas link is refused');
select is(pg_temp.post('s7', 'smith|ann', '{"a_cutoff": 93}'), 'invalid', 'an A cutoff needs fixed cutoffs');
select is(pg_temp.post('s8', 'smith|ann', '{}'), 'invalid', 'facts with no answer are refused');
select is(
  pg_temp.post('s9', 'jones|bo', '{"weights": [{"part": "Homework", "pct": 31}, {"part": "Final exam", "pct": 69}]}'),
  'posted', 'another professor''s facts are kept'
);
select is(pg_temp.facts('s9'), 'waiting', 'matching weights for another professor don''t approve');
select is(
  pg_temp.post('s10', 'smith|ann', '{"weights": [{"part": "Homework", "pct": 32}, {"part": "Final exam", "pct": 68}], "cutoffs": "curved"}'),
  'posted', 'a second student''s facts are kept'
);
select is(pg_temp.facts('s2') || ' ' || pg_temp.facts('s10'), 'approved approved', 'weights within 2 points approve both');
select is(
  pg_temp.post('s11', 'smith|ann', '{"weights": [{"part": "Homework", "pct": 30}, {"part": "Final exam", "pct": 70}], "link": "https://example.edu/geol103.html"}'),
  'posted', 'a public link is kept'
);
select is(pg_temp.facts('s11'), 'waiting', 'facts with a link wait for a person even when the weights match');
reset role;

set local role anon;
select results_eq(
  $$select count(*)::int from public.course_reviews where subject = 'GEOL' and number = '103' and syllabus is not null$$,
  $$values (2)$$,
  'the public sees only approved facts'
);
reset role;

select * from finish();
rollback;
