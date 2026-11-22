-- DB-NTF-02: private.enqueue_due_reminders queues one booking_reminder per confirmed booking,
-- customer and kind: '24h' (only when the booking was created more than 24 h before its start)
-- and '2h'; reruns queue nothing (unique index). docs/database/phase-2-contracts.md §4.6.
begin;
select plan(9);

insert into auth.users (id, email) values
  ('20000000-0000-4000-8000-000000000001', 'db-ntf-02-owner@salonix.test'),
  ('20000000-0000-4000-8000-000000000002', 'db-ntf-02-c@salonix.test'),
  ('20000000-0000-4000-8000-000000000003', 'db-ntf-02-d@salonix.test');

insert into public.salons (id, slug, name, audience, city_id, status, published_at) values
  ('20000000-0000-4000-8000-0000000000a1', 'db-ntf-02', 'DB-NTF-02', 'unisex',
    (select id from public.cities where slug = 'rabat'), 'published', now());
insert into public.salon_members (salon_id, user_id, role) values
  ('20000000-0000-4000-8000-0000000000a1', '20000000-0000-4000-8000-000000000001', 'owner');
insert into public.staff (id, salon_id, display_name) values
  ('20000000-0000-4000-8000-0000000000b1', '20000000-0000-4000-8000-0000000000a1', 'A'),
  ('20000000-0000-4000-8000-0000000000b2', '20000000-0000-4000-8000-0000000000a1', 'B');
insert into public.client_salon_profiles (id, salon_id, customer_id, display_name) values
  ('20000000-0000-4000-8000-0000000000d2', '20000000-0000-4000-8000-0000000000a1', '20000000-0000-4000-8000-000000000002', 'C'),
  ('20000000-0000-4000-8000-0000000000d3', '20000000-0000-4000-8000-0000000000a1', '20000000-0000-4000-8000-000000000003', 'D'),
  ('20000000-0000-4000-8000-0000000000d9', '20000000-0000-4000-8000-0000000000a1', null, 'Walk-in');

create function pg_temp.bk(p_id text, p_staff text, p_profile text, p_customer text, p_start interval,
  p_status public.booking_status, p_created interval)
returns void
language sql
as $$
  insert into public.bookings (id, salon_id, staff_id, client_profile_id, customer_id, start_at, end_at, blocked_until,
    status, booking_mode, source, total_duration_minutes, expires_at, created_at)
  values (('20000000-0000-4000-8000-0000000001' || p_id)::uuid, '20000000-0000-4000-8000-0000000000a1',
    ('20000000-0000-4000-8000-0000000000' || p_staff)::uuid, ('20000000-0000-4000-8000-0000000000' || p_profile)::uuid,
    case when p_customer is null then null else ('20000000-0000-4000-8000-0000000000' || p_customer)::uuid end,
    now() + p_start, now() + p_start + interval '30 minutes', now() + p_start + interval '30 minutes',
    p_status, 'automatic', 'marketplace_web', 30,
    case when p_status = 'pending' then now() + interval '10 minutes' end, now() - p_created);
$$;

-- r1 24h · r2 24h + 2h · r3 created < 24 h before start (none yet) · r4 > 24 h ahead · r5 pending
-- · r6 walk-in · r7 2h (recent booking) · r8 already started · r9 cancelled.
select pg_temp.bk('01', 'b1', 'd2', '02', interval '23 hours', 'confirmed', interval '2 days');
select pg_temp.bk('02', 'b1', 'd2', '02', interval '90 minutes', 'confirmed', interval '3 days');
select pg_temp.bk('03', 'b1', 'd2', '02', interval '23 hours 30 minutes', 'confirmed', interval '10 minutes');
select pg_temp.bk('04', 'b1', 'd2', '02', interval '30 hours', 'confirmed', interval '3 days');
select pg_temp.bk('05', 'b2', 'd2', '02', interval '60 minutes', 'pending', interval '1 minute');
select pg_temp.bk('06', 'b2', 'd9', null, interval '90 minutes', 'confirmed', interval '3 days');
select pg_temp.bk('07', 'b1', 'd3', '03', interval '60 minutes', 'confirmed', interval '10 minutes');
select pg_temp.bk('08', 'b1', 'd2', '02', interval '-10 minutes', 'confirmed', interval '3 days');
select pg_temp.bk('09', 'b2', 'd3', '03', interval '60 minutes', 'cancelled', interval '3 days');

select is(private.enqueue_due_reminders(), 4, 'DB-NTF-02 the first run queues the 4 due reminders');

select set_eq(
  $$ select right(booking_id::text, 2) as b, payload ->> 'reminder' as kind, right(user_id::text, 2) as u
     from public.notifications where type = 'booking_reminder' $$,
  $$ values ('01', '24h', '02'), ('02', '24h', '02'), ('02', '2h', '02'), ('07', '2h', '03') $$,
  'DB-NTF-02 24h only for bookings created more than 24 h ahead; 2h for any confirmed booking within 2 h');

select ok(
  (select bool_and(payload ->> 'audience' = 'customer' and payload ->> 'status' = 'confirmed')
   from public.notifications where type = 'booking_reminder'),
  'DB-NTF-02 reminders go to the customer (payload audience customer, status confirmed)');

select is(
  (select count(*)::integer from public.notification_deliveries d
   join public.notifications n on n.id = d.notification_id where n.type = 'booking_reminder' and d.channel = 'email'),
  4,
  'DB-NTF-02 each reminder gets an e-mail outbox row');

select is(private.enqueue_due_reminders(), 0, 'DB-NTF-02 a rerun queues nothing');

select is(private.notify_booking('20000000-0000-4000-8000-000000000101', 'booking_reminder', '24h'), 0,
  'DB-NTF-02 the unique index blocks a duplicate reminder even through notify_booking');

select is(
  (select count(*)::integer from public.notifications where type = 'booking_reminder'), 4,
  'DB-NTF-02 still exactly 4 reminders');

select throws_ok(
  $$ insert into public.notifications (user_id, type, booking_id, payload)
     values ('20000000-0000-4000-8000-000000000002', 'booking_reminder', '20000000-0000-4000-8000-000000000102',
       '{"reminder": "2h"}') $$,
  '23505', null, 'DB-NTF-02 notifications_booking_reminder_key rejects a second 2h reminder');

select ok(
  not has_function_privilege('authenticated', 'private.enqueue_due_reminders()', 'EXECUTE')
  and not has_function_privilege('anon', 'private.enqueue_due_reminders()', 'EXECUTE'),
  'DB-NTF-02 API roles cannot run the reminder job');

select * from finish();
rollback;
