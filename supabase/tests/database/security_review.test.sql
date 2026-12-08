-- pgTAP tests for supabase/migrations/20261209000001_security_review.sql (#462, DECISIONS D149).
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

-- #467: the cap on live reads across instances
select ok(not has_function_privilege('anon', 'public.take_outbound(text, integer)', 'execute'), 'the public key cannot take a live read');
select ok(not has_function_privilege('authenticated', 'public.take_outbound(text, integer)', 'execute'), 'a signed-in browser cannot take a live read');
set local role service_role;
select is(public.take_outbound('mtd', 2), true, 'the first read in a minute is allowed');
select is(public.take_outbound('mtd', 2), true, 'the second is allowed');
select is(public.take_outbound('mtd', 2), false, 'the third, over 2 a minute, is refused');
select is(public.take_outbound('course_explorer', 2), true, 'each site counts on its own');
select is(public.take_outbound('elsewhere', 2), false, 'an unknown site is refused');
reset role;

-- #468: what three reports hide, and the daily cap
create function pg_temp.review(subject text)
returns uuid language sql as $$
  insert into private.reviews (subject, number, term, hours, major, attendance, difficulty, again, quality, reviewer, status)
  values (subject, '101', '2026-fa', 5, true, 'required', 3, true, 4, encode(sha256(subject::bytea), 'hex'), 'approved')
  returning public_id
$$;
do $$
begin
  perform set_config('test.spam', pg_temp.review('ZZA')::text, true);
  perform set_config('test.harm', pg_temp.review('ZZB')::text, true);
  for i in 1..10 loop
    perform set_config('test.r' || i, pg_temp.review('ZC' || chr(64 + i))::text, true);
  end loop;
end
$$;
set local role service_role;
select is(public.report_review(current_setting('test.spam')::uuid, 'Spam or fake', repeat('1', 64)), 'reported', 'a spam report queues it');
select is(public.report_review(current_setting('test.spam')::uuid, 'Not about this course', repeat('2', 64)), 'reported', 'an off-topic report queues it');
select is(public.report_review(current_setting('test.spam')::uuid, 'Spam or fake', repeat('3', 64)), 'reported',
  'three reports of spam or off-topic leave it showing, for a person to check');
do $$
begin
  perform public.report_review(current_setting('test.harm')::uuid, 'Personal attack', repeat('1', 64));
  perform public.report_review(current_setting('test.harm')::uuid, 'Names a student or TA', repeat('2', 64));
end
$$;
select is(public.report_review(current_setting('test.harm')::uuid, 'Personal attack', repeat('3', 64)), 'hidden',
  'three reports of harm from three students hide it at once');
-- a student who has reported 10 reviews today can't report an 11th
do $$
begin
  for i in 1..10 loop
    perform public.report_review(current_setting('test.r' || i)::uuid, 'Spam or fake', repeat('9', 64));
  end loop;
end
$$;
select is(public.report_review(current_setting('test.spam')::uuid, 'Spam or fake', repeat('9', 64)), 'too_many', 'an 11th report in a day is refused');
reset role;
select is((select status from private.reviews where public_id = current_setting('test.spam')::uuid), 'approved', 'the spam-reported review still shows');

-- #463: the sign-up hook refuses every address but name@illinois.edu
select ok(not has_function_privilege('anon', 'public.hook_illinois_only(jsonb)', 'execute'), 'the public key cannot run the sign-up hook');
select is(public.hook_illinois_only('{"user": {"email": "NetID@Illinois.edu"}}'), '{}'::jsonb, 'an @illinois.edu address may sign up');
select is(public.hook_illinois_only('{"user": {"email": "someone@example.com"}}') -> 'error' ->> 'http_code', '403', 'another domain is refused');
select is(public.hook_illinois_only('{"user": {"email": "someone@illinois.edu.example"}}') -> 'error' ->> 'http_code', '403', 'a look-alike domain is refused');
select is(public.hook_illinois_only('{"user": {"phone": "12175550123"}}') -> 'error' ->> 'http_code', '403', 'a sign-up with no address is refused');

select * from finish();
rollback;
