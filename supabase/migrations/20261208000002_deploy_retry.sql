-- A second start of the deploy at 8:00am Central (D147.5), after the 6:30am one: if that failed on a flaky browser test
-- (2026-12-08's header test) or the data read published late, the day's data still reaches the site that morning. A
-- deploy that finds nothing new deploys the same site again, which is harmless.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('start-site-deploy-retry', '0 13,14 * * *',
      $job$select private.start_workflow('illini-scheduler/illini-scheduler', 'pages.yml', 8)$job$);
  end if;
end
$$;
