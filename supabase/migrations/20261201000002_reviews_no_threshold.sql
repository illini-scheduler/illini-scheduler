-- Reviews show at once (DECISIONS D101): the maintainer removed the 5-review thresholds (D86.5, D99.4). Every approved
-- review shows, with its term and its professor, and every course with one has a summary. Still no reviewer, status or
-- posting time, and the id is random.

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
  a.professor
from private.reviews a
where a.status = 'approved'
-- by the random id, so the rows' order doesn't follow the order they were posted in
order by a.subject, a.number, a.public_id;

comment on view public.course_reviews is
  'Approved course reviews, without who wrote them or when (#318, #132, D101).';

create or replace view public.course_review_summaries
with (security_invoker = false, security_barrier = true)
as
select
  subject,
  number,
  count(*)::int as reviews,
  round(avg(hours), 1) as hours,
  round(avg(difficulty), 1) as difficulty,
  round(avg(again::int) * 100)::int as again_percent,
  round(avg(major::int) * 100)::int as major_percent,
  round(avg((attendance = 'required')::int) * 100)::int as attendance_required_percent
from private.reviews
where status = 'approved'
group by subject, number;

comment on view public.course_review_summaries is
  'Per-course averages of approved reviews (#318, D101).';
