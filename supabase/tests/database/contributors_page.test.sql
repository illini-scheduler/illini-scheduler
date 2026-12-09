-- pgTAP tests for supabase/migrations/20261210000000_contributors_page.sql (#457, DECISIONS D152).
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

-- only the service role may run them
select ok(not has_function_privilege('anon', 'public.recent_decisions(integer)', 'execute'), 'the public key cannot read decisions');
select ok(not has_function_privilege('authenticated', 'public.recent_decisions(integer)', 'execute'), 'a signed-in browser cannot read decisions');
select ok(has_function_privilege('service_role', 'public.recent_decisions(integer)', 'execute'), 'the API can read decisions');
select ok(not has_function_privilege('anon', 'public.nightly_starts(integer)', 'execute'), 'the public key cannot read the starts');
select ok(not has_function_privilege('authenticated', 'public.nightly_starts(integer)', 'execute'), 'a signed-in browser cannot read the starts');
select ok(not has_function_privilege('anon', 'public.old_sign_in_count()', 'execute'), 'the public key cannot count sign-ins');
select ok(not has_function_privilege('authenticated', 'public.old_sign_in_count()', 'execute'), 'a signed-in browser cannot count sign-ins');
select ok(not has_function_privilege('anon', 'public.reported_reviews()', 'execute'), 'the public key still cannot read the queue');
select ok(not has_function_privilege('anon', 'private.note_start_answers()', 'execute'), 'the public key cannot copy answers');

-- what they return: no comment, hash, address, review id or token
select is(
  (select array_agg(p.name::text order by p.ord) from unnest((select proargnames from pg_proc where oid = 'public.recent_decisions(integer)'::regprocedure)) with ordinality p(name, ord)),
  array['n', 'subject', 'number', 'term', 'decision', 'reason', 'moderator', 'reports', 'decided_at'],
  'recent_decisions returns the course, term, decision, reason, moderator, reports and time only'
);
select is(
  (select array_agg(p.name::text order by p.ord) from unnest((select proargnames from pg_proc where oid = 'public.nightly_starts(integer)'::regprocedure)) with ordinality p(name, ord)),
  array['n', 'started_at', 'repo', 'workflow', 'outcome', 'status'],
  'nightly_starts returns when, which workflow, the outcome and GitHub''s status only'
);
select is(
  (select array_agg(column_name::text order by ordinal_position) from information_schema.columns where table_schema = 'private' and table_name = 'nightly_starts'),
  array['id', 'started_at', 'repo', 'workflow', 'outcome', 'request_id', 'status'],
  'no column of private.nightly_starts could hold a token'
);

-- a decision shows in the history, newest first, capped at 50
insert into private.reviews (subject, number, term, hours, major, attendance, difficulty, again, quality, reviewer, status, comment)
values ('ZZD', '101', '2026-fa', 5, true, 'required', 3, true, 4, encode(sha256('zzd'::bytea), 'hex'), 'approved', 'secret words');
insert into private.review_reports (review_id, reason, reporter)
select id, 'Spam or fake', repeat('1', 64) from private.reviews where subject = 'ZZD';
select is((select reports from public.reported_reviews() where subject = 'ZZD'), 1, 'the queue has the reported review');
select ok((select last_reported >= first_reported from public.reported_reviews() where subject = 'ZZD'), 'the queue says when the last report came');
select is(public.decide_review((select public_id from private.reviews where subject = 'ZZD'), 'hide', 'Spam', 'someone'), 'hidden', 'a decision');
select results_eq(
  $$select subject, decision, reason, moderator, reports from public.recent_decisions(1)$$,
  $$values ('ZZD'::text, 'hide'::text, 'Spam'::text, 'someone'::text, 1)$$,
  'the history has the decision, newest first'
);
select is((select count(*)::integer from public.recent_decisions(500)), (select least(count(*), 50)::integer from private.review_decisions), 'at most 50');

-- a missing token is noted; a start in the other hour isn't
select is(private.start_workflow('illini-scheduler/data', 'nightly.yml', 3, '2026-12-07 09:05+00'), 'no_token', 'without the token it says so');
select results_eq(
  $$select repo, workflow, outcome, status from public.nightly_starts(1)$$,
  $$values ('illini-scheduler/data'::text, 'nightly.yml'::text, 'no_token'::text, null::integer)$$,
  'and the page sees it'
);
select is(public.old_sign_in_count() >= 0, true, 'the old sign-in count is a number');

select * from finish();
rollback;
