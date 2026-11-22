-- Phase 2 scheduled jobs (pg_cron): pending expiry every minute, reminders every 5 minutes.
-- Contract: docs/database/phase-2-contracts.md §4.6, docs/database/booking-engine.md §4.
-- Correctness never depends on these jobs: create_booking expires overlapping stale pendings in
-- its own transaction and availability ignores pendings whose expires_at has passed.
--
-- pg_cron is preloaded by the Supabase Postgres image (local and hosted) and is created in
-- pg_catalog (its objects live in the cron schema). Jobs run as the scheduling role (postgres,
-- the owner of the job functions). Scheduling is idempotent: unschedule if present, then schedule.

create extension if not exists pg_cron;

do $$
declare
  v_job record;
begin
  for v_job in
    select j.jobid
    from cron.job j
    where j.jobname in ('salonix-expire-pending', 'salonix-booking-reminders')
  loop
    perform cron.unschedule(v_job.jobid);
  end loop;

  perform cron.schedule('salonix-expire-pending', '* * * * *',
    'select private.expire_due_bookings();');
  perform cron.schedule('salonix-booking-reminders', '*/5 * * * *',
    'select private.enqueue_due_reminders();');
end;
$$;
