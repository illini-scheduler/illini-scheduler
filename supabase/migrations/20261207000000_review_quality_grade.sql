-- Quality, grade and course tags on reviews (#426, DECISIONS D133). A review now rates the class overall (1 to 5,
-- required on new reviews; reviews posted before this have none), may give the student's grade, and may pick up to 5
-- tags about how the course is run (COURSE_TAGS in web/lib/reviews.ts).
--
-- A grade is never shown with its review: course_reviews doesn't have it. course_review_grades counts grades by letter
-- for a course, and for each professor in it, only once 5 approved reviews give one, so nobody's grade can be read off
-- their review.

-- The course tags the form offers (COURSE_TAGS in web/lib/reviews.ts): at most 5, each once.
create or replace function private.review_course_tags_ok(tags text[])
returns boolean
language sql
immutable
set search_path = pg_catalog
as $$
  select cardinality(tags) <= 5
    and tags <@ array['Curved exams', 'Lots of reading', 'Participation', 'Projects', 'Lots of quizzes', 'Weekly homework']
    and cardinality(tags) = (select count(distinct t) from unnest(tags) as t)
$$;

alter table private.reviews
  add column quality smallint check (quality between 1 and 5),
  add column grade text check (grade in ('A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'D-', 'F', 'P', 'W')),
  add column course_tags text[] not null default '{}' check (private.review_course_tags_ok(course_tags));

comment on column private.reviews.quality is
  'How good the class was overall, 1 (poor) to 5 (excellent). Null only for reviews posted before it was asked (#426).';
comment on column private.reviews.grade is
  'The grade the student got (P pass or credit, W withdrew), or null when they''d rather not say. Only ever shown in course_review_grades'' totals (#426).';
comment on column private.reviews.course_tags is
  'Up to 5 tags about how the course is run, from COURSE_TAGS in web/lib/reviews.ts (#426).';

grant execute on function private.review_course_tags_ok(text[]) to service_role;

-- post_review as before (20261201000004_review_checks.sql), plus quality (required), grade and course tags.
create or replace function public.post_review(review jsonb)
returns text
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  rid bigint;
begin
  if review ->> 'quality' is null then
    return 'invalid';
  end if;
  if (select count(*) from private.reviews r
      where r.reviewer = review ->> 'reviewer' and r.created_at > now() - interval '1 day')
     + (select count(*) from private.review_deletions d
        where d.reviewer = review ->> 'reviewer' and d.deleted_at > now() - interval '1 day') >= 10 then
    return 'too_many';
  end if;
  if exists (select 1 from private.review_deletions d
             where d.reviewer = review ->> 'reviewer' and d.was_hidden and d.subject = review ->> 'subject'
               and d.number = review ->> 'number' and d.term = review ->> 'term') then
    return 'duplicate';
  end if;
  insert into private.reviews (subject, number, term, professor, hours, major, attendance, difficulty, again, quality,
                               grade, course_tags, tags, comment, reviewer, status, moderated_at)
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
    (review ->> 'quality')::smallint,
    nullif(review ->> 'grade', ''),
    coalesce(array(select jsonb_array_elements_text(coalesce(nullif(review -> 'course_tags', 'null'::jsonb), '[]'::jsonb))), '{}'),
    coalesce(array(select jsonb_array_elements_text(coalesce(review -> 'tags', '[]'::jsonb))), '{}'),
    coalesce(review ->> 'comment', ''),
    review ->> 'reviewer',
    'approved',
    now()
  )
  returning id into rid;
  if coalesce((review ->> 'flagged')::boolean, false) then
    insert into private.review_reports (review_id, reason, reporter) values (rid, 'Slur starred out automatically', null);
  end if;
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

-- course_reviews as before (20261201000002_reviews_no_threshold.sql), plus quality and course tags. Never the grade.
create or replace view public.course_reviews
with (security_invoker = false, security_barrier = true)
as
select
  a.public_id as id,
  a.subject,
  a.number,
  a.term,
  a.hours,
  a.major,
  a.attendance,
  a.difficulty,
  a.again,
  a.tags,
  a.comment,
  a.professor,
  a.quality,
  a.course_tags
from private.reviews a
where a.status = 'approved'
-- by the random id, so the rows' order doesn't follow the order they were posted in
order by a.subject, a.number, a.public_id;

comment on view public.course_reviews is
  'Approved course reviews, without who wrote them, when, or their grade (#318, #132, D101, #426).';

-- The grades reviewers gave, counted by letter: one row for each course (professor null) and one for each professor
-- named in it, each only once 5 approved reviews in it give a grade (D133). A+ to A- count as a, and so on; P is pass,
-- W withdrew.
create view public.course_review_grades
with (security_invoker = false, security_barrier = true)
as
with graded as (
  select subject, number, professor, left(grade, 1) as letter
  from private.reviews
  where status = 'approved' and grade is not null
),
counted as (
  select subject, number, null::text as professor, letter from graded
  union all
  select subject, number, professor, letter from graded where professor is not null
)
select
  subject,
  number,
  professor,
  count(*)::int as graded,
  count(*) filter (where letter = 'A')::int as a,
  count(*) filter (where letter = 'B')::int as b,
  count(*) filter (where letter = 'C')::int as c,
  count(*) filter (where letter = 'D')::int as d,
  count(*) filter (where letter = 'F')::int as f,
  count(*) filter (where letter = 'P')::int as pass,
  count(*) filter (where letter = 'W')::int as withdrew
from counted
group by subject, number, professor
having count(*) >= 5;

comment on view public.course_review_grades is
  'Grades reviewers gave, by letter, per course (professor null) and per professor, only once 5 approved reviews give one (#426, D133).';

revoke all on public.course_reviews, public.course_review_grades from public, anon, authenticated;
grant select on public.course_reviews, public.course_review_grades to anon, authenticated, service_role;
