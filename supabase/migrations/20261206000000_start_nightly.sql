-- GitHub starts scheduled workflows late or not at all (the 3am Central data read started at 11:17am on 2026-12-06,
-- past Course Explorer's 3am to 7am window, D128). The database starts them instead: pg_cron calls GitHub's
-- workflow_dispatch through pg_net, with a fine-grained GitHub token kept in Supabase Vault as `github_actions_token`
-- (docs/BACKEND.md, Starting the nightly runs). pg_cron runs in UTC, so each job is scheduled at both UTC hours its
-- Central hour can be, and runs only in the one that is that hour in Champaign, summer or winter.

-- Whether `moment` falls in this hour of the day in Champaign's time.
create function private.central_hour_is(moment timestamptz, at_hour integer)
returns boolean
language sql
stable
set search_path = pg_catalog
as $$
  select extract(hour from moment at time zone 'America/Chicago')::integer = at_hour;
$$;

-- Start a workflow in an illini-scheduler repository on main, when it's `at_hour` o'clock in Champaign. Answers 'not_due'
-- outside that hour, 'no_token' while Vault has no github_actions_token, else 'started' (the request goes out once the
-- transaction ends; net._http_response keeps GitHub's answer for 6 hours, a 204 when it worked).
create function private.start_workflow(repo text, workflow text, at_hour integer, moment timestamptz default now())
returns text
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  token text;
begin
  if repo !~ '^illini-scheduler/[A-Za-z0-9_.-]+$' or workflow !~ '^[A-Za-z0-9_.-]+\.ya?ml$' then
    return 'invalid';
  end if;
  if not private.central_hour_is(moment, at_hour) then
    return 'not_due';
  end if;
  select s.decrypted_secret into token from vault.decrypted_secrets s where s.name = 'github_actions_token';
  if token is null or token = '' then
    return 'no_token';
  end if;
  perform net.http_post(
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
  return 'started';
end
$$;

revoke all on function private.central_hour_is(timestamptz, integer) from public, anon, authenticated;
revoke all on function private.start_workflow(text, text, integer, timestamptz) from public, anon, authenticated;

-- 3:05am Central: the data read (illini-scheduler/data nightly.yml, about 40 minutes). 5:00am Central: the site's
-- deploy with that data (pages.yml). Where pg_cron and pg_net are available (on Supabase, and in `supabase db start`).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_cron with schema pg_catalog;
    create extension if not exists pg_net with schema extensions;
    perform cron.schedule('start-nightly-data', '5 8,9 * * *',
      $job$select private.start_workflow('illini-scheduler/data', 'nightly.yml', 3)$job$);
    perform cron.schedule('start-site-deploy', '0 10,11 * * *',
      $job$select private.start_workflow('illini-scheduler/illini-scheduler', 'pages.yml', 5)$job$);
  end if;
end
$$;
