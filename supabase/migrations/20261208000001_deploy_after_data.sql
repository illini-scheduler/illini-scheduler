-- The data read takes about 2h20m now that Course Explorer's reads have a 120-minute budget (illini-scheduler/data#20):
-- on 2026-12-08 it published at 5:26am Central, after the 5:00am deploy had shipped the old data. The deploy moves to
-- 6:30am Central, after the read's 200-minute timeout (D147.3). Same job name, so pg_cron replaces the old schedule.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('start-site-deploy', '30 11,12 * * *',
      $job$select private.start_workflow('illini-scheduler/illini-scheduler', 'pages.yml', 6)$job$);
  end if;
end
$$;
