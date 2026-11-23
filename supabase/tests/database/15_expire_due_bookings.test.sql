-- DB-BKG-06: private.expire_due_bookings expires exactly the due pending bookings, writes one
-- system event and the booking_expired notifications per expired row, respects p_limit, releases
-- the slot, and is idempotent: a second run changes 0 rows. The pg_cron jobs are scheduled.
-- docs/database/booking-engine.md §4, docs/database/phase-2-contracts.md §4.6.
-- (Concurrent runs are covered by the concurrency suite: skip locked.)
begin;
select plan(15);

insert into auth.users (id, email, raw_user_meta_data) values
  ('15000000-0000-4000-8000-000000000001', 'db-bkg-06-owner@salonix.test', '{"full_name": "Owner"}'),
  ('15000000-0000-4000-8000-000000000002', 'db-bkg-06-customer@salonix.test', '{"full_name": "Customer"}');

insert into public.salons (id, slug, name, audience, city_id, status, published_at) values
  ('15000000-0000-4000-8000-0000000000a1', 'db-bkg-06', 'DB-BKG-06', 'unisex',
    (select id from public.cities where slug = 'rabat'), 'published', now());
insert into public.salon_members (salon_id, user_id, role) values
  ('15000000-0000-4000-8000-0000000000a1', '15000000-0000-4000-8000-000000000001', 'owner');
insert into public.staff (id, salon_id, display_name) values
  ('15000000-0000-4000-8000-0000000000b1', '15000000-0000-4000-8000-0000000000a1', 'A');
insert into public.client_salon_profiles (id, salon_id, customer_id, display_name) values
  ('15000000-0000-4000-8000-0000000000d1', '15000000-0000-4000-8000-0000000000a1',
    '15000000-0000-4000-8000-000000000002', 'Customer');

create function pg_temp.bk(p_id text, p_start_offset interval, p_status public.booking_status, p_expires timestamptz)
returns void
language sql
as $$
  insert into public.bookings (id, salon_id, staff_id, client_profile_id, customer_id, start_at, end_at,
    blocked_until, status, booking_mode, source, total_duration_minutes, expires_at, created_by)
  values (('15000000-0000-4000-8000-0000000001' || p_id)::uuid, '15000000-0000-4000-8000-0000000000a1',
    '15000000-0000-4000-8000-0000000000b1', '15000000-0000-4000-8000-0000000000d1',
    '15000000-0000-4000-8000-000000000002',
    date_trunc('hour', now()) + p_start_offset, date_trunc('hour', now()) + p_start_offset + interval '30 minutes',
    date_trunc('hour', now()) + p_start_offset + interval '30 minutes', p_status, 'manual', 'marketplace_web',
    30, p_expires, '15000000-0000-4000-8000-000000000002');
$$;

-- p1, p2 due; p3 not yet due; c1 confirmed.
select pg_temp.bk('01', interval '1 day', 'pending', now() - interval '5 minutes');
select pg_temp.bk('02', interval '1 day 1 hour', 'pending', now());
select pg_temp.bk('03', interval '1 day 2 hours', 'pending', now() + interval '10 minutes');
select pg_temp.bk('04', interval '1 day 3 hours', 'confirmed', null);

select is(private.expire_due_bookings(), 2, 'DB-BKG-06 the first run expires the 2 due pending bookings');

select results_eq(
  $$ select right(id::text, 2), status::text from public.bookings
     where salon_id = '15000000-0000-4000-8000-0000000000a1' order by id $$,
  $$ values ('01'::text, 'expired'::text), ('02', 'expired'), ('03', 'pending'), ('04', 'confirmed') $$,
  'DB-BKG-06 exactly the due rows (expires_at <= now()) are expired'
);

select results_eq(
  $$ select right(booking_id::text, 2), from_status::text, to_status::text, actor_kind::text, actor_id
     from public.booking_events order by booking_id $$,
  $$ values ('01'::text, 'pending'::text, 'expired'::text, 'system'::text, null::uuid),
            ('02', 'pending', 'expired', 'system', null) $$,
  'DB-BKG-06 one system event per expired booking'
);

select set_eq(
  $$ select right(booking_id::text, 2) as b, right(user_id::text, 2) as u, payload ->> 'audience' as audience,
       payload ->> 'status' as status
     from public.notifications where type = 'booking_expired' $$,
  $$ values ('01', '02', 'customer', 'expired'), ('01', '01', 'salon', 'expired'),
            ('02', '02', 'customer', 'expired'), ('02', '01', 'salon', 'expired') $$,
  'DB-BKG-06 booking_expired notifies the customer and the salon'
);

select is_empty(
  $$ select 1 from public.notification_deliveries $$,
  'DB-BKG-06 expiry notifications are in-app only (no e-mail outbox rows)'
);

select results_eq(
  $$ select status_changed_at = now() from public.bookings where id = '15000000-0000-4000-8000-000000000101' $$,
  $$ values (true) $$,
  'DB-BKG-06 status_changed_at is set'
);

select is(private.expire_due_bookings(), 0, 'DB-BKG-06 the second run changes 0 rows (idempotent)');

select is(
  (select count(*)::integer from public.booking_events), 2,
  'DB-BKG-06 the second run writes no event'
);

select is(
  (select count(*)::integer from public.notifications), 4,
  'DB-BKG-06 the second run writes no notification'
);

-- The slot of an expired request is free again (the exclusion constraint ignores it).
select lives_ok(
  $$ select pg_temp.bk('05', interval '1 day', 'confirmed', null) $$,
  'DB-BKG-06 an expired request releases its slot'
);

-- p_limit: three more due rows, oldest expires_at first.
select pg_temp.bk('06', interval '2 days', 'pending', now() - interval '3 minutes');
select pg_temp.bk('07', interval '2 days 1 hour', 'pending', now() - interval '2 minutes');
select pg_temp.bk('08', interval '2 days 2 hours', 'pending', now() - interval '1 minute');

select is(private.expire_due_bookings(2), 2, 'DB-BKG-06 p_limit caps the rows expired per run');

select results_eq(
  $$ select right(id::text, 2), status::text from public.bookings
     where id in ('15000000-0000-4000-8000-000000000106', '15000000-0000-4000-8000-000000000107',
                  '15000000-0000-4000-8000-000000000108') order by id $$,
  $$ values ('06'::text, 'expired'::text), ('07', 'expired'), ('08', 'pending') $$,
  'DB-BKG-06 the oldest due rows are expired first'
);

select is(private.expire_due_bookings(), 1, 'DB-BKG-06 the next run picks up the remainder');

select results_eq(
  $$ select jobname::text, schedule::text, command::text from cron.job
     where jobname in ('salonix-expire-pending', 'salonix-booking-reminders') order by jobname $$,
  $$ values ('salonix-booking-reminders'::text, '*/5 * * * *'::text, 'select private.enqueue_due_reminders();'::text),
            ('salonix-expire-pending', '* * * * *', 'select private.expire_due_bookings();') $$,
  'DB-BKG-06 the pg_cron jobs are scheduled once each (expiry every minute, reminders every 5 minutes)'
);

select ok(
  not has_function_privilege('authenticated', 'private.expire_due_bookings(integer)', 'EXECUTE')
  and not has_function_privilege('anon', 'private.expire_due_bookings(integer)', 'EXECUTE'),
  'DB-BKG-06 API roles cannot run the expiry job'
);

select * from finish();
rollback;
