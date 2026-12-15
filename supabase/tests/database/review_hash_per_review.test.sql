-- pgTAP tests for one hash per review (supabase/migrations/20261215050000_review_hash_per_review.sql, #531, D171): no
-- two of a student's rows share a value, and one review per course and term, 10 a day, 3 different reporters, no
-- re-posting a hidden review, Your data and deleting all still hold, for new rows and for rows from before.
begin;
create extension if not exists pgtap with schema extensions;
select plan(35);

select ok(not has_function_privilege('anon', 'public.mine(text[], text)', 'execute')
  and not has_function_privilege('authenticated', 'public.mine(text[], text)', 'execute'), 'only the API may list a student''s rows');
select ok(not has_function_privilege('anon', 'public.delete_mine(text[], text, uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.delete_mine(text[], text, uuid)', 'execute'), 'only the API may delete them');
select ok(not has_function_privilege('anon', 'public.adopt_mine(text, text[], text, jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.report_review_by(uuid, text, text, text, text[], text)', 'execute'),
  'only the API may rehash rows or report');
select ok(has_function_privilege('service_role', 'public.mine(text[], text)', 'execute')
  and has_function_privilege('service_role', 'public.delete_mine(text[], text, uuid)', 'execute')
  and has_function_privilege('service_role', 'public.adopt_mine(text, text[], text, jsonb)', 'execute')
  and has_function_privilege('service_role', 'public.report_review_by(uuid, text, text, text, text[], text)', 'execute'),
  'the API may run all four');

-- stand-ins for the API's HMACs: h(x) is a hash, slots(who) a student's 300 slots, today(who) their day hash
create function pg_temp.h(x text) returns text language sql as $$ select encode(sha256(x::bytea), 'hex') $$;
create function pg_temp.slots(who text) returns text[] language sql as $$
  select array(select pg_temp.h('owner:' || who || '|' || i) from generate_series(0, 299) i order by i) $$;
create function pg_temp.today(who text) returns text language sql as $$ select pg_temp.h('day:' || who) $$;
create function pg_temp.post(who text, num text, legacy text default null) returns text language sql as $$
  select public.post_review(jsonb_build_object(
    'subject', 'PHIL', 'number', num, 'term', '2026-fa', 'hours', 5, 'major', true, 'attendance', 'required',
    'difficulty', 3, 'again', true, 'quality', 3, 'tags', '[]'::jsonb, 'comment', '',
    'reviewer', pg_temp.h('review:' || who || '|PHIL|' || num || '|2026-fa'),
    'today', pg_temp.today(who), 'owners', to_jsonb(pg_temp.slots(who)), 'legacy', legacy))
$$;
create function pg_temp.id(who text, num text) returns uuid language sql as $$
  select public_id from private.reviews where subject = 'PHIL' and number = num and reviewer = pg_temp.h('review:' || who || '|PHIL|' || num || '|2026-fa') $$;
create function pg_temp.report(who text, review uuid, reason text default 'Personal attack', legacy text default null) returns text language sql as $$
  select public.report_review_by(review, reason, pg_temp.h('report:' || who || '|' || review), pg_temp.today(who), pg_temp.slots(who), legacy) $$;

-- run as the test's own role, which reads the private tables directly; the grants above say who may call them

-- New reviews: each its own hash and its own slot
select is(pg_temp.post('a', '101'), 'posted', 'a student posts a review');
select is(pg_temp.post('a', '102'), 'posted', 'and another of a different course');
select is(
  (select count(distinct reviewer)::int + count(distinct owner)::int from private.reviews where owner = any(pg_temp.slots('a'))), 4,
  'the two reviews share neither their hash nor their slot'
);
select is((select owner from private.reviews where public_id = pg_temp.id('a', '101')), (pg_temp.slots('a'))[1], 'the first review takes the first slot');
select is(pg_temp.post('a', '101'), 'duplicate', 'one review per course and term still holds');
select is(jsonb_array_length(public.mine(pg_temp.slots('a')) -> 'reviews'), 2, 'Your data lists the student''s two reviews');
select is(jsonb_array_length(public.mine(pg_temp.slots('b')) -> 'reviews'), 0, 'and another student sees none of them');

-- 10 a day
select is((select count(*)::int from generate_series(1, 10) i where pg_temp.post('b', (200 + i)::text) = 'posted'), 10, 'ten reviews in a day are taken');
select is(pg_temp.post('b', '300'), 'too_many', 'an eleventh is refused');
select is((select reviews::int from private.daily_counts where who = pg_temp.today('b')), 10, 'counted under the day''s hash');

-- Reports: one per student and review, three different students hide it
select is(pg_temp.report('r1', pg_temp.id('a', '102')), 'reported', 'a first report');
select is(pg_temp.report('r1', pg_temp.id('a', '102')), 'reported', 'the same student reporting again');
select is((select count(*)::int from private.review_reports where review_id = (select id from private.reviews where public_id = pg_temp.id('a', '102'))), 1,
  'counts once');
select is(pg_temp.report('r2', pg_temp.id('a', '102')), 'reported', 'a second student');
select is(pg_temp.report('r3', pg_temp.id('a', '102'), 'Names a student or TA'), 'hidden', 'a third student''s report of harm hides it');
select is(jsonb_array_length(public.mine(pg_temp.slots('r1')) -> 'reports'), 1, 'a reporter sees their report in Your data');

-- Deleting one: its note takes its slot, so the next review gets another, and a hidden one can't come back
select is(public.delete_mine(pg_temp.slots('a'), null, pg_temp.id('a', '102')), 1, 'a student deletes their hidden review');
select is((select owner from private.review_deletions where subject = 'PHIL' and number = '102'), (pg_temp.slots('a'))[2], 'its note keeps the slot');
select is(pg_temp.post('a', '102'), 'duplicate', 'a hidden review can''t be posted again');
select is(pg_temp.post('a', '103'), 'posted', 'another course can');
select is((select owner from private.reviews where public_id = pg_temp.id('a', '103')), (pg_temp.slots('a'))[3], 'in a slot no note holds');
select is(jsonb_array_length(public.mine(pg_temp.slots('a')) -> 'deletions'), 1, 'Your data lists the note');

-- Rows from before #531: found, counted, rehashed and deletable
insert into private.reviews (subject, number, term, hours, major, attendance, difficulty, again, comment, reviewer, status)
values ('PHIL', '500', '2026-fa', 5, true, 'required', 3, true, 'Old.', pg_temp.h('old:l'), 'approved'),
       ('PHIL', '501', '2026-fa', 5, true, 'required', 3, true, 'Old too.', pg_temp.h('old:m'), 'approved');
insert into private.review_reports (review_id, reason, reporter)
select id, 'Spam or fake', pg_temp.h('old:l') from private.reviews where comment = 'Old too.';
select is(jsonb_array_length(public.mine(pg_temp.slots('l'), pg_temp.h('old:l')) -> 'legacy'), 2, 'an old review and report are listed for rehashing');
select is(pg_temp.post('l', '500', pg_temp.h('old:l')), 'duplicate', 'a student can''t review again a class they reviewed before #531');
select is(pg_temp.report('l', (select public_id from private.reviews where comment = 'Old too.'), 'Spam or fake', pg_temp.h('old:l')), 'reported',
  'a review they reported before #531');
select is((select count(*)::int from private.review_reports where reporter is not null and review_id = (select id from private.reviews where comment = 'Old too.')), 1,
  'counts once');
select is(
  public.adopt_mine(pg_temp.today('l'), pg_temp.slots('l'), pg_temp.h('old:l'),
    (select jsonb_agg(case x ->> 'kind'
       when 'review' then x || jsonb_build_object('hash', pg_temp.h('review:l|PHIL|500|2026-fa'))
       else x || jsonb_build_object('hash', pg_temp.h('report:l|' || (x ->> 'review'))) end)
     from jsonb_array_elements(public.mine(pg_temp.slots('l'), pg_temp.h('old:l')) -> 'legacy') x)),
  2, 'adopt_mine rehashes both'
);
select is(
  (select jsonb_array_length(m -> 'reviews') + jsonb_array_length(m -> 'reports') + jsonb_array_length(m -> 'legacy')
   from public.mine(pg_temp.slots('l'), pg_temp.h('old:l')) m), 2,
  'they''re still the student''s, with nothing left to rehash'
);
select is(public.delete_mine(pg_temp.slots('m'), pg_temp.h('old:m')), 1, 'an old review not yet rehashed can be deleted');

-- The API from before keeps working: a review without `today` is posted the old way
select is(public.post_review(jsonb_build_object(
  'subject', 'PHIL', 'number', '600', 'term', '2026-fa', 'hours', 5, 'major', true, 'attendance', 'required',
  'difficulty', 3, 'again', true, 'quality', 3, 'tags', '[]'::jsonb, 'comment', '', 'reviewer', pg_temp.h('old:n'))), 'posted',
  'a post from the API before #531 is still taken');

-- Yesterday's counts go
insert into private.daily_counts (who, day, reviews) values (pg_temp.h('day:old'), current_date - 1, 3);
select is(private.forget_old_counts(), 1, 'forget_old_counts deletes yesterday''s counts');

select * from finish();
rollback;
