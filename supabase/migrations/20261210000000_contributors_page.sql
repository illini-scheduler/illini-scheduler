-- The contributors' page moderates and watches the backend (#457, DECISIONS D152). Decisions on reported reviews come
-- from the page through POST /v1/team/reviews/{id}/decision, which calls public.decide_review as before; the page
-- shows the last decisions, and the signals that help spot mass reporting. A Health card shows what fails without
-- noise: the nightly starter's GitHub answers and sign-ins the hourly cleanup missed. Only the service role (the API)
-- and the project's owner may run these, and nothing returns a comment's author, a hash, an address or a token.

-- The queue as before (20261201000004_review_checks.sql), plus when the last waiting report came, so the page can say
-- whether the reports came within an hour of each other (#468).
drop function public.reported_reviews();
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
  first_reported timestamptz,
  last_reported timestamptz
)
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select r.public_id, r.subject, r.number, r.term, r.professor, r.comment, r.tags, r.status, r.status_reason,
         array_agg(p.reason order by p.created_at), count(*)::integer, min(p.created_at), max(p.created_at)
  from private.reviews r
  join private.review_reports p on p.review_id = r.id and p.checked_at is null
  group by r.id
  order by min(p.created_at), r.public_id;
$$;

-- The last `n` decisions (at most 50), newest first: the course, the term, what was decided, why, by whom and on how
-- many reports. Never a comment, a review id or a hash.
create function public.recent_decisions(n integer default 50)
returns table (
  subject text,
  number text,
  term text,
  decision text,
  reason text,
  moderator text,
  reports integer,
  decided_at timestamptz
)
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select d.subject, d.number, d.term, d.decision, d.reason, d.moderator, d.reports, d.decided_at
  from private.review_decisions d
  order by d.decided_at desc, d.id desc
  limit greatest(0, least(coalesce(n, 50), 50));
$$;

-- Each time the database starts a workflow, or would but has no token: when, which, and GitHub's answer once it's
-- known. net._http_response keeps that answer only 6 hours, so private.note_start_answers() copies it here. No token
-- and no request body is kept.
create table private.nightly_starts (
  id bigint generated always as identity primary key,
  started_at timestamptz not null default now(),
  repo text not null,
  workflow text not null,
  outcome text not null check (outcome in ('started', 'no_token')),
  request_id bigint,
  status integer
);
create index on private.nightly_starts (started_at);
alter table private.nightly_starts enable row level security;
revoke all on private.nightly_starts from public, anon, authenticated;
grant select on private.nightly_starts to service_role;

-- start_workflow as before (20261206000000_start_nightly.sql), and each start or missing token is noted.
create or replace function private.start_workflow(repo text, workflow text, at_hour integer, moment timestamptz default now())
returns text
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  token text;
  rid bigint;
begin
  if repo !~ '^illini-scheduler/[A-Za-z0-9_.-]+$' or workflow !~ '^[A-Za-z0-9_.-]+\.ya?ml$' then
    return 'invalid';
  end if;
  if not private.central_hour_is(moment, at_hour) then
    return 'not_due';
  end if;
  select s.decrypted_secret into token from vault.decrypted_secrets s where s.name = 'github_actions_token';
  if token is null or token = '' then
    insert into private.nightly_starts (started_at, repo, workflow, outcome) values (moment, repo, workflow, 'no_token');
    return 'no_token';
  end if;
  rid := net.http_post(
    url := format('https://api.github.com/repos/%s/actions/workflows/%s/dispatches', repo, workflow),
    body := '{"ref": "main"}'::jsonb,
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || token,
      'Accept', 'application/vnd.github+json',
      'X-GitHub-Api-Version', '2022-11-28',
      'User-Agent', 'illini-scheduler-database',
      'Content-Type', 'application/json'
    ),
    timeout_milliseconds := 10000
  );
  insert into private.nightly_starts (started_at, repo, workflow, outcome, request_id) values (moment, repo, workflow, 'started', rid);
  return 'started';
end
$$;

revoke all on function private.start_workflow(text, text, integer, timestamptz) from public, anon, authenticated;

-- Copy GitHub's answers from pg_net before it forgets them (a timeout or a failed request has no status: 0), and drop
-- notes older than 30 days. plpgsql, so it can be made where pg_net isn't installed.
create function private.note_start_answers()
returns integer
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  n integer;
begin
  update private.nightly_starts s
    set status = coalesce(r.status_code, 0)
    from net._http_response r
    where s.status is null and s.request_id = r.id;
  get diagnostics n = row_count;
  delete from private.nightly_starts s where s.started_at < now() - interval '30 days';
  return n;
end
$$;

revoke all on function private.note_start_answers() from public, anon, authenticated;

-- The last `n` starts (at most 50), newest first, with GitHub's answer: 204 when it worked, 0 when the request failed,
-- null while it isn't known. Never the token or the request.
create function public.nightly_starts(n integer default 20)
returns table (
  started_at timestamptz,
  repo text,
  workflow text,
  outcome text,
  status integer
)
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select s.started_at, s.repo, s.workflow, s.outcome, s.status
  from private.nightly_starts s
  order by s.started_at desc, s.id desc
  limit greatest(0, least(coalesce(n, 20), 50));
$$;

-- Sign-ins the hourly cleanup (private.forget_old_sign_ins, D105) should have deleted: 0 when it works.
create function public.old_sign_in_count()
returns integer
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select count(*)::integer from auth.users u where coalesce(u.last_sign_in_at, u.created_at) < now() - interval '2 hours';
$$;

revoke all on function public.reported_reviews() from public, anon, authenticated;
grant execute on function public.reported_reviews() to service_role;
revoke all on function public.recent_decisions(integer) from public, anon, authenticated;
grant execute on function public.recent_decisions(integer) to service_role;
revoke all on function public.nightly_starts(integer) from public, anon, authenticated;
grant execute on function public.nightly_starts(integer) to service_role;
revoke all on function public.old_sign_in_count() from public, anon, authenticated;
grant execute on function public.old_sign_in_count() to service_role;

-- Every 15 minutes, where pg_cron and pg_net are available.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    perform cron.schedule('note-start-answers', '*/15 * * * *', 'select private.note_start_answers()');
  end if;
end
$$;
