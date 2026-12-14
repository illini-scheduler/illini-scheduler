-- Syllabus facts on reviews (#529, DECISIONS D162): how the grade is split, the midterms, dropped scores, the letter
-- grade cutoffs, attendance, late work, extra credit, group work and a public syllabus link, as one optional jsonb
-- answer on a review. Never a syllabus file or its text. A review's rating and comment show at once, as before; its
-- facts show only once a contributor approves them, or once another student's review of the same course, term and
-- professor gives grading weights within 2 points of each part. A link always waits for a person.
-- The shapes match syllabusProblems in web/lib/syllabus.ts.

alter table private.reviews
  add column syllabus jsonb check (syllabus is null or (jsonb_typeof(syllabus) = 'object' and octet_length(syllabus::text) <= 4000)),
  add column facts_status text check (facts_status in ('waiting', 'approved', 'rejected')),
  add column facts_reason text check (char_length(facts_reason) between 1 and 500),
  add constraint reviews_facts_status check ((syllabus is null) = (facts_status is null));

comment on column private.reviews.syllabus is
  'What the student reported from the syllabus (#529): weights, midterms, cutoffs, attendance, late work, a public link. Never the file or its text.';
comment on column private.reviews.facts_status is
  'waiting until a contributor approves the syllabus facts or another student''s weights match (D162); null without facts.';

-- Whether a set of facts has the shape the form sends (web/lib/syllabus.ts, syllabusProblems).
create function private.syllabus_ok(f jsonb)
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
             where k not in ('weights', 'midterms', 'midterm_where', 'cutoffs', 'a_cutoff', 'attendance', 'late',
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
  if coalesce(jsonb_typeof(f -> 'midterms'), 'null') <> 'null'
     and (jsonb_typeof(f -> 'midterms') <> 'number' or (f ->> 'midterms') !~ '^\d$' or (f ->> 'midterms')::int > 6) then
    return false;
  end if;
  if coalesce(f ->> 'midterm_where', 'in_class') not in ('in_class', 'evening', 'cbtf', 'online', 'take_home')
     or coalesce(f ->> 'cutoffs', 'fixed') not in ('fixed', 'curved')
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
    or coalesce(jsonb_typeof(f -> 'midterms'), 'null') <> 'null'
    or coalesce(jsonb_typeof(f -> 'midterm_where'), 'null') <> 'null'
    or coalesce(jsonb_typeof(f -> 'cutoffs'), 'null') <> 'null'
    or coalesce(jsonb_typeof(f -> 'attendance'), 'null') <> 'null'
    or coalesce(jsonb_typeof(f -> 'late'), 'null') <> 'null'
    or coalesce(jsonb_typeof(f -> 'extra_credit'), 'null') <> 'null'
    or coalesce(jsonb_typeof(f -> 'group_work'), 'null') <> 'null';
end
$$;

-- Whether two sets of weights name the same parts, each within 2 points (D162.2). Empty weights never match.
create function private.weights_match(a jsonb, b jsonb)
returns boolean
language sql
immutable
set search_path = pg_catalog
as $$
  select jsonb_array_length(coalesce(nullif(a, 'null'::jsonb), '[]')) > 0
     and jsonb_array_length(coalesce(nullif(a, 'null'::jsonb), '[]')) = jsonb_array_length(coalesce(nullif(b, 'null'::jsonb), '[]'))
     and not exists (
       select 1 from jsonb_array_elements(a) x
       where not exists (
         select 1 from jsonb_array_elements(b) y
         where y ->> 'part' = x ->> 'part' and abs((y ->> 'pct')::int - (x ->> 'pct')::int) <= 2))
$$;

revoke all on function private.syllabus_ok(jsonb) from public, anon, authenticated;
revoke all on function private.weights_match(jsonb, jsonb) from public, anon, authenticated;

-- post_review as before (20261213000000_review_limits_lock.sql): the lock, then private.post_review, which reads only
-- the keys it knows. Facts that don't fit make the whole review invalid, as any other bad answer does. Once posted, the
-- facts are kept waiting, and approved with every other waiting set whose weights match (not ones with a link).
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
  if facts is not null and not private.syllabus_ok(facts) then
    return 'invalid';
  end if;
  res := private.post_review(review);
  if res <> 'posted' or facts is null then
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

-- course_reviews as before (20261209000000_review_course_run.sql), plus the syllabus facts once approved. Never the
-- grade, the facts' status or why they were rejected.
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
  case when a.facts_status = 'approved' then a.syllabus end as syllabus
from private.reviews a
where a.status = 'approved'
order by a.subject, a.number, a.public_id;

comment on view public.course_reviews is
  'Approved course reviews, without who wrote them, when, or their grade; syllabus facts only once approved (#318, #132, D101, #426, #456, #529).';

-- The facts waiting for a contributor, oldest first, at most 100: the course, term, professor and answers. Never who
-- wrote them or the review's comment.
create function public.waiting_syllabus_facts()
returns table (id uuid, subject text, number text, term text, professor text, ta boolean, syllabus jsonb, posted_at timestamptz)
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select r.public_id, r.subject, r.number, r.term, r.professor, r.ta, r.syllabus, r.created_at
  from private.reviews r
  where r.facts_status = 'waiting' and r.status = 'approved'
  order by r.created_at, r.public_id
  limit 100;
$$;

-- How many sets of facts wait, for the contributors' page when the caller only views (D149.2).
create function public.waiting_syllabus_count()
returns integer
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select count(*)::integer from private.reviews r where r.facts_status = 'waiting' and r.status = 'approved';
$$;

-- A contributor approves or rejects a review's syllabus facts, with a reason (D162.3). The review itself stays. Kept in
-- review_decisions like other decisions, as approve_facts or reject_facts.
alter table private.review_decisions drop constraint review_decisions_decision_check;
alter table private.review_decisions add constraint review_decisions_decision_check
  check (decision in ('approve', 'hide', 'delete', 'approve_facts', 'reject_facts'));

create function public.decide_syllabus(review_id uuid, decision text, reason text, moderator text)
returns text
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  r private.reviews;
begin
  if decision not in ('approve', 'reject') or coalesce(char_length(trim(reason)), 0) not between 1 and 500
     or moderator is null or moderator !~ '^[A-Za-z0-9_-]{1,40}$' then
    return 'invalid';
  end if;
  select * into r from private.reviews x where x.public_id = decide_syllabus.review_id and x.syllabus is not null for update;
  if r.id is null then
    return 'not_found';
  end if;
  insert into private.review_decisions (review_id, public_id, subject, number, term, decision, reason, moderator, reports)
  values (r.id, r.public_id, r.subject, r.number, r.term, decide_syllabus.decision || '_facts', trim(decide_syllabus.reason),
          decide_syllabus.moderator, 0);
  update private.reviews x
  set facts_status = case when decide_syllabus.decision = 'approve' then 'approved' else 'rejected' end,
      facts_reason = case when decide_syllabus.decision = 'reject' then left(trim(decide_syllabus.reason), 500) end
  where x.id = r.id;
  return case when decision = 'approve' then 'approved' else 'rejected' end;
end
$$;

-- new functions are closed by default (D159): only the API's service role may run these
revoke all on function public.waiting_syllabus_facts() from public, anon, authenticated;
grant execute on function public.waiting_syllabus_facts() to service_role;
revoke all on function public.waiting_syllabus_count() from public, anon, authenticated;
grant execute on function public.waiting_syllabus_count() to service_role;
revoke all on function public.decide_syllabus(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.decide_syllabus(uuid, text, text, text) to service_role;
