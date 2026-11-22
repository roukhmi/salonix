-- DB-BKG-04: availability = salon hours ∩ staff hours (split shifts), ∪ extra hours, − closures,
-- time off and breaks, − busy bookings (buffer included), on the salon's slot grid, with the lead
-- time; get_available_slots validation, customer limits and ordering.
-- docs/database/booking-engine.md §2, docs/database/phase-2-contracts.md §4.2.
-- Fixed-date scenarios use private.available_slots (the helper shared with create_booking) on
-- Monday 2027-01-18 in Africa/Casablanca (UTC+0, so local times equal UTC times).
begin;
select plan(49);

-- ---------------------------------------------------------------------------------------------
-- Fixed-date salon: Monday 09:00–12:00 and 14:00–18:00, Tuesday 09:00–18:00, 30-minute grid.
-- A inherits the salon hours, B works Monday 10:00–16:00, C works Tuesdays only.
-- ---------------------------------------------------------------------------------------------
insert into public.salons (id, slug, name, audience, city_id, slot_interval_minutes) values
  ('13000000-0000-4000-8000-0000000000a1', 'db-bkg-04-fixed', 'DB-BKG-04 Fixed', 'unisex',
    (select id from public.cities where slug = 'rabat'), 30);

insert into public.salon_hours (salon_id, weekday, opens_at, closes_at) values
  ('13000000-0000-4000-8000-0000000000a1', 1, '09:00', '12:00'),
  ('13000000-0000-4000-8000-0000000000a1', 1, '14:00', '18:00'),
  ('13000000-0000-4000-8000-0000000000a1', 2, '09:00', '18:00');

insert into public.staff (id, salon_id, display_name, sort_order) values
  ('13000000-0000-4000-8000-0000000000b1', '13000000-0000-4000-8000-0000000000a1', 'A', 1),
  ('13000000-0000-4000-8000-0000000000b2', '13000000-0000-4000-8000-0000000000a1', 'B', 2),
  ('13000000-0000-4000-8000-0000000000b3', '13000000-0000-4000-8000-0000000000a1', 'C', 3);

insert into public.staff_hours (salon_id, staff_id, weekday, starts_at, ends_at) values
  ('13000000-0000-4000-8000-0000000000a1', '13000000-0000-4000-8000-0000000000b2', 1, '10:00', '16:00'),
  ('13000000-0000-4000-8000-0000000000a1', '13000000-0000-4000-8000-0000000000b3', 2, '09:00', '17:00');

insert into public.client_salon_profiles (id, salon_id, display_name) values
  ('13000000-0000-4000-8000-0000000000d1', '13000000-0000-4000-8000-0000000000a1', 'Client');

-- Slot starts (HH24:MI, local = UTC) of one staff member on 2027-01-18.
create function pg_temp.slots(p_staff text, p_duration integer, p_buffer integer,
  p_not_before timestamptz default '-infinity')
returns text
language sql
as $$
  select coalesce(string_agg(to_char(a.slot_start at time zone 'UTC', 'HH24:MI'), ' ' order by a.slot_start), '')
  from private.available_slots(
    '13000000-0000-4000-8000-0000000000a1',
    array[('13000000-0000-4000-8000-0000000000' || p_staff)::uuid],
    '2027-01-18', p_duration, p_buffer, p_not_before) a;
$$;

create function pg_temp.exception(p_staff text, p_kind public.availability_exception_kind, p_from time, p_to time)
returns void
language sql
as $$
  insert into public.availability_exceptions (salon_id, staff_id, kind, starts_at, ends_at)
  values ('13000000-0000-4000-8000-0000000000a1',
    case when p_staff is null then null else ('13000000-0000-4000-8000-0000000000' || p_staff)::uuid end,
    p_kind, ('2027-01-18'::date + p_from) at time zone 'UTC', ('2027-01-18'::date + p_to) at time zone 'UTC');
$$;

create function pg_temp.book(p_staff text, p_from time, p_to time, p_buffer integer,
  p_status public.booking_status, p_expires timestamptz default null)
returns void
language sql
as $$
  insert into public.bookings (salon_id, staff_id, client_profile_id, start_at, end_at, blocked_until,
    status, booking_mode, source, total_duration_minutes, expires_at)
  values ('13000000-0000-4000-8000-0000000000a1', ('13000000-0000-4000-8000-0000000000' || p_staff)::uuid,
    '13000000-0000-4000-8000-0000000000d1',
    ('2027-01-18'::date + p_from) at time zone 'UTC', ('2027-01-18'::date + p_to) at time zone 'UTC',
    ('2027-01-18'::date + p_to) at time zone 'UTC' + make_interval(mins => p_buffer),
    p_status, 'manual', 'salon_dashboard', 30, p_expires);
$$;

select is(pg_temp.slots('b1', 30, 0),
  '09:00 09:30 10:00 10:30 11:00 11:30 14:00 14:30 15:00 15:30 16:00 16:30 17:00 17:30',
  'DB-BKG-04 split shift: a staff member without hours inherits the salon hours (lunch break excluded)');

select is(pg_temp.slots('b2', 30, 0),
  '10:00 10:30 11:00 11:30 14:00 14:30 15:00 15:30',
  'DB-BKG-04 staff hours are intersected with the salon hours');

select is(pg_temp.slots('b3', 30, 0), '',
  'DB-BKG-04 a staff member with hours on other weekdays only is off (no inheritance)');

select is(pg_temp.slots('b1', 45, 15),
  '09:00 09:30 10:00 10:30 11:00 14:00 14:30 15:00 15:30 16:00 16:30 17:00',
  'DB-BKG-04 duration + buffer (45 + 15 min) must fit inside the working window; starts stay on the grid');

select is(
  (select a.slot_end - a.slot_start from private.available_slots('13000000-0000-4000-8000-0000000000a1',
     array['13000000-0000-4000-8000-0000000000b1']::uuid[], '2027-01-18', 45, 15) a limit 1),
  interval '45 minutes',
  'DB-BKG-04 slot end = start + duration (the buffer is not part of the returned end)');

select is(pg_temp.slots('b1', 30, 0, '2027-01-18 15:10+00'),
  '15:30 16:00 16:30 17:00 17:30',
  'DB-BKG-04 lead time: no start before the not-before instant');

update public.salons set slot_interval_minutes = 60 where id = '13000000-0000-4000-8000-0000000000a1';
select is(pg_temp.slots('b1', 30, 0),
  '09:00 10:00 11:00 14:00 15:00 16:00 17:00',
  'DB-BKG-04 slot grid: a 60-minute interval offers starts on the hour only');
update public.salons set slot_interval_minutes = 30 where id = '13000000-0000-4000-8000-0000000000a1';

select is(
  (select string_agg(right(a.slot_staff_id::text, 2) || '@' || to_char(a.slot_start at time zone 'UTC', 'HH24:MI'), ' '
     order by a.slot_start, a.slot_sort_order, a.slot_staff_id)
   from (select * from private.available_slots('13000000-0000-4000-8000-0000000000a1',
     array['13000000-0000-4000-8000-0000000000b2', '13000000-0000-4000-8000-0000000000b1']::uuid[],
     '2027-01-18', 30, 0) limit 4) a),
  'b1@09:00 b1@09:30 b1@10:00 b2@10:00',
  'DB-BKG-04 several staff: ordered by start, then staff sort_order');

-- Exceptions -----------------------------------------------------------------------------------
select pg_temp.exception('b1', 'break', '15:00', '15:30');
select is(pg_temp.slots('b1', 30, 0),
  '09:00 09:30 10:00 10:30 11:00 11:30 14:00 14:30 15:30 16:00 16:30 17:00 17:30',
  'DB-BKG-04 a staff break removes the overlapping start');
select is(pg_temp.slots('b1', 45, 15),
  '09:00 09:30 10:00 10:30 11:00 14:00 15:30 16:00 16:30 17:00',
  'DB-BKG-04 a break also removes starts whose duration + buffer would overlap it');
select is(pg_temp.slots('b2', 30, 0),
  '10:00 10:30 11:00 11:30 14:00 14:30 15:00 15:30',
  'DB-BKG-04 another staff member''s break does not apply');

select pg_temp.exception(null, 'closure', '09:00', '10:00');
select is(pg_temp.slots('b1', 30, 0),
  '10:00 10:30 11:00 11:30 14:00 14:30 15:30 16:00 16:30 17:00 17:30',
  'DB-BKG-04 a salon-wide closure removes the starts of every staff member');

select pg_temp.exception(null, 'extra_hours', '18:00', '20:00');
select is(pg_temp.slots('b1', 30, 0),
  '10:00 10:30 11:00 11:30 14:00 14:30 15:30 16:00 16:30 17:00 17:30 18:00 18:30 19:00 19:30',
  'DB-BKG-04 salon-wide extra hours add availability (late opening)');
select is(pg_temp.slots('b2', 30, 0),
  '10:00 10:30 11:00 11:30 14:00 14:30 15:00 15:30 18:00 18:30 19:00 19:30',
  'DB-BKG-04 salon-wide extra hours apply to staff with their own hours too');

select pg_temp.exception('b2', 'extra_hours', '12:00', '13:00');
select is(pg_temp.slots('b2', 30, 0),
  '10:00 10:30 11:00 11:30 12:00 12:30 14:00 14:30 15:00 15:30 18:00 18:30 19:00 19:30',
  'DB-BKG-04 staff extra hours are added after the intersection with the salon hours');
select is(pg_temp.slots('b1', 30, 0),
  '10:00 10:30 11:00 11:30 14:00 14:30 15:30 16:00 16:30 17:00 17:30 18:00 18:30 19:00 19:30',
  'DB-BKG-04 staff extra hours of B do not apply to A');

select pg_temp.exception('b2', 'time_off', '14:00', '16:00');
select is(pg_temp.slots('b2', 30, 0),
  '10:00 10:30 11:00 11:30 12:00 12:30 18:00 18:30 19:00 19:30',
  'DB-BKG-04 time off removes availability');

select pg_temp.exception(null, 'closure', '19:00', '20:00');
select is(pg_temp.slots('b1', 30, 0),
  '10:00 10:30 11:00 11:30 14:00 14:30 15:30 16:00 16:30 17:00 17:30 18:00 18:30',
  'DB-BKG-04 removals win over extra hours');

-- Busy bookings --------------------------------------------------------------------------------
select pg_temp.book('b1', '10:30', '11:00', 15, 'confirmed');
select pg_temp.book('b1', '16:00', '16:30', 0, 'pending', now() + interval '1 hour');
select pg_temp.book('b1', '16:30', '17:00', 0, 'pending', now() - interval '1 minute');
select pg_temp.book('b1', '17:00', '17:30', 0, 'cancelled');

select is(pg_temp.slots('b1', 30, 0),
  '10:00 11:30 14:00 14:30 15:30 16:30 17:00 17:30 18:00 18:30',
  'DB-BKG-04 confirmed (with buffer) and live pending bookings block; back-to-back allowed; stale pending and cancelled do not block');

select is(pg_temp.slots('b1', 45, 15),
  '14:00 16:30 17:00 17:30 18:00',
  'DB-BKG-04 the requested service''s buffer must not overlap the next booking');

select is(pg_temp.slots('b2', 30, 0),
  '10:00 10:30 11:00 11:30 12:00 12:30 18:00 18:30',
  'DB-BKG-04 bookings of A do not block B (the salon-wide 19:00 closure applies to B too)');

-- ---------------------------------------------------------------------------------------------
-- get_available_slots on a published salon (dates relative to today)
-- ---------------------------------------------------------------------------------------------
insert into public.salons (id, slug, name, audience, city_id, status, published_at, deleted_at,
  slot_interval_minutes, min_lead_time_minutes, max_advance_days) values
  ('13000000-0000-4000-8000-0000000000e1', 'db-bkg-04-pub', 'DB-BKG-04 Published', 'unisex',
    (select id from public.cities where slug = 'rabat'), 'published', now(), null, 30, 60, 30),
  ('13000000-0000-4000-8000-0000000000e2', 'db-bkg-04-draft', 'DB-BKG-04 Draft', 'unisex',
    (select id from public.cities where slug = 'rabat'), 'draft', null, null, 30, 60, 30),
  ('13000000-0000-4000-8000-0000000000e3', 'db-bkg-04-susp', 'DB-BKG-04 Suspended', 'unisex',
    (select id from public.cities where slug = 'rabat'), 'suspended', now(), null, 30, 60, 30),
  ('13000000-0000-4000-8000-0000000000e4', 'db-bkg-04-del', 'DB-BKG-04 Deleted', 'unisex',
    (select id from public.cities where slug = 'rabat'), 'published', now(), now(), 30, 60, 30);

insert into public.salon_hours (salon_id, weekday, opens_at, closes_at)
select s.id, d, '09:00', '17:00'
from unnest(array['13000000-0000-4000-8000-0000000000e1', '13000000-0000-4000-8000-0000000000e2',
  '13000000-0000-4000-8000-0000000000e3', '13000000-0000-4000-8000-0000000000e4']::uuid[]) as s (id),
  generate_series(1, 7) as d;

-- P1 (sort 2) and P2 (sort 1) are eligible; P3 inactive, P4 not bookable, P5 deleted, P6 not
-- assigned; Q1 belongs to the draft salon.
insert into public.staff (id, salon_id, display_name, sort_order, is_active, is_bookable, deleted_at) values
  ('13000000-0000-4000-8000-0000000000c1', '13000000-0000-4000-8000-0000000000e1', 'P1', 2, true, true, null),
  ('13000000-0000-4000-8000-0000000000c2', '13000000-0000-4000-8000-0000000000e1', 'P2', 1, true, true, null),
  ('13000000-0000-4000-8000-0000000000c3', '13000000-0000-4000-8000-0000000000e1', 'P3', 3, false, true, null),
  ('13000000-0000-4000-8000-0000000000c4', '13000000-0000-4000-8000-0000000000e1', 'P4', 4, true, false, null),
  ('13000000-0000-4000-8000-0000000000c5', '13000000-0000-4000-8000-0000000000e1', 'P5', 5, true, true, now()),
  ('13000000-0000-4000-8000-0000000000c6', '13000000-0000-4000-8000-0000000000e1', 'P6', 6, true, true, null),
  ('13000000-0000-4000-8000-0000000000c7', '13000000-0000-4000-8000-0000000000e2', 'Q1', 1, true, true, null);

-- s1 30 min (everyone), s2 30 min (P1 only), s3 inactive, s4 deleted, s5..s9 extra active ones,
-- t1 a service of the draft salon.
insert into public.services (id, salon_id, name, price_minor, duration_minutes, is_active, deleted_at) values
  ('13000000-0000-4000-8000-0000000000f1', '13000000-0000-4000-8000-0000000000e1', 'S1', 5000, 30, true, null),
  ('13000000-0000-4000-8000-0000000000f2', '13000000-0000-4000-8000-0000000000e1', 'S2', 5000, 30, true, null),
  ('13000000-0000-4000-8000-0000000000f3', '13000000-0000-4000-8000-0000000000e1', 'S3', 5000, 30, false, null),
  ('13000000-0000-4000-8000-0000000000f4', '13000000-0000-4000-8000-0000000000e1', 'S4', 5000, 30, true, now()),
  ('13000000-0000-4000-8000-0000000000f5', '13000000-0000-4000-8000-0000000000e1', 'S5', 5000, 30, true, null),
  ('13000000-0000-4000-8000-0000000000f6', '13000000-0000-4000-8000-0000000000e1', 'S6', 5000, 30, true, null),
  ('13000000-0000-4000-8000-0000000000f7', '13000000-0000-4000-8000-0000000000e1', 'S7', 5000, 30, true, null),
  ('13000000-0000-4000-8000-0000000000f8', '13000000-0000-4000-8000-0000000000e1', 'S8', 5000, 30, true, null),
  ('13000000-0000-4000-8000-0000000000f9', '13000000-0000-4000-8000-0000000000e2', 'T1', 5000, 30, true, null),
  ('13000000-0000-4000-8000-0000000000fa', '13000000-0000-4000-8000-0000000000e3', 'U1', 5000, 30, true, null),
  ('13000000-0000-4000-8000-0000000000fb', '13000000-0000-4000-8000-0000000000e4', 'V1', 5000, 30, true, null);

insert into public.staff_services (salon_id, staff_id, service_id)
select '13000000-0000-4000-8000-0000000000e1', st, sv
from unnest(array['13000000-0000-4000-8000-0000000000c1', '13000000-0000-4000-8000-0000000000c2',
  '13000000-0000-4000-8000-0000000000c3', '13000000-0000-4000-8000-0000000000c4',
  '13000000-0000-4000-8000-0000000000c5']::uuid[]) as st,
  unnest(array['13000000-0000-4000-8000-0000000000f1']::uuid[]) as sv;
insert into public.staff_services (salon_id, staff_id, service_id) values
  ('13000000-0000-4000-8000-0000000000e1', '13000000-0000-4000-8000-0000000000c1', '13000000-0000-4000-8000-0000000000f2'),
  ('13000000-0000-4000-8000-0000000000e2', '13000000-0000-4000-8000-0000000000c7', '13000000-0000-4000-8000-0000000000f9');

create function pg_temp.d(p_offset integer)
returns date
language sql
as $$ select (now() at time zone 'Africa/Casablanca')::date + p_offset $$;

set local role anon;

select throws_ok(
  $$ select * from public.get_available_slots('13000000-0000-4000-8000-0000000000e2',
       array['13000000-0000-4000-8000-0000000000f9']::uuid[], pg_temp.d(3)) $$,
  'PT422', 'SALON_NOT_BOOKABLE', 'DB-BKG-04 draft salon → SALON_NOT_BOOKABLE');

select throws_ok(
  $$ select * from public.get_available_slots('13000000-0000-4000-8000-0000000000e3',
       array['13000000-0000-4000-8000-0000000000fa']::uuid[], pg_temp.d(3)) $$,
  'PT422', 'SALON_NOT_BOOKABLE', 'DB-BKG-04 suspended salon → SALON_NOT_BOOKABLE');

select throws_ok(
  $$ select * from public.get_available_slots('13000000-0000-4000-8000-0000000000e4',
       array['13000000-0000-4000-8000-0000000000fb']::uuid[], pg_temp.d(3)) $$,
  'PT422', 'SALON_NOT_BOOKABLE', 'DB-BKG-04 deleted salon → SALON_NOT_BOOKABLE');

select throws_ok(
  $$ select * from public.get_available_slots(gen_random_uuid(),
       array['13000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.d(3)) $$,
  'PT422', 'SALON_NOT_BOOKABLE', 'DB-BKG-04 unknown salon → SALON_NOT_BOOKABLE');

select throws_ok(
  $$ select * from public.get_available_slots('13000000-0000-4000-8000-0000000000e1', array[]::uuid[], pg_temp.d(3)) $$,
  'PT422', 'SERVICE_NOT_AVAILABLE', 'DB-BKG-04 no service → SERVICE_NOT_AVAILABLE');

select throws_ok(
  $$ select * from public.get_available_slots('13000000-0000-4000-8000-0000000000e1', null, pg_temp.d(3)) $$,
  'PT422', 'SERVICE_NOT_AVAILABLE', 'DB-BKG-04 null services → SERVICE_NOT_AVAILABLE');

select throws_ok(
  $$ select * from public.get_available_slots('13000000-0000-4000-8000-0000000000e1',
       array['13000000-0000-4000-8000-0000000000f1', '13000000-0000-4000-8000-0000000000f2',
             '13000000-0000-4000-8000-0000000000f5', '13000000-0000-4000-8000-0000000000f6',
             '13000000-0000-4000-8000-0000000000f7', '13000000-0000-4000-8000-0000000000f8']::uuid[], pg_temp.d(3)) $$,
  'PT422', 'SERVICE_NOT_AVAILABLE', 'DB-BKG-04 more than 5 services → SERVICE_NOT_AVAILABLE');

select throws_ok(
  $$ select * from public.get_available_slots('13000000-0000-4000-8000-0000000000e1',
       array['13000000-0000-4000-8000-0000000000f3']::uuid[], pg_temp.d(3)) $$,
  'PT422', 'SERVICE_NOT_AVAILABLE', 'DB-BKG-04 inactive service → SERVICE_NOT_AVAILABLE');

select throws_ok(
  $$ select * from public.get_available_slots('13000000-0000-4000-8000-0000000000e1',
       array['13000000-0000-4000-8000-0000000000f4']::uuid[], pg_temp.d(3)) $$,
  'PT422', 'SERVICE_NOT_AVAILABLE', 'DB-BKG-04 deleted service → SERVICE_NOT_AVAILABLE');

select throws_ok(
  $$ select * from public.get_available_slots('13000000-0000-4000-8000-0000000000e1',
       array['13000000-0000-4000-8000-0000000000f9']::uuid[], pg_temp.d(3)) $$,
  'PT422', 'SERVICE_NOT_AVAILABLE', 'DB-BKG-04 another salon''s service → SERVICE_NOT_AVAILABLE');

select throws_ok(
  $$ select * from public.get_available_slots('13000000-0000-4000-8000-0000000000e1',
       array['13000000-0000-4000-8000-0000000000f1', null]::uuid[], pg_temp.d(3)) $$,
  'PT422', 'SERVICE_NOT_AVAILABLE', 'DB-BKG-04 a null service id → SERVICE_NOT_AVAILABLE');

select is(
  (select count(*)::integer from public.get_available_slots('13000000-0000-4000-8000-0000000000e1',
     array['13000000-0000-4000-8000-0000000000f1', '13000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.d(3))),
  32,
  'DB-BKG-04 duplicate service ids are removed (16 starts × 2 eligible staff)');

select throws_ok(
  $$ select * from public.get_available_slots('13000000-0000-4000-8000-0000000000e1',
       array['13000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.d(3), '13000000-0000-4000-8000-0000000000c3') $$,
  'PT422', 'STAFF_NOT_ELIGIBLE', 'DB-BKG-04 inactive staff → STAFF_NOT_ELIGIBLE');

select throws_ok(
  $$ select * from public.get_available_slots('13000000-0000-4000-8000-0000000000e1',
       array['13000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.d(3), '13000000-0000-4000-8000-0000000000c4') $$,
  'PT422', 'STAFF_NOT_ELIGIBLE', 'DB-BKG-04 non-bookable staff → STAFF_NOT_ELIGIBLE');

select throws_ok(
  $$ select * from public.get_available_slots('13000000-0000-4000-8000-0000000000e1',
       array['13000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.d(3), '13000000-0000-4000-8000-0000000000c5') $$,
  'PT422', 'STAFF_NOT_ELIGIBLE', 'DB-BKG-04 deleted staff → STAFF_NOT_ELIGIBLE');

select throws_ok(
  $$ select * from public.get_available_slots('13000000-0000-4000-8000-0000000000e1',
       array['13000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.d(3), '13000000-0000-4000-8000-0000000000c6') $$,
  'PT422', 'STAFF_NOT_ELIGIBLE', 'DB-BKG-04 staff not assigned to the service → STAFF_NOT_ELIGIBLE');

select throws_ok(
  $$ select * from public.get_available_slots('13000000-0000-4000-8000-0000000000e1',
       array['13000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.d(3), '13000000-0000-4000-8000-0000000000c7') $$,
  'PT422', 'STAFF_NOT_ELIGIBLE', 'DB-BKG-04 another salon''s staff → STAFF_NOT_ELIGIBLE');

select throws_ok(
  $$ select * from public.get_available_slots('13000000-0000-4000-8000-0000000000e1',
       array['13000000-0000-4000-8000-0000000000f1', '13000000-0000-4000-8000-0000000000f2']::uuid[], pg_temp.d(3),
       '13000000-0000-4000-8000-0000000000c2') $$,
  'PT422', 'STAFF_NOT_ELIGIBLE', 'DB-BKG-04 staff assigned to only some of the services → STAFF_NOT_ELIGIBLE');

select is(
  (select array_agg(distinct staff_id::text) from public.get_available_slots('13000000-0000-4000-8000-0000000000e1',
     array['13000000-0000-4000-8000-0000000000f1', '13000000-0000-4000-8000-0000000000f2']::uuid[], pg_temp.d(3))),
  array['13000000-0000-4000-8000-0000000000c1'],
  'DB-BKG-04 "any staff" offers only staff assigned to every selected service');

select results_eq(
  $$ select staff_id::text, (start_at at time zone 'Africa/Casablanca')::time, end_at - start_at
     from public.get_available_slots('13000000-0000-4000-8000-0000000000e1',
       array['13000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.d(3))
     limit 3 $$,
  $$ values ('13000000-0000-4000-8000-0000000000c2'::text, '09:00'::time, interval '30 minutes'),
            ('13000000-0000-4000-8000-0000000000c1', '09:00', interval '30 minutes'),
            ('13000000-0000-4000-8000-0000000000c2', '09:30', interval '30 minutes') $$,
  'DB-BKG-04 rows are ordered by start_at, then staff sort_order; end_at = start_at + duration');

select is(
  (select count(*)::integer from public.get_available_slots('13000000-0000-4000-8000-0000000000e1',
     array['13000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.d(3), '13000000-0000-4000-8000-0000000000c1')
   where staff_id = '13000000-0000-4000-8000-0000000000c1'),
  16,
  'DB-BKG-04 p_staff_id restricts the slots to that staff member');

select is_empty(
  $$ select 1 from public.get_available_slots('13000000-0000-4000-8000-0000000000e1',
       array['13000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.d(-1)) $$,
  'DB-BKG-04 past dates → empty set');

select is(
  (select count(*)::integer from public.get_available_slots('13000000-0000-4000-8000-0000000000e1',
     array['13000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.d(30))),
  32,
  'DB-BKG-04 the last day of the booking horizon (today + max_advance_days) is offered');

select is_empty(
  $$ select 1 from public.get_available_slots('13000000-0000-4000-8000-0000000000e1',
       array['13000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.d(31)) $$,
  'DB-BKG-04 beyond the booking horizon → empty set');

select is_empty(
  $$ select 1 from public.get_available_slots('13000000-0000-4000-8000-0000000000e1',
       array['13000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.d(0))
     where start_at < now() + interval '60 minutes' $$,
  'DB-BKG-04 today: no start earlier than now() + min_lead_time_minutes');

reset role;

-- A confirmed booking of P1 at 10:00 on day +3 removes P1's 10:00 slot only.
insert into public.client_salon_profiles (id, salon_id, display_name) values
  ('13000000-0000-4000-8000-0000000000d2', '13000000-0000-4000-8000-0000000000e1', 'Client');
insert into public.bookings (salon_id, staff_id, client_profile_id, start_at, end_at, blocked_until, status,
  booking_mode, source, total_duration_minutes)
values ('13000000-0000-4000-8000-0000000000e1', '13000000-0000-4000-8000-0000000000c1',
  '13000000-0000-4000-8000-0000000000d2',
  (pg_temp.d(3) + time '10:00') at time zone 'Africa/Casablanca',
  (pg_temp.d(3) + time '10:30') at time zone 'Africa/Casablanca',
  (pg_temp.d(3) + time '10:30') at time zone 'Africa/Casablanca', 'confirmed', 'automatic', 'marketplace_web', 30);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "13000000-0000-4000-8000-000000000099", "role": "authenticated"}', true);

select results_eq(
  $$ select staff_id::text from public.get_available_slots('13000000-0000-4000-8000-0000000000e1',
       array['13000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.d(3))
     where start_at = (pg_temp.d(3) + time '10:00') at time zone 'Africa/Casablanca' $$,
  $$ values ('13000000-0000-4000-8000-0000000000c2'::text) $$,
  'DB-BKG-04 a booking removes only its staff member''s slot (authenticated caller)');

reset role;

select is(
  (select array_agg(p.parameter_name::text order by p.ordinal_position)
   from information_schema.parameters p
   join information_schema.routines r on r.specific_name = p.specific_name
   where r.routine_schema = 'public' and r.routine_name = 'get_available_slots' and p.parameter_mode = 'OUT'),
  array['staff_id', 'start_at', 'end_at'],
  'DB-BKG-04 get_available_slots returns only (staff_id, start_at, end_at): no customer data');

select ok(
  has_function_privilege('anon', 'public.get_available_slots(uuid, uuid[], date, uuid)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.get_available_slots(uuid, uuid[], date, uuid)', 'EXECUTE')
  and (select provolatile = 's' and prosecdef from pg_proc where oid = 'public.get_available_slots(uuid, uuid[], date, uuid)'::regprocedure),
  'DB-BKG-04 get_available_slots is stable, security definer, executable by anon and authenticated');

select * from finish();
rollback;
