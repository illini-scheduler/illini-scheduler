-- Your data (#377, #378, DECISIONS D105): a signed-in student sees their own rows exactly as stored, and deletes
-- them. Rows are found by `reviewer` (and a report's `reporter`), the keyed hash of the student's address that the API
-- computes from the sign-in; the address itself is never stored. Only the service role (the API) may run these.

-- A deleted review leaves a note with no content: who (the hash), the course, the term, whether it was hidden, and
-- when. post_review counts these, so deleting can't reset the 10-a-day limit, and a review that reports hid can't be
-- deleted and posted again for the same course and term. Notes of reviews that weren't hidden go after a day; notes of
-- hidden ones stay until a maintainer clears them. A student sees their notes with the rest of their rows.
create table private.review_deletions (
  id bigint generated always as identity primary key,
  reviewer text not null check (reviewer ~ '^[0-9a-f]{64}$'),
  subject text not null,
  number text not null,
  term text not null,
  was_hidden boolean not null,
  deleted_at timestamptz not null default now()
);
create index on private.review_deletions (reviewer);
alter table private.review_deletions enable row level security;
revoke all on private.review_deletions from public, anon, authenticated;

-- Every column of the student's reviews and reports, and the column names of both tables, so the page can show that
-- there is no column for a name or an address.
create function public.my_rows(who text)
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select jsonb_build_object(
    'reviews', coalesce(
      (select jsonb_agg(to_jsonb(r) order by r.created_at) from private.reviews r where r.reviewer = who), '[]'::jsonb),
    'reports', coalesce(
      (select jsonb_agg(to_jsonb(p) order by p.created_at) from private.review_reports p where p.reporter = who), '[]'::jsonb),
    'deletions', coalesce(
      (select jsonb_agg(to_jsonb(d) order by d.deleted_at) from private.review_deletions d where d.reviewer = who), '[]'::jsonb),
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

-- Deletes one of the student's reviews by its public id, or, with `one` null, every review and report of theirs,
-- leaving a note per deleted review (private.review_deletions, above). Reports other students made of a deleted review
-- go with it (on delete cascade). Answers how many reviews and reports went.
create function public.delete_my_rows(who text, one uuid default null)
returns integer
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  n integer;
  m integer := 0;
begin
  if who is null or who !~ '^[0-9a-f]{64}$' then
    return 0;
  end if;
  if one is null then
    delete from private.review_reports p where p.reporter = who;
    get diagnostics m = row_count;
  end if;
  with gone as (
    delete from private.reviews r where r.reviewer = who and (one is null or r.public_id = one)
    returning r.reviewer, r.subject, r.number, r.term, r.status
  )
  insert into private.review_deletions (reviewer, subject, number, term, was_hidden)
  select g.reviewer, g.subject, g.number, g.term, g.status = 'hidden' from gone g;
  get diagnostics n = row_count;
  return n + m;
end
$$;

-- post_review as before (20261201000001_review_signin.sql), counting deleted reviews: the daily limit counts reviews
-- deleted in the last day too, and a review that reports hid can't come back for the same course and term.
create or replace function public.post_review(review jsonb)
returns text
language plpgsql
security definer
set search_path = pg_catalog
as $$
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
revoke all on function public.my_rows(text) from public, anon, authenticated;
grant execute on function public.my_rows(text) to service_role;
revoke all on function public.delete_my_rows(text, uuid) from public, anon, authenticated;
grant execute on function public.delete_my_rows(text, uuid) to service_role;

-- A sign-in is kept until the student signs out (POST /v1/me/signout deletes it) or for two hours at most. Review
-- sign-ins are the project's only users (D100.2), so every user older than that goes. Accounts (#151) must change this.
create function private.forget_old_sign_ins()
returns integer
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  n integer;
begin
  delete from auth.users u where coalesce(u.last_sign_in_at, u.created_at) < now() - interval '2 hours';
  get diagnostics n = row_count;
  -- and the notes of deleted reviews that weren't hidden, once the daily limit no longer needs them
  delete from private.review_deletions d where not d.was_hidden and d.deleted_at < now() - interval '1 day';
  return n;
end
$$;

revoke all on function private.forget_old_sign_ins() from public, anon, authenticated;

-- Every hour, where pg_cron is available (it is on Supabase, and in `supabase db start`).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('forget-old-sign-ins', '17 * * * *', 'select private.forget_old_sign_ins()');
  end if;
end
$$;
