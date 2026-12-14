-- How the course is run, step 3 of the review form (#535, DECISIONS D163): the final's Other as typed text, and the
-- midterms (how many, and where) as one-tap answers like the final. Midterms leave the syllabus facts (#529): no posted
-- review had syllabus facts when this was written (2026-12-14), so nothing moves.

alter table private.reviews
  add column final_other text check (char_length(final_other) between 1 and 40 and final_other = btrim(final_other)),
  add column midterms smallint check (midterms between 0 and 4),
  add column midterm_where text check (midterm_where in ('in_class', 'evening', 'cbtf', 'online', 'take_home')),
  add constraint reviews_final_other check (final_other is null or final_format = 'other'),
  add constraint reviews_midterm_where check (midterm_where is null or midterms > 0);

comment on column private.reviews.final_other is 'The final''s format as typed when the student picked Other (#535); never with another format.';
comment on column private.reviews.midterms is 'How many midterms: 0 to 3, or 4 meaning 4 or more (#535); null when not answered.';
comment on column private.reviews.midterm_where is 'Where the midterms were given (#535), only when there were some.';

-- Whether a review's step 3 answers fit those columns, checked before the review is stored so a bad one is 'invalid',
-- not an error. web/lib/reviews.ts postProblems checks the same.
create function private.course_run_ok(r jsonb)
returns boolean
language sql
immutable
set search_path = pg_catalog
as $$
  -- coalesce(..., false) throughout: a missing key makes a comparison null, and null must count as not ok
  select coalesce(
    (coalesce(jsonb_typeof(r -> 'final_other'), 'null') = 'null'
      or (jsonb_typeof(r -> 'final_other') = 'string' and r ->> 'final_format' = 'other'
          and char_length(r ->> 'final_other') between 1 and 40 and r ->> 'final_other' = btrim(r ->> 'final_other')))
    and (coalesce(jsonb_typeof(r -> 'midterms'), 'null') = 'null'
      or (jsonb_typeof(r -> 'midterms') = 'number' and coalesce((r ->> 'midterms') ~ '^[0-4]$', false)))
    and (coalesce(jsonb_typeof(r -> 'midterm_where'), 'null') = 'null'
      or (coalesce(r ->> 'midterm_where' in ('in_class', 'evening', 'cbtf', 'online', 'take_home'), false)
          and coalesce((r ->> 'midterms') ~ '^[1-4]$', false))),
    false)
$$;

revoke all on function private.course_run_ok(jsonb) from public, anon, authenticated;

-- syllabus_ok as before (20261214000000_syllabus_facts.sql), without midterms and midterm_where.
create or replace function private.syllabus_ok(f jsonb)
returns boolean
language plpgsql
immutable
set search_path = pg_catalog
as $$
declare
  w jsonb;
  parts text[] := '{}';
  total integer := 0;
  answered boolean := false;
begin
  if f is null or jsonb_typeof(f) <> 'object' then
    return false;
  end if;
  if exists (select 1 from jsonb_object_keys(f) k
             where k not in ('weights', 'cutoffs', 'a_cutoff', 'attendance', 'late',
                             'late_n', 'extra_credit', 'group_work', 'link')) then
    return false;
  end if;
  if coalesce(jsonb_typeof(f -> 'weights'), 'null') not in ('array', 'null') or jsonb_array_length(coalesce(nullif(f -> 'weights', 'null'::jsonb), '[]')) > 12 then
    return false;
  end if;
  for w in select * from jsonb_array_elements(coalesce(nullif(f -> 'weights', 'null'::jsonb), '[]')) loop
    if jsonb_typeof(w) <> 'object'
       or exists (select 1 from jsonb_object_keys(w) k where k not in ('part', 'pct', 'drop'))
       or jsonb_typeof(w -> 'part') <> 'string' or w ->> 'part' <> btrim(w ->> 'part')
       or char_length(w ->> 'part') not between 1 and 40 or (w ->> 'part') = any (parts)
       or jsonb_typeof(w -> 'pct') <> 'number' or (w ->> 'pct') !~ '^\d{1,3}$' or (w ->> 'pct')::int not between 1 and 100
       or (coalesce(jsonb_typeof(w -> 'drop'), 'null') <> 'null'
           and (jsonb_typeof(w -> 'drop') <> 'number' or (w ->> 'drop') !~ '^\d{1,2}$' or (w ->> 'drop')::int > 10)) then
      return false;
    end if;
    parts := parts || (w ->> 'part');
    total := total + (w ->> 'pct')::int;
    answered := true;
  end loop;
  if answered and total <> 100 then
    return false;
  end if;
  -- each other answer: null, or in range
  if coalesce(f ->> 'cutoffs', 'fixed') not in ('fixed', 'curved')
     or coalesce(f ->> 'attendance', 'graded') not in ('graded', 'required', 'not_required')
     or coalesce(f ->> 'late', 'none') not in ('none', 'penalty', 'grace') then
    return false;
  end if;
  if coalesce(jsonb_typeof(f -> 'a_cutoff'), 'null') <> 'null'
     and (f ->> 'cutoffs' is distinct from 'fixed' or jsonb_typeof(f -> 'a_cutoff') <> 'number'
          or (f ->> 'a_cutoff') !~ '^\d{2,3}$' or (f ->> 'a_cutoff')::int not between 50 and 100) then
    return false;
  end if;
  if coalesce(jsonb_typeof(f -> 'late_n'), 'null') <> 'null'
     and (f ->> 'late' not in ('penalty', 'grace') or f ->> 'late' is null or jsonb_typeof(f -> 'late_n') <> 'number'
          or (f ->> 'late_n') !~ '^\d{1,3}$' or (f ->> 'late_n')::int not between 1 and 100) then
    return false;
  end if;
  if coalesce(jsonb_typeof(f -> 'extra_credit'), 'null') not in ('boolean', 'null')
     or coalesce(jsonb_typeof(f -> 'group_work'), 'null') not in ('boolean', 'null') then
    return false;
  end if;
  -- a public https link, never a sign-in host; web/lib/syllabus.ts linkProblem has the full list
  if coalesce(jsonb_typeof(f -> 'link'), 'null') <> 'null' then
    if jsonb_typeof(f -> 'link') <> 'string' or char_length(f ->> 'link') > 300 or (f ->> 'link') !~ '^https://[^\s/@]+(/\S*)?$'
       or lower(substring(f ->> 'link' from '^https://([^/:?#]+)')) ~
          '(^|\.)(canvas\.illinois\.edu|instructure\.com|box\.com|drive\.google\.com|docs\.google\.com|onedrive\.live\.com|1drv\.ms|sharepoint\.com|login\.illinois\.edu|shibboleth\.illinois\.edu|learn\.illinois\.edu|compass2g\.illinois\.edu|mediaspace\.illinois\.edu|prairielearn\.com|gradescope\.com|campuswire\.com|piazza\.com|edstem\.org)$' then
      return false;
    end if;
    answered := true;
  end if;
  return answered
    or coalesce(jsonb_typeof(f -> 'cutoffs'), 'null') <> 'null'
    or coalesce(jsonb_typeof(f -> 'attendance'), 'null') <> 'null'
    or coalesce(jsonb_typeof(f -> 'late'), 'null') <> 'null'
    or coalesce(jsonb_typeof(f -> 'extra_credit'), 'null') <> 'null'
    or coalesce(jsonb_typeof(f -> 'group_work'), 'null') <> 'null';
end
$$;

-- post_review as before (20261214000000_syllabus_facts.sql), plus private.course_run_ok and the three new answers.
create or replace function public.post_review(review jsonb)
returns text
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  facts jsonb := nullif(review -> 'syllabus', 'null'::jsonb);
  res text;
  me private.reviews;
begin
  perform pg_advisory_xact_lock(hashtextextended('post_review:' || coalesce(review ->> 'reviewer', ''), 0));
  if (facts is not null and not private.syllabus_ok(facts)) or not private.course_run_ok(review) then
    return 'invalid';
  end if;
  res := private.post_review(review);
  if res <> 'posted' then
    return res;
  end if;
  -- the final's typed Other and the midterms (#535), on the row just posted
  update private.reviews r
  set final_other = nullif(review ->> 'final_other', ''),
      midterms = (review ->> 'midterms')::smallint,
      midterm_where = nullif(review ->> 'midterm_where', '')
  where r.reviewer = review ->> 'reviewer' and r.subject = review ->> 'subject' and r.number = review ->> 'number'
    and r.term = review ->> 'term';
  if facts is null then
    return res;
  end if;
  -- one lock per course and term, so two matching posts at the same moment both see the other
  perform pg_advisory_xact_lock(hashtextextended('syllabus:' || (review ->> 'subject') || (review ->> 'number') || (review ->> 'term'), 0));
  update private.reviews r set syllabus = facts, facts_status = 'waiting'
  where r.reviewer = review ->> 'reviewer' and r.subject = review ->> 'subject' and r.number = review ->> 'number'
    and r.term = review ->> 'term'
  returning * into me;
  if exists (select 1 from private.reviews o
             where o.id <> me.id and o.subject = me.subject and o.number = me.number and o.term = me.term
               and o.professor is not distinct from me.professor and o.ta = me.ta and o.status = 'approved'
               and o.facts_status in ('waiting', 'approved') and private.weights_match(o.syllabus -> 'weights', facts -> 'weights')) then
    update private.reviews r set facts_status = 'approved'
    where r.facts_status = 'waiting' and coalesce(r.syllabus ->> 'link', '') = ''
      and r.subject = me.subject and r.number = me.number and r.term = me.term
      and r.professor is not distinct from me.professor and r.ta = me.ta and r.status = 'approved'
      and private.weights_match(r.syllabus -> 'weights', facts -> 'weights');
  end if;
  return res;
end
$$;

revoke all on function public.post_review(jsonb) from public, anon, authenticated;
grant execute on function public.post_review(jsonb) to service_role;

-- course_reviews as before (20261214000000_syllabus_facts.sql), plus final_other, midterms and midterm_where.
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
  a.textbook,
  case when a.facts_status = 'approved' then a.syllabus end as syllabus,
  a.final_other,
  a.midterms,
  a.midterm_where
from private.reviews a
where a.status = 'approved'
order by a.subject, a.number, a.public_id;
