-- pgTAP tests for the review tables (supabase/migrations/20261130000000_reviews.sql, #318).
begin;
create extension if not exists pgtap with schema extensions;
select plan(78);

-- Who can reach what
select ok(not has_schema_privilege('anon', 'private', 'usage'), 'the public key cannot use the private schema');
select ok(not has_schema_privilege('authenticated', 'private', 'usage'), 'a signed-in user cannot use the private schema');
select ok(
  (select relrowsecurity from pg_class where oid = 'private.reviews'::regclass),
  'private.reviews has row-level security on'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'private.review_reports'::regclass),
  'private.review_reports has row-level security on'
);
select hasnt_column('public', 'course_reviews', 'reviewer', 'course_reviews has no reviewer column');
select hasnt_column('public', 'course_reviews', 'created_at', 'course_reviews has no posting time');
select hasnt_column('public', 'course_reviews', 'status', 'course_reviews has no status');
select col_type_is('public', 'course_reviews', 'id', 'uuid', 'course_reviews shows a random id, not the posting order');

-- Rows: CS 124 has 4 approved, 1 pending and 1 hidden; MATH 231 has 5 approved
create function pg_temp.review(subject text, number text, who int, status text, again boolean default true)
returns void language sql as $$
  insert into private.reviews (subject, number, term, hours, major, attendance, difficulty, again, tags, comment,
                               reviewer, status)
  values (subject, number, '2026-fa', 8, true, 'required', 3, again, array['Clear lectures'], 'A fair course.',
          encode(sha256(who::text::bytea), 'hex'), status)
$$;
do $$
begin
  perform pg_temp.review('CS', '124', i, 'approved') from generate_series(1, 4) i;
  perform pg_temp.review('CS', '124', 5, 'pending');
  perform pg_temp.review('CS', '124', 6, 'hidden');
  perform pg_temp.review('MATH', '231', i, 'approved', i <= 4) from generate_series(1, 5) i;
end $$;

set local role anon;
select throws_ok($$ select * from private.reviews $$, '42501', null, 'the public key cannot read private.reviews');
select throws_ok(
  $$ insert into private.review_reports (review_id, reason) values (1, 'x') $$, '42501', null,
  'the public key cannot report through the table'
);
select is(
  (select count(*)::int from public.course_reviews where subject = 'CS'), 4,
  'a course with 4 approved reviews shows all 4 (no threshold, D101)'
);
select is(
  (select count(*)::int from public.course_reviews where subject = 'MATH'), 5,
  'a course with 5 approved reviews shows all 5'
);
select is((select count(*)::int from public.course_review_summaries), 2, 'every course with an approved review has a summary');
select is(
  (select again_percent from public.course_review_summaries where subject = 'MATH'), 80,
  'the summary counts who would take it again'
);
select ok(
  not has_table_privilege('anon', 'public.course_reviews', 'insert, update, delete'),
  'the public key cannot write through the view'
);
reset role;

do $$ begin perform pg_temp.review('CS', '124', 7, 'approved'); end $$;
set local role anon;
select is(
  (select count(*)::int from public.course_reviews where subject = 'CS'), 5,
  'the fifth approved review shows the course, without the pending and hidden ones'
);
reset role;

-- A sixth MATH 231 review, the only one from Spring 2026: every review shows its term
insert into private.reviews (subject, number, term, hours, major, attendance, difficulty, again, reviewer, status)
values ('MATH', '231', '2026-sp', 8, true, 'required', 3, true, encode(sha256('6'::bytea), 'hex'), 'approved');
set local role anon;
select is(
  (select count(*)::int from public.course_reviews where subject = 'MATH' and term is not null), 6,
  'every review shows its term'
);
select is(
  (select count(*)::int from public.course_reviews where subject = 'CS' and term = '2026-fa'), 5,
  'the terms are the ones the students took it'
);
select is(
  (select count(*)::int from public.course_reviews where term = '2026-sp'), 1,
  'a lone Spring 2026 review shows its term'
);
reset role;

-- One review per student, course and term
select throws_ok($$ select pg_temp.review('CS', '124', 1, 'pending') $$, '23505', null,
  'a second review of the same course and term by the same student fails');
select lives_ok(
  $$ insert into private.reviews (subject, number, term, hours, major, attendance, difficulty, again, reviewer)
     values ('CS', '124', '2026-sp', 8, true, 'optional', 3, true, encode(sha256('1'::bytea), 'hex')) $$,
  'the same student can review the same course for another term'
);

-- The form's limits hold in the database too
create function pg_temp.bad(col text, val text)
returns text language plpgsql as $$
declare row jsonb := jsonb_build_object(
  'subject', 'CS', 'number', '125', 'term', '2026-fa', 'hours', 8, 'major', true, 'attendance', 'required',
  'difficulty', 3, 'again', true, 'quality', 3, 'tags', '{}', 'comment', '', 'reviewer', encode(sha256('9'::bytea), 'hex'));
begin
  row := row || jsonb_build_object(col, val::jsonb);
  insert into private.reviews (subject, number, term, hours, major, attendance, difficulty, again, tags, comment, reviewer)
  select * from jsonb_to_record(row) as x(subject text, number text, term text, hours smallint, major boolean,
    attendance text, difficulty smallint, again boolean, tags text[], comment text, reviewer text);
  return 'inserted';
end $$;
select throws_ok($$ select pg_temp.bad('hours', '41') $$, '23514', null, 'more than 40 hours a week fails');
select throws_ok($$ select pg_temp.bad('difficulty', '0') $$, '23514', null, 'difficulty 0 fails');
select throws_ok($$ select pg_temp.bad('attendance', '"sometimes"') $$, '23514', null, 'an unknown attendance fails');
select throws_ok($$ select pg_temp.bad('term', '"fall 2026"') $$, '23514', null, 'a term not like 2026-fa fails');
select throws_ok($$ select pg_temp.bad('tags', '"{Mean}"') $$, '23514', null, 'a tag that is not on the list fails');
select throws_ok(
  $$ select pg_temp.bad('tags', '"{Engaging,Organized,Fair grading,Good feedback,Clear lectures,Hard exams}"') $$,
  '23514', null, 'six tags fail'
);
select throws_ok($$ select pg_temp.bad('tags', '"{Engaging,Engaging}"') $$, '23514', null, 'a tag twice fails');
select throws_ok(
  format($$ select pg_temp.bad('comment', %L) $$, to_jsonb(repeat('a', 1001))::text), '23514', null,
  'a comment over 1,000 characters fails'
);
select throws_ok($$ select pg_temp.bad('reviewer', '"someone@illinois.edu"') $$, '23514', null,
  'an email address cannot be stored as the reviewer');

-- Posting (supabase/migrations/20261201000000_review_posting.sql, #132): only the service role, through post_review
select ok(not has_function_privilege('anon', 'public.post_review(jsonb)', 'execute'),
  'the public key cannot post a review');
select ok(not has_function_privilege('authenticated', 'public.post_review(jsonb)', 'execute'),
  'a signed-in user cannot post a review');
select ok(has_function_privilege('service_role', 'public.post_review(jsonb)', 'execute'),
  'the service role (the API) can post a review');

set local role service_role;
select is(
  public.post_review(jsonb_build_object(
    'subject', 'PSYC', 'number', '100', 'term', '2026-fa', 'professor', 'smith|jo', 'hours', 6, 'major', false,
    'attendance', 'optional', 'difficulty', 2, 'again', true, 'quality', 3, 'tags', jsonb_build_array('Engaging', 'Organized'),
    'comment', 'Good intro.', 'reviewer', encode(sha256('p1'::bytea), 'hex'))),
  'posted', 'post_review saves a complete review'
);
select is(
  public.post_review(jsonb_build_object(
    'subject', 'PSYC', 'number', '100', 'term', '2026-fa', 'hours', 9, 'major', false, 'attendance', 'optional',
    'difficulty', 4, 'again', false, 'quality', 3, 'tags', '[]'::jsonb, 'comment', '', 'reviewer', encode(sha256('p1'::bytea), 'hex'))),
  'duplicate', 'the same browser cannot post a second review of the course for that term'
);
select is(
  public.post_review(jsonb_build_object(
    'subject', 'PSYC', 'number', '100', 'term', '2026-sp', 'hours', 41, 'major', false, 'attendance', 'optional',
    'difficulty', 4, 'again', false, 'quality', 3, 'tags', '[]'::jsonb, 'comment', '', 'reviewer', encode(sha256('p1'::bytea), 'hex'))),
  'invalid', 'a review that breaks a check is refused, not an error'
);
select is(
  public.post_review(jsonb_build_object(
    'subject', 'PSYC', 'number', '100', 'term', '2026-sp', 'hours', 4, 'major', false, 'attendance', 'optional',
    'difficulty', 4, 'again', false, 'quality', 3, 'tags', '"Engaging"'::jsonb, 'comment', '', 'reviewer', encode(sha256('p1'::bytea), 'hex'))),
  'invalid', 'tags that are not a list are refused'
);
select is(
  public.post_review(jsonb_build_object(
    'subject', 'PSYC', 'number', '100', 'term', '2026-sp', 'professor', 'no pipe', 'hours', 4, 'major', false,
    'attendance', 'optional', 'difficulty', 4, 'again', false, 'quality', 3, 'tags', '[]'::jsonb, 'comment', '',
    'reviewer', encode(sha256('p1'::bytea), 'hex'))),
  'invalid', 'a professor that is not a course-file key is refused'
);
do $$
begin
  for i in 1..9 loop
    perform public.post_review(jsonb_build_object(
      'subject', 'ECON', 'number', (100 + i)::text, 'term', '2026-fa', 'hours', 5, 'major', true,
      'attendance', 'required', 'difficulty', 3, 'again', true, 'quality', 3, 'tags', '[]'::jsonb, 'comment', '',
      'reviewer', encode(sha256('p1'::bytea), 'hex')));
  end loop;
end $$;
select is(
  public.post_review(jsonb_build_object(
    'subject', 'ECON', 'number', '200', 'term', '2026-fa', 'hours', 5, 'major', true, 'attendance', 'required',
    'difficulty', 3, 'again', true, 'quality', 3, 'tags', '[]'::jsonb, 'comment', '', 'reviewer', encode(sha256('p1'::bytea), 'hex'))),
  'too_many', 'an eleventh review from one browser in a day is refused'
);
reset role;
select is(
  (select status from private.reviews where subject = 'PSYC' and reviewer = encode(sha256('p1'::bytea), 'hex')),
  'approved', 'a posted review from a verified student is shown at once (D100)'
);
select is(
  (select professor from private.reviews where subject = 'PSYC' and reviewer = encode(sha256('p1'::bytea), 'hex')),
  'smith|jo', 'the professor is kept'
);
select is(
  (select tags from private.reviews where subject = 'PSYC' and reviewer = encode(sha256('p1'::bytea), 'hex')),
  array['Engaging', 'Organized'], 'the tags are kept'
);

-- Every review shows its professor: STAT 100 has 5 for smith|jo, 1 for doe|al
insert into private.reviews (subject, number, term, professor, hours, major, attendance, difficulty, again, reviewer,
                             status)
select 'STAT', '100', '2026-fa', case when i <= 5 then 'smith|jo' else 'doe|al' end, 5, true, 'required', 3, true,
       encode(sha256(('s' || i)::bytea), 'hex'), 'approved'
from generate_series(1, 6) i;
set local role anon;
select is(
  (select count(*)::int from public.course_reviews where subject = 'STAT' and professor = 'smith|jo'), 5,
  'a professor''s reviews show their key'
);
select is(
  (select count(*)::int from public.course_reviews where subject = 'STAT' and professor = 'doe|al'), 1,
  'a professor with one review is shown too'
);
select is(
  (select count(*)::int from public.course_reviews where subject = 'PSYC'), 1,
  'a course with one review shows it'
);
reset role;

-- Reports (D100): only the service role, and the third report hides the review
select ok(not has_function_privilege('anon', 'public.report_review(uuid, text, text)', 'execute'),
  'the public key cannot report directly');
select ok(has_function_privilege('service_role', 'public.report_review(uuid, text, text)', 'execute'),
  'the service role (the API) can report');
do $$
begin
  perform set_config('test.target',
    (select public_id::text from private.reviews where subject = 'MATH' and status = 'approved' order by id limit 1), true);
end $$;
set local role service_role;
select is(public.report_review(current_setting('test.target')::uuid, 'Personal attack', repeat('a', 64)), 'reported', 'a first report is recorded');
select is(public.report_review(current_setting('test.target')::uuid, 'Personal attack', repeat('a', 64)), 'reported', 'the same student reporting again counts once');
select is(public.report_review(current_setting('test.target')::uuid, 'Personal attack', repeat('b', 64)), 'reported', 'a second student''s report is recorded');
select is(public.report_review(current_setting('test.target')::uuid, 'Names a student or TA', repeat('c', 64)), 'hidden', 'a third student''s report of harm hides it (D149.4)');
select is(public.report_review(current_setting('test.target')::uuid, 'Spam or fake', repeat('d', 64)), 'not_found', 'a hidden review cannot be reported');
reset role;
set local role anon;
select is((select count(*)::int from public.course_reviews where subject = 'MATH'), 5,
  'the hidden review is gone from the public view');
reset role;

-- A person checks every report (#383, D107): one report queues a review, a decision takes it off and is kept
select ok(not has_function_privilege('anon', 'public.decide_review(uuid, text, text, text)', 'execute'),
  'the public key cannot decide on a review');
select ok(not has_function_privilege('anon', 'public.reported_reviews()', 'execute'), 'the public key cannot read the queue');
select ok(not has_function_privilege('anon', 'public.unchecked_report_count()', 'execute'), 'the public key cannot count the queue');
do $$
begin
  perform set_config('test.second',
    (select public_id::text from private.reviews where subject = 'MATH' and status = 'approved' order by id limit 1), true);
  perform set_config('test.reviewer',
    (select reviewer from private.reviews where public_id = current_setting('test.target')::uuid), true);
end $$;
set local role service_role;
select is(public.report_review(current_setting('test.second')::uuid, 'Not about this course', repeat('e', 64)), 'reported',
  'one report on another review');
select is(public.unchecked_report_count(), 2, 'one report is enough to queue a review');
select is((select count(*)::int from public.reported_reviews()), 2, 'the queue lists both reviews');
select is((select reports from public.reported_reviews() where id = current_setting('test.target')::uuid), 3,
  'the queue counts each review''s reports');
select is(
  (select array(select unnest(reasons) order by 1) from public.reported_reviews() where id = current_setting('test.target')::uuid),
  array['Names a student or TA', 'Personal attack', 'Personal attack'],
  'and lists their reasons'
);
select ok(
  position(current_setting('test.reviewer') in (select json_agg(q)::text from public.reported_reviews() q)) = 0
  and position(repeat('a', 64) in (select json_agg(q)::text from public.reported_reviews() q)) = 0,
  'the queue shows no reviewer or reporter hash'
);
select is(public.decide_review(current_setting('test.target')::uuid, 'maybe', 'x', 'ishaan'), 'invalid', 'an unknown decision is refused');
select is(public.decide_review(current_setting('test.target')::uuid, 'approve', '  ', 'ishaan'), 'invalid', 'a decision needs a reason');
select is(public.decide_review(gen_random_uuid(), 'approve', 'Fine', 'ishaan'), 'not_found', 'an unknown review is not found');
select is(public.decide_review(current_setting('test.target')::uuid, 'approve', 'Criticism of the course, not a person', 'ishaan'),
  'approved', 'a maintainer puts a hidden review back');
select is(public.unchecked_report_count(), 1, 'the decision takes it off the queue');
select is(public.report_review(current_setting('test.target')::uuid, 'Spam or fake', repeat('f', 64)), 'reported',
  'after a put-back, a new report counts from zero, not toward the old three');
select is(public.decide_review(current_setting('test.second')::uuid, 'delete', 'Names a TA', 'ishaan'), 'deleted',
  'a maintainer deletes a review');
select is(public.unchecked_report_count(), 1, 'the deleted review is off the queue');
select is(
  public.post_review(jsonb_build_object(
    'subject', 'HIST', 'number', '100', 'term', '2026-fa', 'hours', 5, 'major', false, 'attendance', 'optional',
    'difficulty', 2, 'again', true, 'quality', 3, 'tags', '[]'::jsonb, 'comment', 'A s**** in it.', 'flagged', true,
    'reviewer', encode(sha256('flag'::bytea), 'hex'))),
  'posted', 'a review with a slur starred out still posts'
);
select is(public.unchecked_report_count(), 2, 'and goes in the queue at once');
select is(
  (select status || ' ' || array_to_string(reasons, ',') from public.reported_reviews() where subject = 'HIST'),
  'approved Slur starred out automatically',
  'still showing, with the site''s own reason'
);
reset role;
select is((select status from private.reviews where public_id = current_setting('test.target')::uuid), 'approved',
  'the review that was put back shows again');
select is(
  (select moderator || ' ' || decision || ' ' || reports from private.review_decisions
   where public_id = current_setting('test.target')::uuid),
  'ishaan approve 3',
  'the decision is kept with who decided and how many reports it checked'
);
select is((select count(*)::int from private.reviews where public_id = current_setting('test.second')::uuid), 0,
  'the deleted review is gone');
select is(
  (select count(*)::int from private.review_decisions where public_id = current_setting('test.second')::uuid and decision = 'delete'),
  1, 'the deletion is kept on record'
);
select ok((select was_hidden from private.review_deletions order by id desc limit 1),
  'and leaves a note, so it can''t be posted again for that course and term');

select * from finish();
rollback;
