-- The status check (status.yml, every 30 minutes) is what opens the `data-stale` and `data-backup` incidents, but
-- GitHub ran its schedule 9 times in the 3 days to 2026-12-09 instead of 144, so 5 days of old data showed late (D153).
-- The database starts it every 30 minutes as it starts the nightly runs (D128): the hour passed is the hour it is now in
-- Champaign, so private.start_workflow always finds it due. The GitHub schedule stays as the backup.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('start-status-check', '*/30 * * * *',
      $job$select private.start_workflow('illini-scheduler/illini-scheduler', 'status.yml',
        extract(hour from now() at time zone 'America/Chicago')::integer)$job$);
  end if;
end
$$;
