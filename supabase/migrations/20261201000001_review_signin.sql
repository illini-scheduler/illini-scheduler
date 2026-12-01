-- Verified reviews, shown at once (#132, DECISIONS D100). The API now checks a Google sign-in with an @illinois.edu
-- address, so `reviewer` is again an HMAC of the address (D86.2), and a review is approved when it's posted. Readers
-- report a review instead; three reports hide it until a maintainer looks (#134).

comment on column private.reviews.reviewer is
  'HMAC-SHA256 of the student''s @illinois.edu address (lower case), keyed with the function secret REVIEWER_HASH_KEY. The address is never stored.';

create or replace function public.post_review(review jsonb)
returns text
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  if (select count(*) from private.reviews r
      where r.reviewer = review ->> 'reviewer' and r.created_at > now() - interval '1 day') >= 10 then
    return 'too_many';
  end if;
  insert into private.reviews (subject, number, term, professor, hours, major, attendance, difficulty, again, tags,
                               comment, reviewer, status, moderated_at)
  values (
    review ->> 'subject',
    review ->> 'number',
    review ->> 'term',
    nullif(review ->> 'professor', ''),
    (review ->> 'hours')::smallint,
    (review ->> 'major')::boolean,
    review ->> 'attendance',
    (review ->> 'difficulty')::smallint,
    (review ->> 'again')::boolean,
    coalesce(array(select jsonb_array_elements_text(coalesce(review -> 'tags', '[]'::jsonb))), '{}'),
    coalesce(review ->> 'comment', ''),
    review ->> 'reviewer',
    'approved',
    now()
  );
  return 'posted';
exception
  when unique_violation then
    return 'duplicate';
  when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range
    or invalid_parameter_value then
    return 'invalid';
end
$$;

-- Who reported: the same keyed hash of a signed-in student's address as `reviewer`, once per review, so one student
-- can't hide a review alone.
alter table private.review_reports
  add column reporter text check (reporter ~ '^[0-9a-f]{64}$'),
  add constraint review_reports_once unique (review_id, reporter);

-- A student's report of an approved review, by its public id. Reports from 3 different students hide it. Answers
-- 'reported' (a second report from the same student counts once), 'hidden' or 'not_found' (no such review, or it isn't
-- shown). Only the service role (the API) may call it.
create function public.report_review(review_id uuid, reason text, reporter text)
returns text
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  rid bigint;
  n int;
begin
  select r.id into rid from private.reviews r where r.public_id = report_review.review_id and r.status = 'approved';
  if rid is null then
    return 'not_found';
  end if;
  insert into private.review_reports (review_id, reason, reporter) values (rid, left(report_review.reason, 500), report_review.reporter)
    on conflict on constraint review_reports_once do nothing;
  select count(*) into n from private.review_reports p where p.review_id = rid;
  if n >= 3 then
    update private.reviews
      set status = 'hidden', status_reason = 'Hidden after 3 reports', moderated_at = now()
      where id = rid;
    return 'hidden';
  end if;
  return 'reported';
end
$$;

revoke all on function public.post_review(jsonb) from public, anon, authenticated;
grant execute on function public.post_review(jsonb) to service_role;
revoke all on function public.report_review(uuid, text, text) from public, anon, authenticated;
grant execute on function public.report_review(uuid, text, text) to service_role;
