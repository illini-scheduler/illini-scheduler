-- A person checks every reported review (#383, DECISIONS D107). Reviews still post approved at once; one report, or a
-- slur the filter starred out, puts a review in the queue, and three reports from different students still hide it at
-- once (D100.3). A maintainer decides in the SQL editor (docs/BACKEND.md, Moderating reviews), and each decision is
-- kept: who, when, what and why. Nothing here returns a reviewer's or reporter's hash. Only the service role (the API)
-- and the project's owner may run these.

-- A report is waiting until a decision checks it.
alter table private.review_reports
  add column checked_at timestamptz;

comment on column private.review_reports.checked_at is
  'When a maintainer decided on the reported review (public.decide_review); null while it waits in the queue.';

create index review_reports_unchecked on private.review_reports (review_id) where checked_at is null;

-- Every decision on a review, kept after the review is gone. No comment and no hash: the course, the term, what was
-- decided, why, and the maintainer's name (as they typed it in decide_review).
create table private.review_decisions (
  id bigint generated always as identity primary key,
  review_id bigint references private.reviews (id) on delete set null,
  public_id uuid not null,
  subject text not null,
  number text not null,
  term text not null,
  decision text not null check (decision in ('approve', 'hide', 'delete')),
  reason text not null check (char_length(reason) between 1 and 500),
  moderator text not null check (moderator ~ '^[A-Za-z0-9_-]{1,40}$'),
  reports integer not null,
  decided_at timestamptz not null default now()
);
create index on private.review_decisions (review_id);
alter table private.review_decisions enable row level security;
revoke all on private.review_decisions from public, anon, authenticated;
grant select, insert on private.review_decisions to service_role;
grant usage on all sequences in schema private to service_role;

-- report_review as before (20261201000001_review_signin.sql), but only reports nobody has checked count toward hiding:
-- a review a maintainer put back needs three new reports to hide again, and the students who reported it can't
-- report it twice (review_reports_once).
create or replace function public.report_review(review_id uuid, reason text, reporter text)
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
  select count(*) into n from private.review_reports p where p.review_id = rid and p.checked_at is null;
  if n >= 3 then
    update private.reviews
      set status = 'hidden', status_reason = 'Hidden after 3 reports', moderated_at = now()
      where id = rid;
    return 'hidden';
  end if;
  return 'reported';
end
$$;

-- Reports the filter makes itself have no reporter: they queue a review and count like one student's report.
comment on column private.review_reports.reporter is
  'Keyed hash of the reporting student''s address; null for a report the site made itself (a slur starred out, #383).';

-- post_review as before (20261201000003_your_data.sql), approved at once, plus: a review whose comment had a slur
-- starred out (`flagged`, set by the API) gets a report from the site, so a maintainer sees it.
create or replace function public.post_review(review jsonb)
returns text
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  rid bigint;
begin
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

-- How many reviews wait for a check. The scheduled workflow (review-checks.yml) reads only this number.
create function public.unchecked_report_count()
returns integer
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select count(distinct p.review_id)::integer from private.review_reports p where p.checked_at is null;
$$;

-- The queue, oldest first: each review waiting for a check, what everyone saw of it, whether it's hidden, and the
-- reasons it was reported. Never the reviewer's or the reporters' hash.
create function public.reported_reviews()
returns table (
  id uuid,
  subject text,
  number text,
  term text,
  professor text,
  comment text,
  tags text[],
  status text,
  status_reason text,
  reasons text[],
  reports integer,
  first_reported timestamptz
)
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select r.public_id, r.subject, r.number, r.term, r.professor, r.comment, r.tags, r.status, r.status_reason,
         array_agg(p.reason order by p.created_at), count(*)::integer, min(p.created_at)
  from private.reviews r
  join private.review_reports p on p.review_id = r.id and p.checked_at is null
  group by r.id
  order by min(p.created_at), r.public_id;
$$;

-- A maintainer's decision on a review, by its public id: 'approve' shows it again, 'hide' hides it with the reason,
-- 'delete' deletes it and leaves a note like a hidden review the student deleted (D105.4), so it can't be posted again
-- for that course and term. Every report waiting on it is checked, and the decision is kept. Answers 'approved',
-- 'hidden', 'deleted', 'not_found' or 'invalid' (an unknown decision, an empty reason, or a name that isn't one).
create function public.decide_review(review_id uuid, decision text, reason text, moderator text)
returns text
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  r private.reviews;
  n integer;
begin
  if decision not in ('approve', 'hide', 'delete') or coalesce(char_length(trim(reason)), 0) not between 1 and 500
     or moderator is null or moderator !~ '^[A-Za-z0-9_-]{1,40}$' then
    return 'invalid';
  end if;
  select * into r from private.reviews x where x.public_id = decide_review.review_id for update;
  if r.id is null then
    return 'not_found';
  end if;
  update private.review_reports p set checked_at = now() where p.review_id = r.id and p.checked_at is null;
  get diagnostics n = row_count;
  insert into private.review_decisions (review_id, public_id, subject, number, term, decision, reason, moderator, reports)
  values (r.id, r.public_id, r.subject, r.number, r.term, decide_review.decision, trim(decide_review.reason),
          decide_review.moderator, n);
  if decision = 'approve' then
    update private.reviews x set status = 'approved', status_reason = null, moderated_at = now() where x.id = r.id;
    return 'approved';
  elsif decision = 'hide' then
    update private.reviews x set status = 'hidden', status_reason = left(trim(decide_review.reason), 500), moderated_at = now()
      where x.id = r.id;
    return 'hidden';
  end if;
  insert into private.review_deletions (reviewer, subject, number, term, was_hidden)
  values (r.reviewer, r.subject, r.number, r.term, true);
  delete from private.reviews x where x.id = r.id;
  return 'deleted';
end
$$;

revoke all on function public.post_review(jsonb) from public, anon, authenticated;
grant execute on function public.post_review(jsonb) to service_role;
revoke all on function public.report_review(uuid, text, text) from public, anon, authenticated;
grant execute on function public.report_review(uuid, text, text) to service_role;
revoke all on function public.unchecked_report_count() from public, anon, authenticated;
grant execute on function public.unchecked_report_count() to service_role;
revoke all on function public.reported_reviews() from public, anon, authenticated;
grant execute on function public.reported_reviews() to service_role;
revoke all on function public.decide_review(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.decide_review(uuid, text, text, text) to service_role;
