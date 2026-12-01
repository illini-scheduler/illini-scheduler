-- Your data (#377, #378, DECISIONS D105): a signed-in student sees their own rows exactly as stored, and deletes
-- them. Rows are found by `reviewer` (and a report's `reporter`), the keyed hash of the student's address that the API
-- computes from the sign-in; the address itself is never stored. Only the service role (the API) may run these.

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
    'columns', jsonb_build_object(
      'reviews', (select jsonb_agg(c.column_name::text order by c.ordinal_position) from information_schema.columns c
                  where c.table_schema = 'private' and c.table_name = 'reviews'),
      'review_reports', (select jsonb_agg(c.column_name::text order by c.ordinal_position) from information_schema.columns c
                         where c.table_schema = 'private' and c.table_name = 'review_reports')
    )
  )
$$;

-- Deletes one of the student's reviews by its public id, or, with `one` null, every review and report of theirs.
-- Reports other students made of a deleted review go with it (on delete cascade). Answers how many rows went.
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
    delete from private.reviews r where r.reviewer = who;
  else
    delete from private.reviews r where r.reviewer = who and r.public_id = one;
  end if;
  get diagnostics n = row_count;
  return n + m;
end
$$;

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
