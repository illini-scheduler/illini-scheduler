-- Posting reviews (#132, DECISIONS D99). POST /v1/reviews (api/src/reviews.ts) checks a review and saves it through
-- public.post_review with the service-role key. Reviews are anonymous: `reviewer` is an HMAC of a random ID the
-- student's browser made, not of an address, so nothing in the database says who wrote a review. The professor is the
-- one the student picked, by their key in the course file ("challen|geoffrey"), and the public sees it only once that
-- professor has 5 approved reviews of the course.

alter table private.reviews
  add column professor text check (professor ~ '^[^|]{1,60}\|[^|]{0,60}$');

comment on column private.reviews.reviewer is
  'HMAC-SHA256 of a random ID the student''s browser made, keyed with the function secret REVIEWER_HASH_KEY (#132). Nothing that identifies the student.';
comment on column private.reviews.professor is
  'The professor the student picked, by their key in the course file; null when they did not say.';

-- Saves one review. Only the service role (the API) may call it. Answers 'posted', 'duplicate' (this browser already
-- reviewed the course for that term), 'too_many' (10 in a day from one browser) or 'invalid' (it breaks a check).
create function public.post_review(review jsonb)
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
                               comment, reviewer)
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
    review ->> 'reviewer'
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

revoke all on function public.post_review(jsonb) from public, anon, authenticated;
grant execute on function public.post_review(jsonb) to service_role;

-- The same view, plus the professor once they have 5 approved reviews of the course (a new last column).
create or replace view public.course_reviews
with (security_invoker = false, security_barrier = true)
as
with approved as (
  select * from private.reviews where status = 'approved'
),
terms as (
  select subject, number, term, count(*) as n from approved group by subject, number, term
),
course_shown as (
  select subject, number, bool_and(n >= 5) as terms_shown
  from terms
  group by subject, number
  having sum(n) >= 5
),
profs_shown as (
  select subject, number, professor
  from approved
  where professor is not null
  group by subject, number, professor
  having count(*) >= 5
)
select
  a.public_id as id,
  a.subject,
  a.number,
  -- null for every review of a course that has a term with fewer than 5 approved reviews
  case when c.terms_shown then a.term end as term,
  a.hours,
  a.major,
  a.attendance,
  a.difficulty,
  a.again,
  a.tags,
  a.comment,
  -- null unless this professor has 5 approved reviews of the course
  p.professor
from approved a
join course_shown c on c.subject = a.subject and c.number = a.number
left join profs_shown p on p.subject = a.subject and p.number = a.number and p.professor = a.professor
-- by the random id, so the rows' order doesn't follow the order they were posted in
order by a.subject, a.number, a.public_id;

comment on view public.course_reviews is
  'Approved anonymous course reviews, only for courses with at least 5 approved reviews; terms only when each has 5, professors only when they have 5 (#318, #132).';
