-- One keyed hash per review, not per student (#531, DECISIONS D171). Until now every review, report and deletion note
-- of one student carried the same `reviewer` (or `reporter`), the HMAC of their address, so anyone with a copy of the
-- database could see that one ID wrote these 6 reviews and these 2 reports. Now the API sends, for each row, a hash
-- no other row of the student's shares:
--
--   reviewer  HMAC(key, "review:" address | subject | number | term): one review per course and term, as before, and
--             a hidden review's note still stops the same course and term being posted again.
--   reporter  HMAC(key, "report:" address | review id): three different students still hide a review.
--   owner     HMAC(key, "owner:" address | i) for i = 0, 1, 2 ...: a numbered slot. The API sends the student's first
--             300 and the database gives each new review, report or note the first slot no row holds, so Your data
--             and My reviews find a student's rows by their slots, and no two rows share one.
--   today     HMAC(key, "day:" address | date): the 10 reviews and 10 reports a day, counted in private.daily_counts,
--             whose rows go the next day, so nothing ties today's posts to yesterday's.
--
-- Rows posted before this have `owner` null and the old per-student hash. The API also sends that hash (`legacy`):
-- those rows still list, delete and count as the student's, and the first time the student opens Your data or My
-- reviews the API rehashes them and gives them slots (public.adopt_mine). Nothing is dropped.
--
-- public.my_rows, public.delete_my_rows and the three-argument public.report_review stay as they were, and
-- public.post_review still takes a review without `today` the old way, so the API deployed before this keeps working
-- until the new one is. A later migration drops them.

alter table private.reviews add column owner text unique check (owner ~ '^[0-9a-f]{64}$');
alter table private.review_reports add column owner text unique check (owner ~ '^[0-9a-f]{64}$');
-- a note takes the slot of the review it replaces, so the slot isn't handed to another review while the note stays;
-- not unique, so a deletion can never fail on it
alter table private.review_deletions add column owner text check (owner ~ '^[0-9a-f]{64}$');
create index on private.review_deletions (owner);

comment on column private.reviews.reviewer is
  'HMAC-SHA256 of "review:" and the student''s address, subject, number and term (#531), keyed with REVIEWER_HASH_KEY: one per review. Rows from before #531 hold the HMAC of the address alone until the student next opens Your data.';
comment on column private.reviews.owner is
  'One of the student''s numbered slots (#531): HMAC-SHA256 of "owner:", the address and a number. Null on rows from before #531 until they are rehashed.';
comment on column private.review_reports.owner is
  'The reporter''s numbered slot (#531), as private.reviews.owner. Null for reports the filter made itself.';

-- Today's posts and reports per student, under a hash that changes every day. private.forget_old_counts empties it.
create table private.daily_counts (
  who text not null check (who ~ '^[0-9a-f]{64}$'),
  day date not null default current_date,
  reviews smallint not null default 0,
  reports smallint not null default 0,
  primary key (who, day)
);
alter table private.daily_counts enable row level security;
revoke all on private.daily_counts from public, anon, authenticated;

create function private.forget_old_counts()
returns integer
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  n integer;
begin
  delete from private.daily_counts c where c.day < current_date;
  get diagnostics n = row_count;
  return n;
end
$$;
revoke all on function private.forget_old_counts() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('forget-old-counts', '7 * * * *', 'select private.forget_old_counts()');
  end if;
end
$$;

-- The first of the student's slots that no review, report or note holds, or null when all are taken.
create function private.free_owner(owners text[])
returns text
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select o from unnest(owners) with ordinality as u(o, i)
  where o ~ '^[0-9a-f]{64}$'
    and not exists (select 1 from private.reviews r where r.owner = o)
    and not exists (select 1 from private.review_reports p where p.owner = o)
    and not exists (select 1 from private.review_deletions d where d.owner = o)
  order by i
  limit 1
$$;
revoke all on function private.free_owner(text[]) from public, anon, authenticated;

-- The API's arrays of slots, as text[], keeping only well-formed hashes.
create function private.hashes(a jsonb)
returns text[]
language sql
immutable
set search_path = pg_catalog
as $$
  select coalesce(array(select x from jsonb_array_elements_text(
    case when jsonb_typeof(a) = 'array' then a else '[]'::jsonb end) as e(x) where x ~ '^[0-9a-f]{64}$'), '{}')
$$;
revoke all on function private.hashes(jsonb) from public, anon, authenticated;

-- post_review as before (20261215000000_review_step3.sql). With `today` (the API from #531 on), it also takes
-- `owners` and `legacy`: one lock per student and day, the student's old reviews and hidden notes of the same course
-- and term count as already posted, the daily cap is counted in private.daily_counts, and the review gets a free slot
-- ('full' when the student's 300 are all taken).
create or replace function public.post_review(review jsonb)
returns text
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  facts jsonb := nullif(review -> 'syllabus', 'null'::jsonb);
  today text := nullif(review ->> 'today', '');
  legacy text := nullif(review ->> 'legacy', '');
  slot text;
  res text;
  me private.reviews;
begin
  if today is null then
    perform pg_advisory_xact_lock(hashtextextended('post_review:' || coalesce(review ->> 'reviewer', ''), 0));
  else
    if today !~ '^[0-9a-f]{64}$' or (legacy is not null and legacy !~ '^[0-9a-f]{64}$') then
      return 'invalid';
    end if;
    -- one lock per student (their first slot), as in report_review_by and adopt_mine, so their slots are handed out
    -- one at a time
    perform pg_advisory_xact_lock(hashtextextended('owner:' || coalesce((private.hashes(review -> 'owners'))[1], today), 0));
  end if;
  if (facts is not null and not private.syllabus_ok(facts)) or not private.course_run_ok(review) then
    return 'invalid';
  end if;
  if today is not null then
    if legacy is not null and (
         exists (select 1 from private.reviews r
                 where r.reviewer = legacy and r.subject = review ->> 'subject' and r.number = review ->> 'number'
                   and r.term = review ->> 'term')
         or exists (select 1 from private.review_deletions d
                    where d.reviewer = legacy and d.was_hidden and d.subject = review ->> 'subject'
                      and d.number = review ->> 'number' and d.term = review ->> 'term')) then
      return 'duplicate';
    end if;
    if coalesce((select c.reviews from private.daily_counts c where c.who = today and c.day = current_date), 0) >= 10 then
      return 'too_many';
    end if;
    slot := private.free_owner(private.hashes(review -> 'owners'));
    if slot is null then
      return 'full';
    end if;
  end if;
  res := private.post_review(review);
  if res <> 'posted' then
    return res;
  end if;
  if today is not null then
    insert into private.daily_counts as c (who, reviews) values (today, 1)
      on conflict (who, day) do update set reviews = c.reviews + 1;
  end if;
  -- the final's typed Other and the midterms (#535), and the slot (#531), on the row just posted
  update private.reviews r
  set final_other = nullif(review ->> 'final_other', ''),
      midterms = (review ->> 'midterms')::smallint,
      midterm_where = nullif(review ->> 'midterm_where', ''),
      owner = slot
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

-- report_review (20261209000001_security_review.sql) for the API from #531 on: `reporter` is the hash of the student
-- and this review, `today` counts the 10 a day, and the report gets one of `owners`. A student's report from before
-- #531 (under `legacy`) or from before today counts once, as before.
create function public.report_review_by(review_id uuid, reason text, reporter text, today text, owners text[], legacy text default null)
returns text
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  rid bigint;
  n int;
  slot text;
begin
  if coalesce(report_review_by.reporter, '') !~ '^[0-9a-f]{64}$' or coalesce(today, '') !~ '^[0-9a-f]{64}$' then
    return 'not_found';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('owner:' || coalesce(owners[1], today), 0));
  select r.id into rid from private.reviews r where r.public_id = report_review_by.review_id and r.status = 'approved';
  if rid is null then
    return 'not_found';
  end if;
  if exists (select 1 from private.review_reports p
             where p.review_id = rid
               and (p.reporter = report_review_by.reporter or (legacy is not null and p.reporter = legacy))) then
    return 'reported';
  end if;
  if coalesce((select c.reports from private.daily_counts c where c.who = today and c.day = current_date), 0) >= 10 then
    return 'too_many';
  end if;
  slot := private.free_owner(owners);
  if slot is null then
    return 'too_many';
  end if;
  insert into private.review_reports (review_id, reason, reporter, owner)
  values (rid, left(report_review_by.reason, 500), report_review_by.reporter, slot);
  insert into private.daily_counts as c (who, reports) values (today, 1)
    on conflict (who, day) do update set reports = c.reports + 1;
  select count(distinct p.reporter) into n from private.review_reports p
    where p.review_id = rid and p.checked_at is null and p.reporter is not null
      and p.reason in ('Personal attack', 'Names a student or TA');
  if n >= 3 then
    update private.reviews
      set status = 'hidden', status_reason = 'Hidden after 3 reports of harm', moderated_at = now()
      where id = rid;
    return 'hidden';
  end if;
  return 'reported';
end
$$;

revoke all on function public.report_review_by(uuid, text, text, text, text[], text) from public, anon, authenticated;
grant execute on function public.report_review_by(uuid, text, text, text, text[], text) to service_role;

-- Your data and My reviews (#378, #531): every row in one of the student's slots, or under their hash from before
-- #531, as stored, and the tables' column names. `legacy` lists the rows from before #531 for the API to rehash
-- (public.adopt_mine): what it needs to make each one's new hash, nothing else.
create function public.mine(owners text[], legacy text default null)
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog
as $$
  with o as (select coalesce(array(select x from unnest(owners) x where x ~ '^[0-9a-f]{64}$'), '{}') as owners,
                    case when legacy ~ '^[0-9a-f]{64}$' then legacy end as legacy),
  r as (select r.* from private.reviews r, o where r.owner = any(o.owners) or (r.owner is null and r.reviewer = o.legacy)),
  p as (select p.* from private.review_reports p, o where p.owner = any(o.owners) or (p.owner is null and p.reporter = o.legacy)),
  d as (select d.* from private.review_deletions d, o where d.owner = any(o.owners) or (d.owner is null and d.reviewer = o.legacy))
  select jsonb_build_object(
    'reviews', coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at) from r), '[]'::jsonb),
    'reports', coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at) from p), '[]'::jsonb),
    'deletions', coalesce((select jsonb_agg(to_jsonb(d) order by d.deleted_at) from d), '[]'::jsonb),
    'legacy', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('kind', 'review', 'id', r.public_id, 'subject', r.subject, 'number', r.number, 'term', r.term) as x
        from r where r.owner is null
        union all
        select jsonb_build_object('kind', 'report', 'id', p.id, 'review', (select v.public_id from private.reviews v where v.id = p.review_id))
        from p where p.owner is null
        union all
        select jsonb_build_object('kind', 'deletion', 'id', d.id, 'subject', d.subject, 'number', d.number, 'term', d.term)
        from d where d.owner is null) l), '[]'::jsonb),
    'columns', jsonb_build_object(
      'reviews', (select jsonb_agg(c.column_name::text order by c.ordinal_position) from information_schema.columns c
                  where c.table_schema = 'private' and c.table_name = 'reviews'),
      'review_reports', (select jsonb_agg(c.column_name::text order by c.ordinal_position) from information_schema.columns c
                         where c.table_schema = 'private' and c.table_name = 'review_reports'),
      'review_deletions', (select jsonb_agg(c.column_name::text order by c.ordinal_position) from information_schema.columns c
                           where c.table_schema = 'private' and c.table_name = 'review_deletions')
    )
  )
$$;

revoke all on function public.mine(text[], text) from public, anon, authenticated;
grant execute on function public.mine(text[], text) to service_role;

-- Rehashes the student's rows from before #531 (#531): `items` is [{kind, id, hash}] for rows public.mine listed under
-- `legacy`. Each still under `legacy` gets its new hash and a free slot; a row is left as it was when no slot is free,
-- so it can always still be found. Answers how many changed.
create function public.adopt_mine(today text, owners text[], legacy text, items jsonb)
returns integer
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  x jsonb;
  slot text;
  n integer := 0;
  k integer;
begin
  if coalesce(today, '') !~ '^[0-9a-f]{64}$' or coalesce(legacy, '') !~ '^[0-9a-f]{64}$' or jsonb_typeof(items) <> 'array' then
    return 0;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('owner:' || coalesce(owners[1], today), 0));
  for x in select * from jsonb_array_elements(items) loop
    if coalesce(x ->> 'hash', '') !~ '^[0-9a-f]{64}$' then
      continue;
    end if;
    slot := private.free_owner(owners);
    exit when slot is null;
    if x ->> 'kind' = 'review' then
      update private.reviews r set reviewer = x ->> 'hash', owner = slot
      where r.public_id::text = x ->> 'id' and r.reviewer = legacy and r.owner is null;
    elsif x ->> 'kind' = 'report' then
      update private.review_reports p set reporter = x ->> 'hash', owner = slot
      where p.id::text = x ->> 'id' and p.reporter = legacy and p.owner is null;
    elsif x ->> 'kind' = 'deletion' then
      update private.review_deletions d set reviewer = x ->> 'hash', owner = slot
      where d.id::text = x ->> 'id' and d.reviewer = legacy and d.owner is null;
    end if;
    get diagnostics k = row_count;
    n := n + k;
  end loop;
  return n;
end
$$;

revoke all on function public.adopt_mine(text, text[], text, jsonb) from public, anon, authenticated;
grant execute on function public.adopt_mine(text, text[], text, jsonb) to service_role;

-- delete_my_rows (20261201000003_your_data.sql) by slots: one review by its public id, or with `one` null every review
-- and report in the student's slots or under `legacy`. Each deleted review leaves its note, which takes the review's
-- slot. Answers how many reviews and reports went.
create function public.delete_mine(owners text[], legacy text default null, one uuid default null)
returns integer
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  o text[] := coalesce(array(select x from unnest(owners) x where x ~ '^[0-9a-f]{64}$'), '{}');
  lg text := case when legacy ~ '^[0-9a-f]{64}$' then legacy end;
  n integer;
  m integer := 0;
begin
  if one is null then
    delete from private.review_reports p where p.owner = any(o) or (p.owner is null and p.reporter = lg);
    get diagnostics m = row_count;
  end if;
  with gone as (
    delete from private.reviews r
    where (r.owner = any(o) or (r.owner is null and r.reviewer = lg)) and (one is null or r.public_id = one)
    returning r.reviewer, r.subject, r.number, r.term, r.status, r.owner
  )
  insert into private.review_deletions (reviewer, subject, number, term, was_hidden, owner)
  select g.reviewer, g.subject, g.number, g.term, g.status = 'hidden', g.owner from gone g;
  get diagnostics n = row_count;
  return n + m;
end
$$;

revoke all on function public.delete_mine(text[], text, uuid) from public, anon, authenticated;
grant execute on function public.delete_mine(text[], text, uuid) to service_role;

-- decide_review as before (20261201000004_review_checks.sql), with the deleted review's slot moving to its note.
create or replace function public.decide_review(review_id uuid, decision text, reason text, moderator text)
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
  insert into private.review_deletions (reviewer, subject, number, term, was_hidden, owner)
  values (r.reviewer, r.subject, r.number, r.term, true, r.owner);
  delete from private.reviews x where x.id = r.id;
  return 'deleted';
end
$$;

revoke all on function public.decide_review(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.decide_review(uuid, text, text, text) to service_role;
