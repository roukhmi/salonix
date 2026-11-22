-- DB-BKG-07: create_booking — error codes in the documented order, pending/confirmed by effective
-- mode (per-service override, else the salon's mode; manual if any is manual), snapshots, client
-- profile upsert, idempotency (replay / IDEMPOTENCY_KEY_REUSED), limits (RATE_LIMITED,
-- TOO_MANY_PENDING), OVERLAPPING_BOOKING (one appointment at a time per customer, any salon),
-- "any staff" fallback and load balancing, in-transaction expiry of stale pending rows,
-- notifications. docs/database/phase-2-contracts.md §4.3, docs/database/booking-engine.md §3.1.
begin;
select plan(55);

insert into auth.users (id, email, raw_user_meta_data, is_anonymous, deleted_at) values
  ('16000000-0000-4000-8000-00000000000b', 'db-bkg-07-l@salonix.test', '{"full_name": "Client L"}', false, null),
  ('16000000-0000-4000-8000-00000000000c', 'db-bkg-07-n@salonix.test', '{"full_name": "Client N"}', false, null),
  ('16000000-0000-4000-8000-00000000000d', 'db-bkg-07-p@salonix.test', '{"full_name": "Client P"}', false, null),
  ('16000000-0000-4000-8000-000000000001', 'db-bkg-07-owner@salonix.test', '{"full_name": "Owner"}', false, null),
  ('16000000-0000-4000-8000-000000000002', 'db-bkg-07-staff@salonix.test', '{"full_name": "Staff A"}', false, null),
  ('16000000-0000-4000-8000-000000000003', 'db-bkg-07-c@salonix.test', '{"full_name": "Client Test"}', false, null),
  ('16000000-0000-4000-8000-000000000004', 'db-bkg-07-d@salonix.test', '{"full_name": "Client D"}', false, null),
  ('16000000-0000-4000-8000-000000000005', 'db-bkg-07-e@salonix.test', '{"full_name": "Client E"}', false, null),
  ('16000000-0000-4000-8000-000000000006', 'db-bkg-07-f@salonix.test', '{"full_name": "Client F"}', false, null),
  ('16000000-0000-4000-8000-000000000007', 'db-bkg-07-g@salonix.test', '{"full_name": "Client G"}', false, null),
  ('16000000-0000-4000-8000-000000000008', null, '{}', true, null),
  ('16000000-0000-4000-8000-000000000009', 'db-bkg-07-z@salonix.test', '{"full_name": "Deleted"}', false, now()),
  ('16000000-0000-4000-8000-00000000000a', 'db-bkg-07-k@salonix.test', '{}', false, null);

update public.profiles set phone = '+212612345678' where id = '16000000-0000-4000-8000-000000000003';

insert into public.salons (id, slug, name, audience, city_id, status, published_at, booking_mode,
  slot_interval_minutes, min_lead_time_minutes, max_advance_days, pending_expiry_minutes) values
  ('16000000-0000-4000-8000-0000000000a1', 'db-bkg-07', 'DB-BKG-07', 'unisex',
    (select id from public.cities where slug = 'rabat'), 'published', now(), 'manual', 30, 60, 30, 15),
  ('16000000-0000-4000-8000-0000000000a2', 'db-bkg-07-draft', 'DB-BKG-07 Draft', 'unisex',
    (select id from public.cities where slug = 'rabat'), 'draft', null, 'manual', 30, 60, 30, 15),
  ('16000000-0000-4000-8000-0000000000a3', 'db-bkg-07-other', 'DB-BKG-07 Other', 'unisex',
    (select id from public.cities where slug = 'fes'), 'published', now(), 'automatic', 30, 60, 30, 15);

insert into public.salon_hours (salon_id, weekday, opens_at, closes_at)
select s, d, '09:00', '18:00'
from unnest(array['16000000-0000-4000-8000-0000000000a1', '16000000-0000-4000-8000-0000000000a2',
  '16000000-0000-4000-8000-0000000000a3']::uuid[]) s,
  generate_series(1, 7) d;

insert into public.salon_members (salon_id, user_id, role) values
  ('16000000-0000-4000-8000-0000000000a1', '16000000-0000-4000-8000-000000000001', 'owner'),
  ('16000000-0000-4000-8000-0000000000a1', '16000000-0000-4000-8000-000000000002', 'staff');

insert into public.staff (id, salon_id, user_id, display_name, sort_order) values
  ('16000000-0000-4000-8000-0000000000b1', '16000000-0000-4000-8000-0000000000a1', '16000000-0000-4000-8000-000000000002', 'A', 1),
  ('16000000-0000-4000-8000-0000000000b2', '16000000-0000-4000-8000-0000000000a1', null, 'B', 2),
  ('16000000-0000-4000-8000-0000000000b9', '16000000-0000-4000-8000-0000000000a2', null, 'Draft staff', 1),
  ('16000000-0000-4000-8000-0000000000b3', '16000000-0000-4000-8000-0000000000a3', null, 'Other staff', 1);

-- X 30 min (A, B) · Y 45+15 (A) · V 30+15 (A) · W inactive · R on request (A, B) · M manual
-- override (A, B) · U automatic override (A, B) · T draft salon · O other salon.
insert into public.services (id, salon_id, name, price_type, price_minor, duration_minutes, buffer_minutes,
  booking_mode_override, is_active) values
  ('16000000-0000-4000-8000-0000000000f1', '16000000-0000-4000-8000-0000000000a1', 'X', 'fixed', 8000, 30, 0, null, true),
  ('16000000-0000-4000-8000-0000000000f2', '16000000-0000-4000-8000-0000000000a1', 'Y', 'fixed', 5000, 45, 15, null, true),
  ('16000000-0000-4000-8000-0000000000f3', '16000000-0000-4000-8000-0000000000a1', 'V', 'starting_at', 3000, 30, 15, null, true),
  ('16000000-0000-4000-8000-0000000000f4', '16000000-0000-4000-8000-0000000000a1', 'W', 'fixed', 3000, 30, 0, null, false),
  ('16000000-0000-4000-8000-0000000000f5', '16000000-0000-4000-8000-0000000000a1', 'R', 'on_request', null, 30, 0, null, true),
  ('16000000-0000-4000-8000-0000000000f6', '16000000-0000-4000-8000-0000000000a1', 'M', 'fixed', 1000, 30, 0, 'manual', true),
  ('16000000-0000-4000-8000-0000000000f7', '16000000-0000-4000-8000-0000000000a1', 'U', 'fixed', 2000, 30, 0, 'automatic', true),
  ('16000000-0000-4000-8000-0000000000f9', '16000000-0000-4000-8000-0000000000a2', 'T', 'fixed', 1000, 30, 0, null, true),
  ('16000000-0000-4000-8000-0000000000f8', '16000000-0000-4000-8000-0000000000a3', 'O', 'fixed', 1000, 30, 0, null, true);

insert into public.staff_services (salon_id, staff_id, service_id) values
  ('16000000-0000-4000-8000-0000000000a1', '16000000-0000-4000-8000-0000000000b1', '16000000-0000-4000-8000-0000000000f1'),
  ('16000000-0000-4000-8000-0000000000a1', '16000000-0000-4000-8000-0000000000b2', '16000000-0000-4000-8000-0000000000f1'),
  ('16000000-0000-4000-8000-0000000000a1', '16000000-0000-4000-8000-0000000000b1', '16000000-0000-4000-8000-0000000000f2'),
  ('16000000-0000-4000-8000-0000000000a1', '16000000-0000-4000-8000-0000000000b1', '16000000-0000-4000-8000-0000000000f3'),
  ('16000000-0000-4000-8000-0000000000a1', '16000000-0000-4000-8000-0000000000b1', '16000000-0000-4000-8000-0000000000f4'),
  ('16000000-0000-4000-8000-0000000000a1', '16000000-0000-4000-8000-0000000000b1', '16000000-0000-4000-8000-0000000000f5'),
  ('16000000-0000-4000-8000-0000000000a1', '16000000-0000-4000-8000-0000000000b2', '16000000-0000-4000-8000-0000000000f5'),
  ('16000000-0000-4000-8000-0000000000a1', '16000000-0000-4000-8000-0000000000b1', '16000000-0000-4000-8000-0000000000f6'),
  ('16000000-0000-4000-8000-0000000000a1', '16000000-0000-4000-8000-0000000000b2', '16000000-0000-4000-8000-0000000000f6'),
  ('16000000-0000-4000-8000-0000000000a1', '16000000-0000-4000-8000-0000000000b1', '16000000-0000-4000-8000-0000000000f7'),
  ('16000000-0000-4000-8000-0000000000a1', '16000000-0000-4000-8000-0000000000b2', '16000000-0000-4000-8000-0000000000f7'),
  ('16000000-0000-4000-8000-0000000000a2', '16000000-0000-4000-8000-0000000000b9', '16000000-0000-4000-8000-0000000000f9'),
  ('16000000-0000-4000-8000-0000000000a3', '16000000-0000-4000-8000-0000000000b3', '16000000-0000-4000-8000-0000000000f8');

-- Local wall-clock instant p_days after today (salon time zone).
create function pg_temp.at(p_days integer, p_time time)
returns timestamptz
language sql
as $$ select (((now() at time zone 'Africa/Casablanca')::date + p_days) + p_time) at time zone 'Africa/Casablanca' $$;

create function pg_temp.as_user(p_user text, p_anonymous boolean default false)
returns void
language sql
as $$
  select set_config('request.jwt.claims',
    pg_catalog.json_build_object('sub', '16000000-0000-4000-8000-0000000000' || p_user, 'role', 'authenticated',
      'is_anonymous', p_anonymous)::text, true);
$$;

create temp table ids (label text primary key, id uuid);
grant all on table ids to public;

set local role authenticated;

-- ---------------------------------------------------------------------------------------------
-- Errors, in the documented order
-- ---------------------------------------------------------------------------------------------
select set_config('request.jwt.claims', '', true);
select throws_ok(
  $$ select public.create_booking('16000000-0000-4000-8000-0000000000a1', array['16000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.at(2, '10:00')) $$,
  'PT403', 'NOT_AUTHORIZED', 'DB-BKG-07 no session → NOT_AUTHORIZED');

select pg_temp.as_user('08', true);
select throws_ok(
  $$ select public.create_booking('16000000-0000-4000-8000-0000000000a1', array['16000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.at(2, '10:00')) $$,
  'PT403', 'NOT_AUTHORIZED', 'DB-BKG-07 anonymous sign-in token → NOT_AUTHORIZED');

select pg_temp.as_user('09');
select throws_ok(
  $$ select public.create_booking('16000000-0000-4000-8000-0000000000a1', array['16000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.at(2, '10:00')) $$,
  'PT403', 'NOT_AUTHORIZED', 'DB-BKG-07 token of a deleted user → NOT_AUTHORIZED');

select pg_temp.as_user('03');
select throws_ok(
  $$ select public.create_booking('16000000-0000-4000-8000-0000000000a1', array['16000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.at(2, '10:00'),
       null, null, null, 'salon_dashboard') $$,
  'PT403', 'NOT_AUTHORIZED', 'DB-BKG-07 source salon_dashboard is refused → NOT_AUTHORIZED');

select throws_ok(
  $$ select public.create_booking('16000000-0000-4000-8000-0000000000a2', array['16000000-0000-4000-8000-0000000000f4']::uuid[], pg_temp.at(2, '10:00')) $$,
  'PT422', 'SALON_NOT_BOOKABLE', 'DB-BKG-07 draft salon → SALON_NOT_BOOKABLE (before the service check)');

select throws_ok(
  format($$ select public.create_booking('16000000-0000-4000-8000-0000000000a1', array['16000000-0000-4000-8000-0000000000f4']::uuid[], pg_temp.at(2, '10:10'), null, %L) $$, repeat('n', 501)),
  'PT422', 'SERVICE_NOT_AVAILABLE', 'DB-BKG-07 inactive service → SERVICE_NOT_AVAILABLE (before the note check)');

select throws_ok(
  format($$ select public.create_booking('16000000-0000-4000-8000-0000000000a1', array['16000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.at(2, '10:10'), null, %L) $$, repeat('n', 501)),
  'PT422', 'INVALID_NOTE', 'DB-BKG-07 note over 500 characters → INVALID_NOTE (before the start check)');

select throws_ok(
  $$ select public.create_booking('16000000-0000-4000-8000-0000000000a1', array['16000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.at(2, '10:10')) $$,
  'PT422', 'INVALID_START', 'DB-BKG-07 start off the 30-minute grid → INVALID_START');

select throws_ok(
  $$ select public.create_booking('16000000-0000-4000-8000-0000000000a1', array['16000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.at(2, '10:00:30')) $$,
  'PT422', 'INVALID_START', 'DB-BKG-07 start with seconds → INVALID_START');

select throws_ok(
  $$ select public.create_booking('16000000-0000-4000-8000-0000000000a1', array['16000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.at(-1, '10:00')) $$,
  'PT422', 'LEAD_TIME_VIOLATION', 'DB-BKG-07 start in the past / inside the lead time → LEAD_TIME_VIOLATION');

select throws_ok(
  $$ select public.create_booking('16000000-0000-4000-8000-0000000000a1', array['16000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.at(31, '10:00')) $$,
  'PT422', 'BEYOND_BOOKING_HORIZON', 'DB-BKG-07 local date beyond today + max_advance_days → BEYOND_BOOKING_HORIZON');

select throws_ok(
  $$ select public.create_booking('16000000-0000-4000-8000-0000000000a1', array['16000000-0000-4000-8000-0000000000f2']::uuid[], pg_temp.at(2, '19:00'),
       '16000000-0000-4000-8000-0000000000b2') $$,
  'PT422', 'STAFF_NOT_ELIGIBLE', 'DB-BKG-07 staff not performing the service → STAFF_NOT_ELIGIBLE (before the hours check)');

select throws_ok(
  $$ select public.create_booking('16000000-0000-4000-8000-0000000000a1', array['16000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.at(2, '19:00')) $$,
  'PT422', 'OUTSIDE_WORKING_HOURS', 'DB-BKG-07 after closing time → OUTSIDE_WORKING_HOURS');

select throws_ok(
  $$ select public.create_booking('16000000-0000-4000-8000-0000000000a1', array['16000000-0000-4000-8000-0000000000f3']::uuid[], pg_temp.at(2, '17:30')) $$,
  'PT422', 'OUTSIDE_WORKING_HOURS', 'DB-BKG-07 the buffer must fit inside working hours too (17:30 + 30 + 15 > 18:00)');

-- ---------------------------------------------------------------------------------------------
-- Manual mode: pending request
-- ---------------------------------------------------------------------------------------------
select lives_ok(
  $$ insert into ids select 'c1', (public.create_booking('16000000-0000-4000-8000-0000000000a1',
       array['16000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.at(2, '10:00'), null, '  Merci  ',
       'e1600000-0000-4000-8000-000000000001')).id $$,
  'DB-BKG-07 a customer books a service (any staff)');

reset role;

select results_eq(
  $$ select b.status::text, right(b.staff_id::text, 2), b.source::text, b.booking_mode::text,
       right(b.customer_id::text, 2), right(b.created_by::text, 2), b.customer_note, b.total_price_minor,
       b.total_duration_minutes::integer, b.currency::text, b.end_at - b.start_at, b.blocked_until = b.end_at,
       b.expires_at = now() + interval '15 minutes', b.request_hash ~ '^[0-9a-f]{32}$'
     from public.bookings b join ids on ids.id = b.id where ids.label = 'c1' $$,
  $$ values ('pending'::text, 'b1'::text, 'marketplace_web'::text, 'manual'::text, '03'::text, '03'::text,
             'Merci'::text, 8000, 30, 'MAD'::text, interval '30 minutes', true, true, true) $$,
  'DB-BKG-07 manual salon → pending; least busy / first staff; snapshots; trimmed note; expires_at = now() + pending_expiry_minutes');

select results_eq(
  $$ select bs.position::integer, right(bs.service_id::text, 2), bs.service_name, bs.price_type::text, bs.price_minor,
       bs.duration_minutes::integer, bs.buffer_minutes::integer
     from public.booking_services bs join ids on ids.id = bs.booking_id where ids.label = 'c1' $$,
  $$ values (1, 'f1'::text, 'X'::text, 'fixed'::text, 8000, 30, 0) $$,
  'DB-BKG-07 booking_services snapshots the service');

select results_eq(
  $$ select e.from_status::text, e.to_status::text, e.actor_kind::text, right(e.actor_id::text, 2)
     from public.booking_events e join ids on ids.id = e.booking_id where ids.label = 'c1' $$,
  $$ values (null::text, 'pending'::text, 'customer'::text, '03'::text) $$,
  'DB-BKG-07 creation event (null → pending, customer)');

select results_eq(
  $$ select p.display_name, p.phone, p.email, p.first_visit_at, p.last_visit_at
     from public.client_salon_profiles p
     where p.salon_id = '16000000-0000-4000-8000-0000000000a1' and p.customer_id = '16000000-0000-4000-8000-000000000003' $$,
  $$ values ('Client Test'::text, '+212612345678'::text, 'db-bkg-07-c@salonix.test'::text, null::timestamptz, null::timestamptz) $$,
  'DB-BKG-07 client profile created with the contact snapshot; visit dates untouched');

select set_eq(
  $$ select right(n.user_id::text, 2) as u, n.type::text as type, n.payload ->> 'audience' as audience,
       (d.id is not null) as has_email
     from public.notifications n join ids on ids.id = n.booking_id
     left join public.notification_deliveries d on d.notification_id = n.id and d.channel = 'email'
     where ids.label = 'c1' $$,
  $$ values ('03', 'booking_requested', 'customer', true), ('01', 'booking_requested', 'salon', true),
            ('02', 'booking_requested', 'salon', true) $$,
  'DB-BKG-07 booking_requested: customer + owner + assigned staff, each with an e-mail outbox row');

set local role authenticated;
select pg_temp.as_user('03');

select is(
  (public.create_booking('16000000-0000-4000-8000-0000000000a1',
     array['16000000-0000-4000-8000-0000000000f1', '16000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.at(2, '10:00'),
     null, 'Merci', 'e1600000-0000-4000-8000-000000000001')).id,
  (select id from ids where label = 'c1'),
  'DB-BKG-07 replay with the same key and the same (normalised) request returns the stored booking (before OVERLAPPING_BOOKING)');

select throws_ok(
  $$ select public.create_booking('16000000-0000-4000-8000-0000000000a1', array['16000000-0000-4000-8000-0000000000f1']::uuid[],
       pg_temp.at(2, '10:00'), null, 'Autre note', 'e1600000-0000-4000-8000-000000000001') $$,
  'PT409', 'IDEMPOTENCY_KEY_REUSED', 'DB-BKG-07 same key, different request → IDEMPOTENCY_KEY_REUSED');

reset role;

select results_eq(
  $$ select (select count(*)::integer from public.bookings where created_by = '16000000-0000-4000-8000-000000000003'),
            (select count(*)::integer from public.booking_events e join ids on ids.id = e.booking_id where ids.label = 'c1'),
            (select count(*)::integer from public.notifications n join ids on ids.id = n.booking_id where ids.label = 'c1') $$,
  $$ values (1, 1, 3) $$,
  'DB-BKG-07 a replay writes no booking, event or notification');

-- ---------------------------------------------------------------------------------------------
-- Competition for staff: load balancing and "any staff" fallback (customer D)
-- ---------------------------------------------------------------------------------------------
set local role authenticated;
select pg_temp.as_user('04');

select is(
  right((public.create_booking('16000000-0000-4000-8000-0000000000a1', array['16000000-0000-4000-8000-0000000000f1']::uuid[],
     pg_temp.at(2, '14:00'))).staff_id::text, 2),
  'b2',
  'DB-BKG-07 "any staff" picks the least busy staff member that day (B: 0 bookings, A: 1)');

select throws_ok(
  $$ select public.create_booking('16000000-0000-4000-8000-0000000000a1', array['16000000-0000-4000-8000-0000000000f1']::uuid[],
       pg_temp.at(2, '10:00'), '16000000-0000-4000-8000-0000000000b1') $$,
  'PT409', 'SLOT_UNAVAILABLE', 'DB-BKG-07 the chosen staff member is taken → SLOT_UNAVAILABLE');

select is(
  right((public.create_booking('16000000-0000-4000-8000-0000000000a1', array['16000000-0000-4000-8000-0000000000f1']::uuid[],
     pg_temp.at(2, '10:00'))).staff_id::text, 2),
  'b2',
  'DB-BKG-07 "any staff": the first candidate is taken (23P01 caught), the next one gets the booking');

select throws_ok(
  $$ select public.create_booking('16000000-0000-4000-8000-0000000000a1', array['16000000-0000-4000-8000-0000000000f1']::uuid[],
       pg_temp.at(2, '14:00'), '16000000-0000-4000-8000-0000000000b1') $$,
  'PT409', 'OVERLAPPING_BOOKING',
  'DB-BKG-07 the same customer cannot hold a second appointment at the same time, even with another free staff member');

select pg_temp.as_user('07');
select throws_ok(
  $$ select public.create_booking('16000000-0000-4000-8000-0000000000a1', array['16000000-0000-4000-8000-0000000000f1']::uuid[],
       pg_temp.at(2, '10:00')) $$,
  'PT409', 'SLOT_UNAVAILABLE', 'DB-BKG-07 every candidate is taken → SLOT_UNAVAILABLE');

-- ---------------------------------------------------------------------------------------------
-- Effective mode while the salon is manual: per-service override, else the salon's mode
-- ---------------------------------------------------------------------------------------------
select pg_temp.as_user('0b');
select results_eq(
  $$ select status::text, booking_mode::text, expires_at from public.create_booking('16000000-0000-4000-8000-0000000000a1',
       array['16000000-0000-4000-8000-0000000000f7']::uuid[], pg_temp.at(7, '10:00')) $$,
  $$ values ('confirmed'::text, 'automatic'::text, null::timestamptz) $$,
  'DB-BKG-07 an automatic service override wins over a manual salon → confirmed');

select pg_temp.as_user('0c');
select results_eq(
  $$ select status::text, booking_mode::text from public.create_booking('16000000-0000-4000-8000-0000000000a1',
       array['16000000-0000-4000-8000-0000000000f7', '16000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.at(7, '11:00')) $$,
  $$ values ('pending'::text, 'manual'::text) $$,
  'DB-BKG-07 automatic override + a service following the manual salon → manual (any manual wins)');

-- ---------------------------------------------------------------------------------------------
-- OVERLAPPING_BOOKING: one appointment at a time per customer, at any salon (customer P)
-- ---------------------------------------------------------------------------------------------
select pg_temp.as_user('0d');
select lives_ok(
  $$ insert into ids select 'p1', (public.create_booking('16000000-0000-4000-8000-0000000000a1',
       array['16000000-0000-4000-8000-0000000000f3']::uuid[], pg_temp.at(8, '10:00'))).id $$,
  'DB-BKG-07 customer P books a 30-minute service with a 15-minute buffer (staff A)');

select throws_ok(
  $$ select public.create_booking('16000000-0000-4000-8000-0000000000a1', array['16000000-0000-4000-8000-0000000000f1']::uuid[],
       pg_temp.at(8, '10:00'), '16000000-0000-4000-8000-0000000000b2') $$,
  'PT409', 'OVERLAPPING_BOOKING', 'DB-BKG-07 a second request at the same time with another (free) staff member → OVERLAPPING_BOOKING');

select throws_ok(
  $$ select public.create_booking('16000000-0000-4000-8000-0000000000a3', array['16000000-0000-4000-8000-0000000000f8']::uuid[],
       pg_temp.at(8, '10:00')) $$,
  'PT409', 'OVERLAPPING_BOOKING', 'DB-BKG-07 the overlap rule applies across salons');

select throws_ok(
  $$ select public.create_booking('16000000-0000-4000-8000-0000000000a1', array['16000000-0000-4000-8000-0000000000f2']::uuid[],
       pg_temp.at(8, '10:00'), '16000000-0000-4000-8000-0000000000b2') $$,
  'PT409', 'OVERLAPPING_BOOKING', 'DB-BKG-07 OVERLAPPING_BOOKING is checked before STAFF_NOT_ELIGIBLE');

select is(
  right((public.create_booking('16000000-0000-4000-8000-0000000000a1', array['16000000-0000-4000-8000-0000000000f1']::uuid[],
     pg_temp.at(8, '10:30'))).staff_id::text, 2),
  'b2',
  'DB-BKG-07 back-to-back is allowed: the customer''s time excludes the buffer (A stays blocked until 10:45, B takes 10:30)');

reset role;
-- P's cancelled and stale pending bookings at the other salon do not count.
insert into public.client_salon_profiles (id, salon_id, customer_id, display_name) values
  ('16000000-0000-4000-8000-0000000000dd', '16000000-0000-4000-8000-0000000000a3', '16000000-0000-4000-8000-00000000000d', 'Client P');
insert into public.bookings (salon_id, staff_id, client_profile_id, customer_id, start_at, end_at, blocked_until,
  status, booking_mode, source, total_duration_minutes, expires_at, created_by) values
  ('16000000-0000-4000-8000-0000000000a3', '16000000-0000-4000-8000-0000000000b3', '16000000-0000-4000-8000-0000000000dd',
    '16000000-0000-4000-8000-00000000000d', pg_temp.at(9, '10:00'), pg_temp.at(9, '10:30'), pg_temp.at(9, '10:30'),
    'cancelled', 'automatic', 'marketplace_web', 30, null, '16000000-0000-4000-8000-00000000000d'),
  ('16000000-0000-4000-8000-0000000000a3', '16000000-0000-4000-8000-0000000000b3', '16000000-0000-4000-8000-0000000000dd',
    '16000000-0000-4000-8000-00000000000d', pg_temp.at(9, '11:00'), pg_temp.at(9, '11:30'), pg_temp.at(9, '11:30'),
    'pending', 'manual', 'marketplace_web', 30, now() - interval '1 minute', '16000000-0000-4000-8000-00000000000d');
set local role authenticated;
select pg_temp.as_user('0d');

select lives_ok(
  $$ select public.create_booking('16000000-0000-4000-8000-0000000000a1', array['16000000-0000-4000-8000-0000000000f1']::uuid[],
       pg_temp.at(9, '10:00')),
     public.create_booking('16000000-0000-4000-8000-0000000000a3', array['16000000-0000-4000-8000-0000000000f8']::uuid[],
       pg_temp.at(9, '11:00')) $$,
  'DB-BKG-07 the customer''s own cancelled and stale pending bookings do not count as overlapping');

-- ---------------------------------------------------------------------------------------------
-- Automatic mode, override, on-request price, several services (customers K and G)
-- ---------------------------------------------------------------------------------------------
reset role;
update public.salons set booking_mode = 'automatic' where id = '16000000-0000-4000-8000-0000000000a1';
set local role authenticated;
select pg_temp.as_user('0a');

select lives_ok(
  $$ insert into ids select 'k1', (public.create_booking('16000000-0000-4000-8000-0000000000a1',
       array['16000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.at(2, '11:00'))).id $$,
  'DB-BKG-07 a customer books in an automatic salon');

select is(
  (public.create_booking('16000000-0000-4000-8000-0000000000a1', array['16000000-0000-4000-8000-0000000000f6']::uuid[],
     pg_temp.at(2, '11:30'))).status::text,
  'pending',
  'DB-BKG-07 a service with booking_mode_override = manual makes the request pending in an automatic salon');

select pg_temp.as_user('07');
select lives_ok(
  $$ insert into ids select 'g1', (public.create_booking('16000000-0000-4000-8000-0000000000a1',
       array['16000000-0000-4000-8000-0000000000f5']::uuid[], pg_temp.at(3, '09:00'))).id $$,
  'DB-BKG-07 an on-request service can be booked');

select lives_ok(
  $$ insert into ids select 'g2', (public.create_booking('16000000-0000-4000-8000-0000000000a1',
       array['16000000-0000-4000-8000-0000000000f1', '16000000-0000-4000-8000-0000000000f3']::uuid[], pg_temp.at(3, '15:00'))).id $$,
  'DB-BKG-07 several services can be booked together');

reset role;

select results_eq(
  $$ select b.status::text, b.booking_mode::text, b.expires_at from public.bookings b join ids on ids.id = b.id
     where ids.label = 'k1' $$,
  $$ values ('confirmed'::text, 'automatic'::text, null::timestamptz) $$,
  'DB-BKG-07 automatic salon → confirmed, no expiry');

select set_eq(
  $$ select right(n.user_id::text, 2) as u, n.type::text as type, n.payload ->> 'audience' as audience
     from public.notifications n join ids on ids.id = n.booking_id where ids.label = 'k1' $$,
  $$ values ('0a', 'booking_confirmed', 'customer'), ('01', 'booking_confirmed', 'salon'),
            ('02', 'booking_confirmed', 'salon') $$,
  'DB-BKG-07 automatic confirmation notifies the customer and the salon');

select is(
  (select p.display_name from public.client_salon_profiles p
   where p.salon_id = '16000000-0000-4000-8000-0000000000a1' and p.customer_id = '16000000-0000-4000-8000-00000000000a'),
  'db-bkg-07-k',
  'DB-BKG-07 without a profile name, the display name is the e-mail''s local part');

select is(
  (select b.total_price_minor from public.bookings b join ids on ids.id = b.id where ids.label = 'g1'),
  null::integer,
  'DB-BKG-07 total price is null when a service is priced on request');

select results_eq(
  $$ select b.total_duration_minutes::integer, b.end_at - b.start_at, b.blocked_until - b.end_at, b.total_price_minor,
       right(b.staff_id::text, 2)
     from public.bookings b join ids on ids.id = b.id where ids.label = 'g2' $$,
  $$ values (60, interval '60 minutes', interval '15 minutes', 11000, 'b1'::text) $$,
  'DB-BKG-07 several services: durations add up, buffer = max, prices add up, only staff doing all of them');

select results_eq(
  $$ select bs.position::integer, bs.service_name from public.booking_services bs join ids on ids.id = bs.booking_id
     where ids.label = 'g2' order by bs.position $$,
  $$ values (1, 'X'::text), (2, 'V'::text) $$,
  'DB-BKG-07 booking_services keep the requested order');

-- ---------------------------------------------------------------------------------------------
-- Stale pending at the requested slot: expired in the same transaction (customer G)
-- ---------------------------------------------------------------------------------------------
insert into public.bookings (id, salon_id, staff_id, client_profile_id, customer_id, start_at, end_at, blocked_until,
  status, booking_mode, source, total_duration_minutes, expires_at, created_by)
select '16000000-0000-4000-8000-0000000003a1', '16000000-0000-4000-8000-0000000000a1', '16000000-0000-4000-8000-0000000000b1',
  p.id, '16000000-0000-4000-8000-000000000004', pg_temp.at(4, '16:00'), pg_temp.at(4, '16:30'), pg_temp.at(4, '16:30'),
  'pending', 'manual', 'marketplace_web', 30, now() - interval '1 minute', '16000000-0000-4000-8000-000000000004'
from public.client_salon_profiles p
where p.salon_id = '16000000-0000-4000-8000-0000000000a1' and p.customer_id = '16000000-0000-4000-8000-000000000004';

set local role authenticated;
select pg_temp.as_user('07');
select is(
  right((public.create_booking('16000000-0000-4000-8000-0000000000a1', array['16000000-0000-4000-8000-0000000000f1']::uuid[],
     pg_temp.at(4, '16:00'), '16000000-0000-4000-8000-0000000000b1')).staff_id::text, 2),
  'b1',
  'DB-BKG-07 a stale pending request on the slot does not block the new booking');
reset role;

select results_eq(
  $$ select b.status::text, e.from_status::text, e.to_status::text, e.actor_kind::text
     from public.bookings b join public.booking_events e on e.booking_id = b.id
     where b.id = '16000000-0000-4000-8000-0000000003a1' $$,
  $$ values ('expired'::text, 'pending'::text, 'expired'::text, 'system'::text) $$,
  'DB-BKG-07 the stale request was expired in the same transaction (system event)');

-- ---------------------------------------------------------------------------------------------
-- Limits
-- ---------------------------------------------------------------------------------------------
-- E: 2 active future bookings + 1 cancelled + 1 stale pending (the last two do not count).
insert into public.client_salon_profiles (id, salon_id, customer_id, display_name) values
  ('16000000-0000-4000-8000-0000000000d5', '16000000-0000-4000-8000-0000000000a1', '16000000-0000-4000-8000-000000000005', 'Client E'),
  ('16000000-0000-4000-8000-0000000000d6', '16000000-0000-4000-8000-0000000000a1', '16000000-0000-4000-8000-000000000006', 'Client F');

insert into public.bookings (salon_id, staff_id, client_profile_id, customer_id, start_at, end_at, blocked_until,
  status, booking_mode, source, total_duration_minutes, expires_at, created_by, created_at)
select '16000000-0000-4000-8000-0000000000a1', '16000000-0000-4000-8000-0000000000b2', '16000000-0000-4000-8000-0000000000d5',
  '16000000-0000-4000-8000-000000000005', pg_temp.at(5, v.t), pg_temp.at(5, v.t) + interval '30 minutes',
  pg_temp.at(5, v.t) + interval '30 minutes', v.s::public.booking_status, 'manual', 'marketplace_web', 30,
  case v.s when 'pending' then v.e end, '16000000-0000-4000-8000-000000000005', now() - interval '2 hours'
from (values ('09:00'::time, 'confirmed', null::timestamptz), ('10:00', 'pending', now() + interval '10 minutes'),
             ('11:00', 'cancelled', null), ('12:00', 'pending', now() - interval '1 minute')) as v (t, s, e);

-- F: 10 bookings created during the last hour (cancelled, so they hold no slot).
insert into public.bookings (salon_id, staff_id, client_profile_id, customer_id, start_at, end_at, blocked_until,
  status, booking_mode, source, total_duration_minutes, created_by)
select '16000000-0000-4000-8000-0000000000a1', '16000000-0000-4000-8000-0000000000b2', '16000000-0000-4000-8000-0000000000d6',
  '16000000-0000-4000-8000-000000000006', pg_temp.at(6, '09:00') + make_interval(mins => 30 * g),
  pg_temp.at(6, '09:30') + make_interval(mins => 30 * g), pg_temp.at(6, '09:30') + make_interval(mins => 30 * g),
  'cancelled', 'manual', 'marketplace_web', 30, '16000000-0000-4000-8000-000000000006'
from generate_series(0, 9) g;

set local role authenticated;
select pg_temp.as_user('05');
select lives_ok(
  $$ select public.create_booking('16000000-0000-4000-8000-0000000000a1', array['16000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.at(5, '14:00')) $$,
  'DB-BKG-07 cancelled and stale pending bookings do not count toward the active limit (3rd active booking)');

select throws_ok(
  $$ select public.create_booking('16000000-0000-4000-8000-0000000000a1', array['16000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.at(5, '15:00')) $$,
  'PT429', 'TOO_MANY_PENDING', 'DB-BKG-07 a 4th active future booking at the salon → TOO_MANY_PENDING');

select throws_ok(
  $$ select public.create_booking('16000000-0000-4000-8000-0000000000a2', array['16000000-0000-4000-8000-0000000000f9']::uuid[], pg_temp.at(5, '15:00')) $$,
  'PT422', 'SALON_NOT_BOOKABLE', 'DB-BKG-07 the active limit is per salon');

select pg_temp.as_user('06');
select throws_ok(
  $$ select public.create_booking('16000000-0000-4000-8000-0000000000a2', array['16000000-0000-4000-8000-0000000000f9']::uuid[], pg_temp.at(5, '15:00')) $$,
  'PT429', 'RATE_LIMITED', 'DB-BKG-07 an 11th creation within an hour → RATE_LIMITED (checked before the salon)');

-- ---------------------------------------------------------------------------------------------
-- Contact snapshot refresh (customer C books again after renaming)
-- ---------------------------------------------------------------------------------------------
reset role;
update public.profiles set full_name = 'Client Renamed' where id = '16000000-0000-4000-8000-000000000003';
set local role authenticated;
select pg_temp.as_user('03');
select lives_ok(
  $$ select public.create_booking('16000000-0000-4000-8000-0000000000a1', array['16000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.at(3, '10:00')) $$,
  'DB-BKG-07 the same customer books again');
reset role;

select results_eq(
  $$ select count(*)::integer, min(display_name) from public.client_salon_profiles
     where salon_id = '16000000-0000-4000-8000-0000000000a1' and customer_id = '16000000-0000-4000-8000-000000000003' $$,
  $$ values (1, 'Client Renamed'::text) $$,
  'DB-BKG-07 one client profile per customer and salon; the contact snapshot is refreshed');

set local role anon;
select throws_ok(
  $$ select public.create_booking('16000000-0000-4000-8000-0000000000a1', array['16000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.at(2, '15:00')) $$,
  '42501', null, 'DB-BKG-07 anon cannot execute create_booking');
reset role;

select * from finish();
rollback;
