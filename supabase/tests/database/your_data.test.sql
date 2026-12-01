-- pgTAP tests for Your data (supabase/migrations/20261201000003_your_data.sql, #378): a student's own rows, by the
-- keyed hash of their address, and nobody else's.
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

-- Only the service role (the API) may run them
select ok(not has_function_privilege('anon', 'public.my_rows(text)', 'execute'), 'the public key cannot read anyone''s rows');
select ok(not has_function_privilege('authenticated', 'public.my_rows(text)', 'execute'), 'a signed-in user cannot call my_rows directly');
select ok(has_function_privilege('service_role', 'public.my_rows(text)', 'execute'), 'the API can read a student''s rows');
select ok(not has_function_privilege('anon', 'public.delete_my_rows(text, uuid)', 'execute'), 'the public key cannot delete rows');
select ok(not has_function_privilege('authenticated', 'public.delete_my_rows(text, uuid)', 'execute'), 'a signed-in user cannot call delete_my_rows directly');
select ok(not has_function_privilege('anon', 'private.forget_old_sign_ins()', 'execute'), 'the public key cannot delete sign-ins');

-- Student a: two reviews and one report; student b: one review
create function pg_temp.h(who text) returns text language sql as $$ select encode(sha256(who::bytea), 'hex') $$;
insert into private.reviews (subject, number, term, hours, major, attendance, difficulty, again, comment, reviewer, status)
values
  ('CS', '124', '2026-fa', 8, true, 'required', 3, true, 'Mine, first.', pg_temp.h('a'), 'approved'),
  ('CS', '128', '2026-fa', 6, true, 'optional', 2, true, 'Mine, second.', pg_temp.h('a'), 'approved'),
  ('CS', '124', '2026-fa', 9, false, 'required', 4, false, 'Someone else.', pg_temp.h('b'), 'approved');
insert into private.review_reports (review_id, reason, reporter)
select id, 'Spam or fake', pg_temp.h('a') from private.reviews where comment = 'Someone else.';

set local role service_role;
select is(jsonb_array_length(public.my_rows(pg_temp.h('a')) -> 'reviews'), 2, 'my_rows lists the student''s two reviews');
select is(jsonb_array_length(public.my_rows(pg_temp.h('a')) -> 'reports'), 1, 'and their one report');
select ok(
  not (public.my_rows(pg_temp.h('a')) -> 'reviews')::text like '%Someone else.%',
  'and nothing of another student''s'
);
select is(
  public.my_rows(pg_temp.h('a')) #>> '{reviews,0,reviewer}', pg_temp.h('a'),
  'each row comes as stored, with the keyed hash'
);
select ok(
  (public.my_rows(pg_temp.h('a')) #> '{columns,reviews}') ? 'reviewer'
    and not (public.my_rows(pg_temp.h('a')) #> '{columns,reviews}')::text ~* 'email|name|address|netid',
  'the column list has reviewer and no column for a name or an address'
);
select is(public.my_rows(pg_temp.h('nobody')) -> 'reviews', '[]'::jsonb, 'a student with no rows gets an empty list');

select is(
  public.delete_my_rows(pg_temp.h('b'), (select public_id from private.reviews where comment = 'Mine, first.')), 0,
  'a student cannot delete another student''s review'
);
select is(
  public.delete_my_rows(pg_temp.h('a'), (select public_id from private.reviews where comment = 'Mine, first.')), 1,
  'a student deletes one of their reviews'
);
select is(public.delete_my_rows(pg_temp.h('a')), 2, 'then everything else of theirs: one review and one report');
reset role;
select is((select count(*)::int from private.reviews where reviewer = pg_temp.h('b')), 1, 'the other student''s review stays');

-- Sign-ins older than two hours go
insert into auth.users (id, created_at, last_sign_in_at)
values (gen_random_uuid(), now() - interval '3 hours', now() - interval '3 hours'),
       (gen_random_uuid(), now() - interval '10 minutes', now() - interval '10 minutes');
select is(private.forget_old_sign_ins(), 1, 'forget_old_sign_ins deletes the sign-in from three hours ago, not the new one');

select * from finish();
rollback;
