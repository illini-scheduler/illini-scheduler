-- pgTAP tests for the lock on a student's daily caps (supabase/migrations/20261213000000_review_limits_lock.sql,
-- DECISIONS D155.2). Two sessions can't run here, so this checks the lock is taken and held, and that nothing can post
-- or report past it; reviews.test.sql and security_review.test.sql still check the caps themselves.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

select ok(not has_function_privilege('service_role', 'private.post_review(jsonb)', 'execute'), 'the API cannot post without the lock');
select ok(not has_function_privilege('service_role', 'private.report_review(uuid, text, text)', 'execute'), 'the API cannot report without the lock');
select ok(not has_function_privilege('anon', 'private.post_review(jsonb)', 'execute'), 'the public key cannot run the private post_review');
select ok(has_function_privilege('service_role', 'public.post_review(jsonb)', 'execute'), 'the API posts through public.post_review');
select ok(has_function_privilege('service_role', 'public.report_review(uuid, text, text)', 'execute'), 'the API reports through public.report_review');

-- advisory locks this session holds
create function pg_temp.held()
returns bigint language sql as $$
  select count(*) from pg_locks where locktype = 'advisory' and pid = pg_backend_pid()
$$;
create function pg_temp.post(who text, num text)
returns text language sql as $$
  select public.post_review(jsonb_build_object(
    'subject', 'GEOL', 'number', num, 'term', '2026-fa', 'hours', 5, 'major', false, 'attendance', 'optional',
    'difficulty', 2, 'again', true, 'quality', 4, 'tags', '[]'::jsonb, 'comment', '',
    'reviewer', encode(sha256(who::bytea), 'hex')))
$$;

select is(pg_temp.held(), 0::bigint, 'no lock before posting');
select is(pg_temp.post('lock-a', '103'), 'posted', 'posting still works through the lock');
select is(pg_temp.held(), 1::bigint, 'posting holds a lock on the student until the transaction ends');
select is(pg_temp.post('lock-a', '104'), 'posted', 'the same student posts again in the same transaction (the lock is theirs)');
select is(pg_temp.held(), 1::bigint, 'one lock per student, not one per post');

select * from finish();
rollback;
