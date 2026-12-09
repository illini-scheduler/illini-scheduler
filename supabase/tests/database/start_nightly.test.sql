-- pgTAP tests for starting the nightly runs from the database (supabase/migrations/20261206000000_start_nightly.sql,
-- D128). No test sends a request: every call here stops before pg_net.
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

select ok(not has_function_privilege('anon', 'private.start_workflow(text, text, integer, timestamptz)', 'execute'), 'the public key cannot start a workflow');
select ok(not has_function_privilege('authenticated', 'private.start_workflow(text, text, integer, timestamptz)', 'execute'), 'a signed-in user cannot start a workflow');

-- 3am in Champaign is 09:00 UTC in winter (CST) and 08:00 UTC in summer (CDT)
select ok(private.central_hour_is('2026-12-07 09:05+00', 3), 'winter: 09:05 UTC is 3am Central');
select ok(not private.central_hour_is('2026-12-07 08:05+00', 3), 'winter: 08:05 UTC is 2am Central');
select ok(private.central_hour_is('2027-06-07 08:05+00', 3), 'summer: 08:05 UTC is 3am Central');
select ok(not private.central_hour_is('2027-06-07 09:05+00', 3), 'summer: 09:05 UTC is 4am Central');

select is(private.start_workflow('illini-scheduler/data', 'nightly.yml', 3, '2026-12-07 08:05+00'), 'not_due', 'the run in the other UTC hour does nothing');
select is(private.start_workflow('someone-else/repo', 'nightly.yml', 3, '2026-12-07 09:05+00'), 'invalid', 'only illini-scheduler repositories');
select is(private.start_workflow('illini-scheduler/data', '../x', 3, '2026-12-07 09:05+00'), 'invalid', 'only a workflow file name');
select is(private.start_workflow('illini-scheduler/data', 'nightly.yml', 3, '2026-12-07 09:05+00'), 'no_token', 'without the token (a fresh database has none) it says so and sends nothing');

select is((select count(*)::integer from cron.job where jobname in ('start-nightly-data', 'start-site-deploy')), 2, 'both jobs are scheduled');
-- the deploy waits for the data read (about 2h20m, D147.3): 6:30am Central, 12:30 UTC in winter and 11:30 in summer
select is((select schedule from cron.job where jobname = 'start-site-deploy'), '30 11,12 * * *', 'the deploy starts at half past');
select ok((select command from cron.job where jobname = 'start-site-deploy') like '%''pages.yml'', 6)%', 'at 6am Central');
-- and again at 8:00am Central, 14:00 UTC in winter and 13:00 in summer (D147.5)
select is((select schedule from cron.job where jobname = 'start-site-deploy-retry'), '0 13,14 * * *', 'the deploy starts again on the hour');
select ok((select command from cron.job where jobname = 'start-site-deploy-retry') like '%''pages.yml'', 8)%', 'at 8am Central');
-- the status check every 30 minutes, at whatever hour it is in Champaign (D153)
select is((select schedule from cron.job where jobname = 'start-status-check'), '*/30 * * * *', 'the status check starts every 30 minutes');
select ok((select command from cron.job where jobname = 'start-status-check') like '%''status.yml'',%America/Chicago%', 'at the hour it is in Champaign');

select * from finish();
rollback;
