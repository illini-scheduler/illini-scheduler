-- "A teaching assistant" as the person who taught a review's class (DECISIONS D137). A student who took a class
-- with a TA instead of a professor picks it in place of a professor: the review then names no professor (professor
-- null) and has ta true. A TA review counts for the course, never for a professor.

alter table private.reviews
  add column ta boolean not null default false,
  add constraint reviews_ta_no_professor check (not (ta and professor is not null));

comment on column private.reviews.ta is
  'True when the student took the class with a teaching assistant instead of a professor; professor is then null (D137).';

-- post_review as before (20261207000000_review_quality_grade.sql), plus ta.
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
  insert into private.reviews (subject, number, term, professor, ta, hours, major, attendance, difficulty, again,
                               quality, grade, course_tags, tags, comment, reviewer, status, moderated_at)
  values (
    review ->> 'subject',
    review ->> 'number',
    review ->> 'term',
    nullif(review ->> 'professor', ''),
    coalesce((review ->> 'ta')::boolean, false),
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

-- course_reviews as before (20261207000000_review_quality_grade.sql), plus ta. Never the grade.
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
  a.course_tags,
  a.ta
from private.reviews a
where a.status = 'approved'
-- by the random id, so the rows' order doesn't follow the order they were posted in
order by a.subject, a.number, a.public_id;

comment on view public.course_reviews is
  'Approved course reviews, without who wrote them, when, or their grade (#318, #132, D101, #426).';
