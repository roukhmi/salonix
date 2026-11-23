-- DB-BKG-08: create_salon_booking (walk-in / phone booking) — owner/manager only, draft salons
-- allowed, always confirmed with source salon_dashboard and no customer, lead time and horizon not
-- applied but grid, hours, exceptions and overlap are, client profile reused by phone, idempotency,
-- INVALID_CLIENT. docs/database/phase-2-contracts.md §4.4.
begin;
select plan(30);

insert into auth.users (id, email, raw_user_meta_data) values
  ('17000000-0000-4000-8000-000000000001', 'db-bkg-08-owner@salonix.test', '{"full_name": "Owner"}'),
  ('17000000-0000-4000-8000-000000000002', 'db-bkg-08-manager@salonix.test', '{"full_name": "Manager"}'),
  ('17000000-0000-4000-8000-000000000003', 'db-bkg-08-staff@salonix.test', '{"full_name": "Staff"}'),
  ('17000000-0000-4000-8000-000000000004', 'db-bkg-08-customer@salonix.test', '{"full_name": "Customer"}');

-- a1 draft (bookable by its owner/manager), a2 suspended, a3 deleted. Open around the clock.
insert into public.salons (id, slug, name, audience, city_id, status, deleted_at, booking_mode, slot_interval_minutes) values
  ('17000000-0000-4000-8000-0000000000a1', 'db-bkg-08', 'DB-BKG-08', 'unisex',
    (select id from public.cities where slug = 'rabat'), 'draft', null, 'manual', 30),
  ('17000000-0000-4000-8000-0000000000a2', 'db-bkg-08-susp', 'DB-BKG-08 Suspended', 'unisex',
    (select id from public.cities where slug = 'rabat'), 'suspended', null, 'manual', 30),
  ('17000000-0000-4000-8000-0000000000a3', 'db-bkg-08-del', 'DB-BKG-08 Deleted', 'unisex',
    (select id from public.cities where slug = 'rabat'), 'draft', now(), 'manual', 30);

insert into public.salon_hours (salon_id, weekday, opens_at, closes_at)
select s, d, '00:00', '24:00'
from unnest(array['17000000-0000-4000-8000-0000000000a1', '17000000-0000-4000-8000-0000000000a2',
  '17000000-0000-4000-8000-0000000000a3']::uuid[]) s, generate_series(1, 7) d;

insert into public.salon_members (salon_id, user_id, role) values
  ('17000000-0000-4000-8000-0000000000a1', '17000000-0000-4000-8000-000000000001', 'owner'),
  ('17000000-0000-4000-8000-0000000000a1', '17000000-0000-4000-8000-000000000002', 'manager'),
  ('17000000-0000-4000-8000-0000000000a1', '17000000-0000-4000-8000-000000000003', 'staff'),
  ('17000000-0000-4000-8000-0000000000a2', '17000000-0000-4000-8000-000000000001', 'owner'),
  ('17000000-0000-4000-8000-0000000000a3', '17000000-0000-4000-8000-000000000001', 'owner');

insert into public.staff (id, salon_id, display_name, sort_order) values
  ('17000000-0000-4000-8000-0000000000b1', '17000000-0000-4000-8000-0000000000a1', 'A', 1),
  ('17000000-0000-4000-8000-0000000000b2', '17000000-0000-4000-8000-0000000000a1', 'B', 2),
  ('17000000-0000-4000-8000-0000000000b8', '17000000-0000-4000-8000-0000000000a2', 'S', 1),
  ('17000000-0000-4000-8000-0000000000b9', '17000000-0000-4000-8000-0000000000a3', 'D', 1);

insert into public.services (id, salon_id, name, price_minor, duration_minutes, buffer_minutes, is_active) values
  ('17000000-0000-4000-8000-0000000000f1', '17000000-0000-4000-8000-0000000000a1', 'X', 8000, 30, 0, true),
  ('17000000-0000-4000-8000-0000000000f2', '17000000-0000-4000-8000-0000000000a1', 'Y', 5000, 45, 15, true),
  ('17000000-0000-4000-8000-0000000000f3', '17000000-0000-4000-8000-0000000000a1', 'W', 5000, 30, 0, false),
  ('17000000-0000-4000-8000-0000000000f8', '17000000-0000-4000-8000-0000000000a2', 'S', 5000, 30, 0, true),
  ('17000000-0000-4000-8000-0000000000f9', '17000000-0000-4000-8000-0000000000a3', 'D', 5000, 30, 0, true);

insert into public.staff_services (salon_id, staff_id, service_id) values
  ('17000000-0000-4000-8000-0000000000a1', '17000000-0000-4000-8000-0000000000b1', '17000000-0000-4000-8000-0000000000f1'),
  ('17000000-0000-4000-8000-0000000000a1', '17000000-0000-4000-8000-0000000000b2', '17000000-0000-4000-8000-0000000000f1'),
  ('17000000-0000-4000-8000-0000000000a1', '17000000-0000-4000-8000-0000000000b1', '17000000-0000-4000-8000-0000000000f2'),
  ('17000000-0000-4000-8000-0000000000a1', '17000000-0000-4000-8000-0000000000b1', '17000000-0000-4000-8000-0000000000f3'),
  ('17000000-0000-4000-8000-0000000000a2', '17000000-0000-4000-8000-0000000000b8', '17000000-0000-4000-8000-0000000000f8'),
  ('17000000-0000-4000-8000-0000000000a3', '17000000-0000-4000-8000-0000000000b9', '17000000-0000-4000-8000-0000000000f9');

create function pg_temp.at(p_days integer, p_time time)
returns timestamptz
language sql
as $$ select (((now() at time zone 'Africa/Casablanca')::date + p_days) + p_time) at time zone 'Africa/Casablanca' $$;

-- A grid-aligned instant one hour before the current hour (lead time is not applied).
create function pg_temp.past_slot()
returns timestamptz
language sql
as $$ select date_trunc('hour', now() at time zone 'Africa/Casablanca') at time zone 'Africa/Casablanca' - interval '1 hour' $$;

create function pg_temp.as_user(p_user text)
returns void
language sql
as $$
  select set_config('request.jwt.claims',
    pg_catalog.json_build_object('sub', '17000000-0000-4000-8000-0000000000' || p_user, 'role', 'authenticated')::text, true);
$$;

-- Salon-wide closure on day +2, 12:00–14:00.
insert into public.availability_exceptions (salon_id, staff_id, kind, starts_at, ends_at)
values ('17000000-0000-4000-8000-0000000000a1', null, 'closure', pg_temp.at(2, '12:00'), pg_temp.at(2, '14:00'));

create temp table ids (label text primary key, id uuid);
grant all on table ids to public;

set local role authenticated;

select set_config('request.jwt.claims', '', true);
select throws_ok(
  $$ select public.create_salon_booking('17000000-0000-4000-8000-0000000000a1', array['17000000-0000-4000-8000-0000000000f1']::uuid[],
       pg_temp.at(2, '10:00'), '17000000-0000-4000-8000-0000000000b1', 'Walk-in') $$,
  'PT403', 'NOT_AUTHORIZED', 'DB-BKG-08 no session → NOT_AUTHORIZED');

select pg_temp.as_user('03');
select throws_ok(
  $$ select public.create_salon_booking('17000000-0000-4000-8000-0000000000a1', array['17000000-0000-4000-8000-0000000000f1']::uuid[],
       pg_temp.at(2, '10:00'), '17000000-0000-4000-8000-0000000000b1', 'Walk-in') $$,
  'PT403', 'NOT_AUTHORIZED', 'DB-BKG-08 a staff member (not owner/manager) → NOT_AUTHORIZED');

select pg_temp.as_user('04');
select throws_ok(
  $$ select public.create_salon_booking('17000000-0000-4000-8000-0000000000a1', array['17000000-0000-4000-8000-0000000000f1']::uuid[],
       pg_temp.at(2, '10:00'), '17000000-0000-4000-8000-0000000000b1', 'Walk-in') $$,
  'PT403', 'NOT_AUTHORIZED', 'DB-BKG-08 a customer (not a member) → NOT_AUTHORIZED');

select pg_temp.as_user('01');
select throws_ok(
  $$ select public.create_salon_booking('17000000-0000-4000-8000-0000000000a2', array['17000000-0000-4000-8000-0000000000f8']::uuid[],
       pg_temp.at(2, '10:00'), '17000000-0000-4000-8000-0000000000b8', 'Walk-in') $$,
  'PT422', 'SALON_NOT_BOOKABLE', 'DB-BKG-08 suspended salon → SALON_NOT_BOOKABLE');

select throws_ok(
  $$ select public.create_salon_booking('17000000-0000-4000-8000-0000000000a3', array['17000000-0000-4000-8000-0000000000f9']::uuid[],
       pg_temp.at(2, '10:00'), '17000000-0000-4000-8000-0000000000b9', 'Walk-in') $$,
  'PT422', 'SALON_NOT_BOOKABLE', 'DB-BKG-08 deleted salon → SALON_NOT_BOOKABLE');

select throws_ok(
  $$ select public.create_salon_booking('17000000-0000-4000-8000-0000000000a1', array['17000000-0000-4000-8000-0000000000f3']::uuid[],
       pg_temp.at(2, '10:00'), '17000000-0000-4000-8000-0000000000b1', 'Walk-in') $$,
  'PT422', 'SERVICE_NOT_AVAILABLE', 'DB-BKG-08 inactive service → SERVICE_NOT_AVAILABLE');

select throws_ok(
  format($$ select public.create_salon_booking('17000000-0000-4000-8000-0000000000a1', array['17000000-0000-4000-8000-0000000000f1']::uuid[],
       pg_temp.at(2, '10:00'), '17000000-0000-4000-8000-0000000000b1', '', null, %L) $$, repeat('n', 501)),
  'PT422', 'INVALID_NOTE', 'DB-BKG-08 note over 500 characters → INVALID_NOTE (before the client check)');

select throws_ok(
  $$ select public.create_salon_booking('17000000-0000-4000-8000-0000000000a1', array['17000000-0000-4000-8000-0000000000f1']::uuid[],
       pg_temp.at(2, '10:10'), '17000000-0000-4000-8000-0000000000b1', '   ') $$,
  'PT422', 'INVALID_CLIENT', 'DB-BKG-08 blank client name → INVALID_CLIENT (before the start check)');

select throws_ok(
  format($$ select public.create_salon_booking('17000000-0000-4000-8000-0000000000a1', array['17000000-0000-4000-8000-0000000000f1']::uuid[],
       pg_temp.at(2, '10:00'), '17000000-0000-4000-8000-0000000000b1', %L) $$, repeat('a', 121)),
  'PT422', 'INVALID_CLIENT', 'DB-BKG-08 client name over 120 characters → INVALID_CLIENT');

select throws_ok(
  $$ select public.create_salon_booking('17000000-0000-4000-8000-0000000000a1', array['17000000-0000-4000-8000-0000000000f1']::uuid[],
       pg_temp.at(2, '10:00'), '17000000-0000-4000-8000-0000000000b1', 'Walk-in', '0612345678') $$,
  'PT422', 'INVALID_CLIENT', 'DB-BKG-08 phone not in E.164 → INVALID_CLIENT');

select throws_ok(
  $$ select public.create_salon_booking('17000000-0000-4000-8000-0000000000a1', array['17000000-0000-4000-8000-0000000000f1']::uuid[],
       pg_temp.at(2, '10:10'), '17000000-0000-4000-8000-0000000000b1', 'Walk-in') $$,
  'PT422', 'INVALID_START', 'DB-BKG-08 the slot grid applies → INVALID_START');

select throws_ok(
  $$ select public.create_salon_booking('17000000-0000-4000-8000-0000000000a1', array['17000000-0000-4000-8000-0000000000f1']::uuid[],
       pg_temp.at(2, '10:00'), null, 'Walk-in') $$,
  'PT422', 'STAFF_NOT_ELIGIBLE', 'DB-BKG-08 the staff member is required → STAFF_NOT_ELIGIBLE');

select throws_ok(
  $$ select public.create_salon_booking('17000000-0000-4000-8000-0000000000a1', array['17000000-0000-4000-8000-0000000000f2']::uuid[],
       pg_temp.at(2, '10:00'), '17000000-0000-4000-8000-0000000000b2', 'Walk-in') $$,
  'PT422', 'STAFF_NOT_ELIGIBLE', 'DB-BKG-08 staff not performing the service → STAFF_NOT_ELIGIBLE');

select throws_ok(
  $$ select public.create_salon_booking('17000000-0000-4000-8000-0000000000a1', array['17000000-0000-4000-8000-0000000000f1']::uuid[],
       pg_temp.at(2, '12:30'), '17000000-0000-4000-8000-0000000000b1', 'Walk-in') $$,
  'PT422', 'OUTSIDE_WORKING_HOURS', 'DB-BKG-08 availability exceptions apply → OUTSIDE_WORKING_HOURS');

-- ---------------------------------------------------------------------------------------------
-- Happy paths
-- ---------------------------------------------------------------------------------------------
select lives_ok(
  $$ insert into ids select 'w1', (public.create_salon_booking('17000000-0000-4000-8000-0000000000a1',
       array['17000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.past_slot(), '17000000-0000-4000-8000-0000000000b1',
       '  Walk-in Client ', '+212600000001', 'Coupe rapide', 'e1700000-0000-4000-8000-000000000001')).id $$,
  'DB-BKG-08 the owner enters a walk-in that started an hour ago in a draft salon (no lead time)');

select lives_ok(
  $$ insert into ids select 'w2', (public.create_salon_booking('17000000-0000-4000-8000-0000000000a1',
       array['17000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.at(400, '10:00'), '17000000-0000-4000-8000-0000000000b1',
       'Far Future')).id $$,
  'DB-BKG-08 no booking horizon for salon bookings');

select is(
  (public.create_salon_booking('17000000-0000-4000-8000-0000000000a1', array['17000000-0000-4000-8000-0000000000f1']::uuid[],
     pg_temp.past_slot(), '17000000-0000-4000-8000-0000000000b1', '  Walk-in Client ', '+212600000001', 'Coupe rapide',
     'e1700000-0000-4000-8000-000000000001')).id,
  (select id from ids where label = 'w1'),
  'DB-BKG-08 replay with the same key and request returns the stored booking');

select throws_ok(
  $$ select public.create_salon_booking('17000000-0000-4000-8000-0000000000a1', array['17000000-0000-4000-8000-0000000000f1']::uuid[],
       pg_temp.past_slot(), '17000000-0000-4000-8000-0000000000b1', 'Someone Else', '+212600000001', 'Coupe rapide',
       'e1700000-0000-4000-8000-000000000001') $$,
  'PT409', 'IDEMPOTENCY_KEY_REUSED', 'DB-BKG-08 same key, different request → IDEMPOTENCY_KEY_REUSED');

select throws_ok(
  $$ select public.create_salon_booking('17000000-0000-4000-8000-0000000000a1', array['17000000-0000-4000-8000-0000000000f1']::uuid[],
       pg_temp.past_slot(), '17000000-0000-4000-8000-0000000000b1', 'Second Client') $$,
  'PT409', 'SLOT_UNAVAILABLE', 'DB-BKG-08 overlap with an active booking → SLOT_UNAVAILABLE');

select pg_temp.as_user('02');
select lives_ok(
  $$ insert into ids select 'w3', (public.create_salon_booking('17000000-0000-4000-8000-0000000000a1',
       array['17000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.at(2, '10:00'), '17000000-0000-4000-8000-0000000000b2',
       'Other Name', '+212600000001')).id $$,
  'DB-BKG-08 a manager can enter a phone booking');

select lives_ok(
  $$ insert into ids select 'w4', (public.create_salon_booking('17000000-0000-4000-8000-0000000000a1',
       array['17000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.at(2, '11:00'), '17000000-0000-4000-8000-0000000000b2',
       'No Phone')).id $$,
  'DB-BKG-08 a booking without a phone');

select lives_ok(
  $$ insert into ids select 'w5', (public.create_salon_booking('17000000-0000-4000-8000-0000000000a1',
       array['17000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.at(2, '11:30'), '17000000-0000-4000-8000-0000000000b2',
       'No Phone')).id $$,
  'DB-BKG-08 another booking without a phone');

reset role;

select results_eq(
  $$ select b.status::text, b.source::text, b.customer_id, b.expires_at, right(b.created_by::text, 2), b.booking_mode::text,
       b.customer_note, b.total_price_minor, right(b.staff_id::text, 2)
     from public.bookings b join ids on ids.id = b.id where ids.label = 'w1' $$,
  $$ values ('confirmed'::text, 'salon_dashboard'::text, null::uuid, null::timestamptz, '01'::text, 'manual'::text,
             'Coupe rapide'::text, 8000, 'b1'::text) $$,
  'DB-BKG-08 always confirmed, salon_dashboard, no customer, no expiry; created_by = the member');

select is(
  (select status::text from public.salons where id = '17000000-0000-4000-8000-0000000000a1'),
  'draft',
  'DB-BKG-08 the salon is still a draft (draft salons accept salon bookings)');

select results_eq(
  $$ select e.from_status::text, e.to_status::text, e.actor_kind::text, right(e.actor_id::text, 2)
     from public.booking_events e join ids on ids.id = e.booking_id where ids.label = 'w1' $$,
  $$ values (null::text, 'confirmed'::text, 'salon'::text, '01'::text) $$,
  'DB-BKG-08 creation event (null → confirmed, salon)');

select is_empty(
  $$ select 1 from public.notifications n join ids on ids.id = n.booking_id $$,
  'DB-BKG-08 salon-entered bookings write no notification');

select results_eq(
  $$ select p.display_name, p.phone, p.customer_id, p.email from public.client_salon_profiles p
     join public.bookings b on b.client_profile_id = p.id join ids on ids.id = b.id where ids.label = 'w1' $$,
  $$ values ('Walk-in Client'::text, '+212600000001'::text, null::uuid, null::text) $$,
  'DB-BKG-08 a client profile is created from the (trimmed) name and phone');

select is(
  (select count(distinct b.client_profile_id)::integer from public.bookings b join ids on ids.id = b.id
   where ids.label in ('w1', 'w3')),
  1,
  'DB-BKG-08 a booking with the same phone reuses the salon''s client profile');

select is(
  (select count(distinct b.client_profile_id)::integer from public.bookings b join ids on ids.id = b.id
   where ids.label in ('w4', 'w5')),
  2,
  'DB-BKG-08 bookings without a phone each get a new client profile');

set local role anon;
select throws_ok(
  $$ select public.create_salon_booking('17000000-0000-4000-8000-0000000000a1', array['17000000-0000-4000-8000-0000000000f1']::uuid[],
       pg_temp.at(2, '15:00'), '17000000-0000-4000-8000-0000000000b1', 'Walk-in') $$,
  '42501', null, 'DB-BKG-08 anon cannot execute create_salon_booking');
reset role;

select * from finish();
rollback;
