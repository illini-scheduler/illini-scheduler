-- How the course is run, on reviews (#456, DECISIONS D148): the final's format, where assignments were turned in and
-- whether the textbook was needed. All three are optional; reviews posted before this have none.

-- Where assignments were turned in: at most 3, each once, each a name from PLATFORMS in web/lib/reviews.ts or a typed
-- one of 1 to 40 characters with no spaces around it. The API checks typed names for contact details and stars out
-- curse words and slurs, like the comment.
create or replace function private.review_platforms_ok(platforms text[])
returns boolean
language sql
immutable
set search_path = pg_catalog
as $$
  select cardinality(platforms) <= 3
    and cardinality(platforms) = (select count(distinct p) from unnest(platforms) as p)
    and coalesce((select bool_and(char_length(p) between 1 and 40 and p = btrim(p)) from unnest(platforms) as p), true)
$$;

alter table private.reviews
  add column final_format text check (final_format in ('in_person', 'online', 'project', 'presentation', 'none', 'other')),
  add column platforms text[] not null default '{}' check (private.review_platforms_ok(platforms)),
  add column textbook text check (textbook in ('required', 'optional', 'none'));

comment on column private.reviews.final_format is
  'How the final was given (FINAL_FORMATS in web/lib/reviews.ts), or null when not answered (#456).';
comment on column private.reviews.platforms is
  'Where assignments were turned in: up to 3, from PLATFORMS in web/lib/reviews.ts or typed (#456).';
comment on column private.reviews.textbook is
  'Whether the textbook was required, optional or not used, as the student saw it, or null when not answered (#456).';

grant execute on function private.review_platforms_ok(text[]) to service_role;

-- post_review as before (20261208000000_review_ta.sql), plus final_format, platforms and textbook.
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
                               quality, grade, course_tags, final_format, platforms, textbook, tags, comment, reviewer,
                               status, moderated_at)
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
    nullif(review ->> 'final_format', ''),
    coalesce(array(select jsonb_array_elements_text(coalesce(nullif(review -> 'platforms', 'null'::jsonb), '[]'::jsonb))), '{}'),
    nullif(review ->> 'textbook', ''),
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

-- course_reviews as before (20261208000000_review_ta.sql), plus final_format, platforms and textbook. Never the grade.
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
  a.ta,
  a.final_format,
  a.platforms,
  a.textbook
from private.reviews a
where a.status = 'approved'
-- by the random id, so the rows' order doesn't follow the order they were posted in
order by a.subject, a.number, a.public_id;

comment on view public.course_reviews is
  'Approved course reviews, without who wrote them, when, or their grade (#318, #132, D101, #426, #456).';
