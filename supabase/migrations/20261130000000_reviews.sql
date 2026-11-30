-- Anonymous course reviews (#318, #128). The questions are the Reviews page's (web/lib/reviews.ts, DECISIONS D84),
-- provisional until #131 settles them. Nothing here can be posted yet: #132 adds POST /v1/reviews, which checks the
-- student and writes with the service-role key.
--
-- The rows live in the schema `private`, which the REST API doesn't serve and the public key can't use. The public
-- reads two views in `public`: approved reviews without who wrote them or when, and per-course numbers, each only for
-- a course with at least 5 approved reviews, so nobody in a small class can be picked out (#131). A course's reviews
-- show their terms only when every term they're from has 5 approved reviews; otherwise none of them do, so a lone
-- review from a small term can't be told apart. Ids are random, so they don't give away the order of posting.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to service_role;

-- The tags the form offers (TAGS in web/lib/reviews.ts): at most 5, each once.
create or replace function private.review_tags_ok(tags text[])
returns boolean
language sql
immutable
set search_path = pg_catalog
as $$
  select cardinality(tags) <= 5
    and tags <@ array[
      'Clear lectures', 'Helpful office hours', 'Fair grading', 'Good feedback', 'Engaging', 'Organized',
      'Responds quickly',
      'Unclear lectures', 'Tough grader', 'Hard exams', 'Little feedback', 'Disorganized', 'Heavy workload',
      'Slow to respond'
    ]
    and cardinality(tags) = (select count(distinct t) from unnest(tags) as t)
$$;

create table private.reviews (
  id bigint generated always as identity primary key,
  -- the id the public sees: random, so it says nothing about when a review was posted
  public_id uuid not null unique default gen_random_uuid(),
  subject text not null check (subject ~ '^[A-Z]{2,5}$'),
  number text not null check (number ~ '^[0-9]{3}$'),
  -- the term the student took it, "2026-fa"
  term text not null check (term ~ '^[0-9]{4}-(sp|su|fa|wi)$'),
  -- hours a week on the class, lectures included (MAX_HOURS)
  hours smallint not null check (hours between 0 and 40),
  major boolean not null,
  attendance text not null check (attendance in ('required', 'optional')),
  difficulty smallint not null check (difficulty between 1 and 5),
  again boolean not null,
  tags text[] not null default '{}' check (private.review_tags_ok(tags)),
  comment text not null default '' check (char_length(comment) <= 1000),
  -- HMAC-SHA256 of the student's @illinois.edu address, in hex, keyed with the function secret REVIEWER_HASH_KEY, which is never in the
  -- database or the repository. The address itself is never stored (#131).
  reviewer text not null check (reviewer ~ '^[0-9a-f]{64}$'),
  status text not null default 'pending' check (status in ('pending', 'approved', 'hidden')),
  status_reason text check (char_length(status_reason) <= 500),
  created_at timestamptz not null default now(),
  moderated_at timestamptz,
  -- one review per student, course and term
  unique (reviewer, subject, number, term)
);

create index reviews_course on private.reviews (subject, number) where status = 'approved';

-- Reports for moderation (#134): which review, why and when. Nothing about who reported it.
create table private.review_reports (
  id bigint generated always as identity primary key,
  review_id bigint not null references private.reviews (id) on delete cascade,
  reason text not null check (char_length(reason) between 1 and 500),
  created_at timestamptz not null default now()
);

create index review_reports_review on private.review_reports (review_id);

-- Row-level security with no policies: only the service role, which bypasses it, reads or writes these tables.
alter table private.reviews enable row level security;
alter table private.review_reports enable row level security;
revoke all on all tables in schema private from public, anon, authenticated;
grant select, insert, update, delete on private.reviews, private.review_reports to service_role;
grant usage on all sequences in schema private to service_role;
grant execute on function private.review_tags_ok(text[]) to service_role;

-- The public views run with their owner's rights (security_invoker off), on purpose: the public key has no access to
-- private.reviews, so these views are the only way in, and they show only what's safe to show.
create view public.course_reviews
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
  a.comment
from approved a
join course_shown c on c.subject = a.subject and c.number = a.number
-- by the random id, so the rows' order doesn't follow the order they were posted in
order by a.subject, a.number, a.public_id;

comment on view public.course_reviews is
  'Approved anonymous course reviews, only for courses with at least 5 approved reviews; terms only when each has 5 (#318).';

create view public.course_review_summaries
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
group by subject, number
having count(*) >= 5;

comment on view public.course_review_summaries is
  'Per-course averages of approved reviews, only for courses with at least 5 (#318).';

revoke all on public.course_reviews, public.course_review_summaries from public, anon, authenticated;
grant select on public.course_reviews, public.course_review_summaries to anon, authenticated, service_role;
