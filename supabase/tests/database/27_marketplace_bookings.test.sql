-- DB-MKT-01 (part 2): get_available_dates (validation and errors as get_available_slots plus
-- INVALID_FILTER, dates = the days get_available_slots has slots for, closures, staff time off,
-- past dates and the booking horizon) and my_bookings (scopes, order, can_cancel / can_review,
-- review_id, start_local, unpublished salons, caller's rows only, INVALID_FILTER).
-- docs/database/phase-3-contracts.md §1.3–1.4.
begin;
select plan(37);

-- O owner of G, GD, H · C, D customers · N anonymous sign-in.
insert into auth.users (id, email, raw_user_meta_data, is_anonymous) values
  ('27000000-0000-4000-8000-000000000001', 'db-mkt-01b-o@salonix.test', '{"full_name": "Owner"}', false),
  ('27000000-0000-4000-8000-000000000002', 'db-mkt-01b-c@salonix.test', '{"full_name": "Client C"}', false),
  ('27000000-0000-4000-8000-000000000003', 'db-mkt-01b-d@salonix.test', '{"full_name": "Client D"}', false),
  ('27000000-0000-4000-8000-000000000004', null, '{}', true);

-- G published (Mon–Sat 09:00–18:00, 30-minute grid, lead 60 min, horizon 30 days, cutoff 120 min)
-- · GD draft copy · H published now, unpublished after its booking.
insert into public.salons (id, slug, name, audience, city_id, status, published_at, booking_mode,
  slot_interval_minutes, min_lead_time_minutes, max_advance_days, cancellation_cutoff_minutes) values
  ('27000000-0000-4000-8000-0000000000a1', 'db-mkt-01b-g', 'DB-MKT-01 G', 'unisex',
    (select id from public.cities where slug = 'rabat'), 'published', now(), 'automatic', 30, 60, 30, 120),
  ('27000000-0000-4000-8000-0000000000a2', 'db-mkt-01b-gd', 'DB-MKT-01 GD', 'unisex',
    (select id from public.cities where slug = 'rabat'), 'draft', null, 'automatic', 30, 60, 30, 120),
  ('27000000-0000-4000-8000-0000000000a3', 'db-mkt-01b-h', 'DB-MKT-01 H', 'unisex',
    (select id from public.cities where slug = 'fes'), 'published', now(), 'automatic', 30, 60, 30, 120);

insert into public.salon_members (salon_id, user_id, role)
select s.id, '27000000-0000-4000-8000-000000000001', 'owner'
from public.salons s where s.slug like 'db-mkt-01b-%';

insert into public.salon_hours (salon_id, weekday, opens_at, closes_at)
select s, d, '09:00', '18:00'
from unnest(array['27000000-0000-4000-8000-0000000000a1', '27000000-0000-4000-8000-0000000000a2',
  '27000000-0000-4000-8000-0000000000a3']::uuid[]) s,
  generate_series(1, 6) d;

insert into public.staff (id, salon_id, display_name, sort_order) values
  ('27000000-0000-4000-8000-0000000000b1', '27000000-0000-4000-8000-0000000000a1', 'Ghita', 1),
  ('27000000-0000-4000-8000-0000000000b2', '27000000-0000-4000-8000-0000000000a1', 'Badr', 2),
  ('27000000-0000-4000-8000-0000000000b3', '27000000-0000-4000-8000-0000000000a2', 'Draft staff', 1),
  ('27000000-0000-4000-8000-0000000000b4', '27000000-0000-4000-8000-0000000000a3', 'Hind', 1);

insert into public.services (id, salon_id, name, price_type, price_minor, duration_minutes, is_active) values
  ('27000000-0000-4000-8000-0000000000f1', '27000000-0000-4000-8000-0000000000a1', 'Coupe', 'fixed', 5000, 30, true),
  ('27000000-0000-4000-8000-0000000000f2', '27000000-0000-4000-8000-0000000000a1', 'Ancien', 'fixed', 5000, 30, false),
  ('27000000-0000-4000-8000-0000000000f3', '27000000-0000-4000-8000-0000000000a2', 'Coupe', 'fixed', 5000, 30, true),
  ('27000000-0000-4000-8000-0000000000f4', '27000000-0000-4000-8000-0000000000a3', 'Soin', 'fixed', 7000, 30, true);

insert into public.staff_services (salon_id, staff_id, service_id) values
  ('27000000-0000-4000-8000-0000000000a1', '27000000-0000-4000-8000-0000000000b1', '27000000-0000-4000-8000-0000000000f1'),
  ('27000000-0000-4000-8000-0000000000a1', '27000000-0000-4000-8000-0000000000b2', '27000000-0000-4000-8000-0000000000f1'),
  ('27000000-0000-4000-8000-0000000000a1', '27000000-0000-4000-8000-0000000000b1', '27000000-0000-4000-8000-0000000000f2'),
  ('27000000-0000-4000-8000-0000000000a2', '27000000-0000-4000-8000-0000000000b3', '27000000-0000-4000-8000-0000000000f3'),
  ('27000000-0000-4000-8000-0000000000a3', '27000000-0000-4000-8000-0000000000b4', '27000000-0000-4000-8000-0000000000f4');

create function pg_temp.today()
returns date
language sql
as $$ select (now() at time zone 'Africa/Casablanca')::date $$;

-- Dates with at least one get_available_slots row in [p_first, p_last] (the reference).
create function pg_temp.slot_dates(p_first date, p_last date, p_staff uuid default null)
returns date[]
language sql
as $$
  select coalesce(pg_catalog.array_agg(d::date order by d), '{}')
  from generate_series(p_first::timestamp, p_last::timestamp, interval '1 day') d
  where exists (
    select 1 from public.get_available_slots('27000000-0000-4000-8000-0000000000a1',
      array['27000000-0000-4000-8000-0000000000f1']::uuid[], d::date, p_staff)
  )
$$;

create function pg_temp.dates(p_from date, p_days integer, p_staff uuid default null)
returns date[]
language sql
as $$
  select coalesce(pg_catalog.array_agg(d order by d), '{}')
  from public.get_available_dates('27000000-0000-4000-8000-0000000000a1',
    array['27000000-0000-4000-8000-0000000000f1']::uuid[], p_from, p_days, p_staff) d
$$;

-- d_close: first Mon–Sat date from today + 3 (salon closed all day) · d_off: first Mon–Sat date
-- from today + 5 other than d_close (Ghita on time off all day).
create temp table fixture_dates (label text primary key, d date);
grant all on table fixture_dates to public;
insert into fixture_dates
select 'close', min(d)::date
from generate_series(pg_temp.today() + 3, pg_temp.today() + 10, interval '1 day') d
where extract(isodow from d) <> 7;
insert into fixture_dates
select 'off', min(d)::date
from generate_series(pg_temp.today() + 5, pg_temp.today() + 12, interval '1 day') d
where extract(isodow from d) <> 7 and d::date <> (select f.d from fixture_dates f where f.label = 'close');

insert into public.availability_exceptions (salon_id, staff_id, kind, starts_at, ends_at)
select '27000000-0000-4000-8000-0000000000a1', null, 'closure',
  (f.d + time '00:00') at time zone 'Africa/Casablanca', ((f.d + 1) + time '00:00') at time zone 'Africa/Casablanca'
from fixture_dates f where f.label = 'close';
insert into public.availability_exceptions (salon_id, staff_id, kind, starts_at, ends_at)
select '27000000-0000-4000-8000-0000000000a1', '27000000-0000-4000-8000-0000000000b1', 'time_off',
  (f.d + time '00:00') at time zone 'Africa/Casablanca', ((f.d + 1) + time '00:00') at time zone 'Africa/Casablanca'
from fixture_dates f where f.label = 'off';

-- ---------------------------------------------------------------------------------------------
-- get_available_dates
-- ---------------------------------------------------------------------------------------------
set local role anon;

select throws_ok(
  $$ select public.get_available_dates('27000000-0000-4000-8000-0000000000a1', array['27000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.today(), 0) $$,
  'PT422', 'INVALID_FILTER', 'DB-MKT-01 get_available_dates p_days 0 → INVALID_FILTER');
select throws_ok(
  $$ select public.get_available_dates('27000000-0000-4000-8000-0000000000a1', array['27000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.today(), 32) $$,
  'PT422', 'INVALID_FILTER', 'DB-MKT-01 get_available_dates p_days 32 → INVALID_FILTER');
select throws_ok(
  $$ select public.get_available_dates('27000000-0000-4000-8000-0000000000a1', array['27000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.today(), null) $$,
  'PT422', 'INVALID_FILTER', 'DB-MKT-01 get_available_dates p_days null → INVALID_FILTER');
select throws_ok(
  $$ select public.get_available_dates('27000000-0000-4000-8000-0000000000a1', array['27000000-0000-4000-8000-0000000000f1']::uuid[], null) $$,
  'PT422', 'INVALID_FILTER', 'DB-MKT-01 get_available_dates p_from null → INVALID_FILTER');
select throws_ok(
  $$ select public.get_available_dates('27000000-0000-4000-8000-0000000000a2', array['27000000-0000-4000-8000-0000000000f3']::uuid[], pg_temp.today(), 0) $$,
  'PT422', 'INVALID_FILTER', 'DB-MKT-01 get_available_dates INVALID_FILTER comes before SALON_NOT_BOOKABLE');
select throws_ok(
  $$ select public.get_available_dates('27000000-0000-4000-8000-0000000000a2', array['27000000-0000-4000-8000-0000000000f3']::uuid[], pg_temp.today()) $$,
  'PT422', 'SALON_NOT_BOOKABLE', 'DB-MKT-01 get_available_dates draft salon → SALON_NOT_BOOKABLE');
select throws_ok(
  $$ select public.get_available_dates('27000000-0000-4000-8000-0000000000a1', array['27000000-0000-4000-8000-0000000000f2']::uuid[], pg_temp.today()) $$,
  'PT422', 'SERVICE_NOT_AVAILABLE', 'DB-MKT-01 get_available_dates inactive service → SERVICE_NOT_AVAILABLE');
select throws_ok(
  $$ select public.get_available_dates('27000000-0000-4000-8000-0000000000a1', array['27000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.today(), 14,
       '27000000-0000-4000-8000-0000000000b4') $$,
  'PT422', 'STAFF_NOT_ELIGIBLE', 'DB-MKT-01 get_available_dates staff of another salon → STAFF_NOT_ELIGIBLE');

select is(
  pg_temp.dates(pg_temp.today() + 1, 14),
  pg_temp.slot_dates(pg_temp.today() + 1, pg_temp.today() + 14),
  'DB-MKT-01 get_available_dates = the dates get_available_slots has slots for (same rules)');

select is(
  pg_temp.dates(pg_temp.today() + 1, 14),
  (select pg_catalog.array_agg(d::date order by d)
   from generate_series(pg_temp.today() + 1, pg_temp.today() + 14, interval '1 day') d
   where extract(isodow from d) <> 7 and d::date <> (select f.d from fixture_dates f where f.label = 'close')),
  'DB-MKT-01 get_available_dates: every open day, not Sundays (no hours), not the closure day');

select ok(
  (select f.d from fixture_dates f where f.label = 'off') = any (pg_temp.dates(pg_temp.today() + 1, 14))
  and not ((select f.d from fixture_dates f where f.label = 'off')
    = any (pg_temp.dates(pg_temp.today() + 1, 14, '27000000-0000-4000-8000-0000000000b1'))),
  'DB-MKT-01 get_available_dates with p_staff_id leaves out that staff member''s day off (others still free)');

select is(
  pg_temp.dates(pg_temp.today() + 1, 14, '27000000-0000-4000-8000-0000000000b1'),
  pg_temp.slot_dates(pg_temp.today() + 1, pg_temp.today() + 14, '27000000-0000-4000-8000-0000000000b1'),
  'DB-MKT-01 get_available_dates with p_staff_id = get_available_slots with the same staff member');

select is(
  pg_temp.dates(pg_temp.today() - 5, 7),
  pg_temp.slot_dates(pg_temp.today(), pg_temp.today() + 1),
  'DB-MKT-01 past dates have no slots; today only if a start remains after the lead time');

select is(
  pg_temp.dates(pg_temp.today() + 28, 5),
  pg_temp.slot_dates(pg_temp.today() + 28, pg_temp.today() + 30),
  'DB-MKT-01 dates beyond max_advance_days have no slots');

select ok(
  (select coalesce(max(d), pg_temp.today()) <= pg_temp.today() + 30 from unnest(pg_temp.dates(pg_temp.today() + 28, 5)) d),
  'DB-MKT-01 no date after today + max_advance_days');

select is(
  (select pg_catalog.array_agg(d order by d) from public.get_available_dates('27000000-0000-4000-8000-0000000000a1',
     array['27000000-0000-4000-8000-0000000000f1']::uuid[], pg_temp.today() + 1) d),
  pg_temp.dates(pg_temp.today() + 1, 14),
  'DB-MKT-01 p_days defaults to 14');

-- ---------------------------------------------------------------------------------------------
-- my_bookings fixtures (written as the table owner; the RPC only reads)
-- ---------------------------------------------------------------------------------------------
reset role;

insert into public.client_salon_profiles (id, salon_id, customer_id, display_name) values
  ('27000000-0000-4000-8000-0000000000d1', '27000000-0000-4000-8000-0000000000a1', '27000000-0000-4000-8000-000000000002', 'C'),
  ('27000000-0000-4000-8000-0000000000d2', '27000000-0000-4000-8000-0000000000a3', '27000000-0000-4000-8000-000000000002', 'C'),
  ('27000000-0000-4000-8000-0000000000d3', '27000000-0000-4000-8000-0000000000a1', '27000000-0000-4000-8000-000000000003', 'D'),
  ('27000000-0000-4000-8000-0000000000d4', '27000000-0000-4000-8000-0000000000a1', null, 'Walk-in');

create temp table k (label text primary key, id uuid);
grant all on table k to public;
insert into k values
  ('k1', '27000000-0000-4000-8000-0000000000c1'), ('k2', '27000000-0000-4000-8000-0000000000c2'),
  ('k3', '27000000-0000-4000-8000-0000000000c3'), ('k4', '27000000-0000-4000-8000-0000000000c4'),
  ('k5', '27000000-0000-4000-8000-0000000000c5'), ('k6', '27000000-0000-4000-8000-0000000000c6'),
  ('k7', '27000000-0000-4000-8000-0000000000c7'), ('k8', '27000000-0000-4000-8000-0000000000c8'),
  ('k9', '27000000-0000-4000-8000-0000000000c9'), ('k10', '27000000-0000-4000-8000-0000000000ca'),
  ('d1', '27000000-0000-4000-8000-0000000000cb'), ('w1', '27000000-0000-4000-8000-0000000000cc');

-- C: k1 confirmed in 3 days · k2 confirmed in 1 hour (inside the 120-minute cutoff) · k3 pending ·
-- k4 pending but already past expires_at · k5 completed 10 days ago · k6 completed 100 days ago ·
-- k7 completed 5 days ago and reviewed · k8 cancelled (future start) · k9 confirmed, started
-- 2 hours ago · k10 at salon H (unpublished later). D: d1. Walk-in (no customer): w1.
insert into public.bookings (id, salon_id, staff_id, client_profile_id, customer_id, start_at, end_at,
  blocked_until, status, booking_mode, source, total_duration_minutes, expires_at, status_changed_at,
  customer_note, total_price_minor, cancellation_reason)
select k.id, v.salon::uuid, v.staff::uuid, v.profile::uuid, v.customer::uuid, v.start_at,
  v.start_at + interval '30 minutes', v.start_at + interval '30 minutes', v.status::public.booking_status,
  'automatic', v.source::public.booking_source, 30, v.expires_at, v.changed, v.note, v.price, v.reason
from (values
  ('k1', '27000000-0000-4000-8000-0000000000a1', '27000000-0000-4000-8000-0000000000b1', '27000000-0000-4000-8000-0000000000d1',
    '27000000-0000-4000-8000-000000000002', now() + interval '3 days', 'confirmed', 'marketplace_web', null::timestamptz, now(), 'Merci', 8000, null),
  ('k2', '27000000-0000-4000-8000-0000000000a1', '27000000-0000-4000-8000-0000000000b2', '27000000-0000-4000-8000-0000000000d1',
    '27000000-0000-4000-8000-000000000002', now() + interval '1 hour', 'confirmed', 'marketplace_web', null, now(), null, 5000, null),
  ('k3', '27000000-0000-4000-8000-0000000000a1', '27000000-0000-4000-8000-0000000000b1', '27000000-0000-4000-8000-0000000000d1',
    '27000000-0000-4000-8000-000000000002', now() + interval '2 days', 'pending', 'marketplace_web', now() + interval '10 minutes', now(), null, 5000, null),
  ('k4', '27000000-0000-4000-8000-0000000000a1', '27000000-0000-4000-8000-0000000000b2', '27000000-0000-4000-8000-0000000000d1',
    '27000000-0000-4000-8000-000000000002', now() + interval '2 days 1 hour', 'pending', 'marketplace_web', now() - interval '1 minute', now(), null, 5000, null),
  ('k5', '27000000-0000-4000-8000-0000000000a1', '27000000-0000-4000-8000-0000000000b1', '27000000-0000-4000-8000-0000000000d1',
    '27000000-0000-4000-8000-000000000002', now() - interval '10 days 1 hour', 'completed', 'marketplace_web', null, now() - interval '10 days', null, 5000, null),
  ('k6', '27000000-0000-4000-8000-0000000000a1', '27000000-0000-4000-8000-0000000000b1', '27000000-0000-4000-8000-0000000000d1',
    '27000000-0000-4000-8000-000000000002', now() - interval '100 days 1 hour', 'completed', 'marketplace_web', null, now() - interval '100 days', null, 5000, null),
  ('k7', '27000000-0000-4000-8000-0000000000a1', '27000000-0000-4000-8000-0000000000b2', '27000000-0000-4000-8000-0000000000d1',
    '27000000-0000-4000-8000-000000000002', now() - interval '5 days 1 hour', 'completed', 'marketplace_web', null, now() - interval '5 days', null, 5000, null),
  ('k8', '27000000-0000-4000-8000-0000000000a1', '27000000-0000-4000-8000-0000000000b1', '27000000-0000-4000-8000-0000000000d1',
    '27000000-0000-4000-8000-000000000002', now() + interval '5 days', 'cancelled', 'marketplace_web', null, now(), null, 5000, 'Empêchement'),
  ('k9', '27000000-0000-4000-8000-0000000000a1', '27000000-0000-4000-8000-0000000000b2', '27000000-0000-4000-8000-0000000000d1',
    '27000000-0000-4000-8000-000000000002', now() - interval '2 hours', 'confirmed', 'marketplace_web', null, now(), null, 5000, null),
  ('k10', '27000000-0000-4000-8000-0000000000a3', '27000000-0000-4000-8000-0000000000b4', '27000000-0000-4000-8000-0000000000d2',
    '27000000-0000-4000-8000-000000000002', now() + interval '4 days', 'confirmed', 'marketplace_web', null, now(), null, 7000, null),
  ('d1', '27000000-0000-4000-8000-0000000000a1', '27000000-0000-4000-8000-0000000000b1', '27000000-0000-4000-8000-0000000000d3',
    '27000000-0000-4000-8000-000000000003', now() + interval '6 days', 'confirmed', 'marketplace_web', null, now(), null, 5000, null),
  ('w1', '27000000-0000-4000-8000-0000000000a1', '27000000-0000-4000-8000-0000000000b2', '27000000-0000-4000-8000-0000000000d4',
    null, now() + interval '7 days', 'confirmed', 'salon_dashboard', null, now(), null, 5000, null)
) as v (label, salon, staff, profile, customer, start_at, status, source, expires_at, changed, note, price, reason)
join k on k.label = v.label;

insert into public.booking_services (booking_id, position, service_name, price_type, price_minor, duration_minutes)
select k.id, 1, 'Coupe', 'fixed'::public.price_type, 5000, 30 from k where k.label <> 'k1'
union all
select k.id, p.position, p.name, 'fixed'::public.price_type, p.price, 15
from k cross join (values (1, 'Coupe', 5000), (2, 'Barbe', 3000)) as p (position, name, price)
where k.label = 'k1';

insert into public.reviews (booking_id, salon_id, customer_id, rating)
select k.id, '27000000-0000-4000-8000-0000000000a1', '27000000-0000-4000-8000-000000000002', 5 from k where k.label = 'k7';

update public.salons set status = 'draft' where id = '27000000-0000-4000-8000-0000000000a3';

create function pg_temp.as_user(p_user text, p_anonymous boolean default false)
returns void
language sql
as $$
  select set_config('request.jwt.claims',
    pg_catalog.json_build_object('sub', '27000000-0000-4000-8000-0000000000' || p_user, 'role', 'authenticated',
      'is_anonymous', p_anonymous)::text, true);
$$;

-- ---------------------------------------------------------------------------------------------
-- my_bookings
-- ---------------------------------------------------------------------------------------------
set local role anon;
select throws_ok($$ select * from public.my_bookings() $$, '42501', null,
  'DB-MKT-01 anon cannot execute my_bookings');

set local role authenticated;
select set_config('request.jwt.claims', '', true);
select throws_ok($$ select * from public.my_bookings() $$, 'PT403', 'NOT_AUTHORIZED',
  'DB-MKT-01 my_bookings without a session → NOT_AUTHORIZED');
select pg_temp.as_user('02', true);
select throws_ok($$ select * from public.my_bookings() $$, 'PT403', 'NOT_AUTHORIZED',
  'DB-MKT-01 my_bookings with an anonymous-sign-in token → NOT_AUTHORIZED');

select pg_temp.as_user('02');
select throws_ok($$ select * from public.my_bookings('all') $$, 'PT422', 'INVALID_FILTER',
  'DB-MKT-01 unknown scope → INVALID_FILTER');
select throws_ok($$ select * from public.my_bookings(null) $$, 'PT422', 'INVALID_FILTER',
  'DB-MKT-01 null scope → INVALID_FILTER');
select throws_ok($$ select * from public.my_bookings('past', 0) $$, 'PT422', 'INVALID_FILTER',
  'DB-MKT-01 limit 0 → INVALID_FILTER');
select throws_ok($$ select * from public.my_bookings('past', 51) $$, 'PT422', 'INVALID_FILTER',
  'DB-MKT-01 limit 51 → INVALID_FILTER');
select throws_ok($$ select * from public.my_bookings('past', 20, -1) $$, 'PT422', 'INVALID_FILTER',
  'DB-MKT-01 offset -1 → INVALID_FILTER');
select throws_ok($$ select * from public.my_bookings('past', 20, 1001) $$, 'PT422', 'INVALID_FILTER',
  'DB-MKT-01 offset 1001 → INVALID_FILTER');

select results_eq(
  $$ select k.label, b.can_cancel from public.my_bookings('upcoming') with ordinality b join k on k.id = b.id order by b.ordinality $$,
  $$ values ('k2', false), ('k3', true), ('k4', false), ('k1', true), ('k10', true) $$,
  'DB-MKT-01 upcoming: pending/confirmed from now on, ascending; can_cancel = pending not expired, or confirmed before the cutoff');

select results_eq(
  $$ select k.label, b.can_cancel, b.can_review, b.review_id is not null
     from public.my_bookings('past') with ordinality b join k on k.id = b.id order by b.ordinality $$,
  $$ values ('k8', false, false, false), ('k9', false, false, false), ('k7', false, false, true),
       ('k5', false, true, false), ('k6', false, false, false) $$,
  'DB-MKT-01 past: everything else, descending; can_review = completed within 90 days and not reviewed; review_id');

select is(
  (select b.review_id from public.my_bookings('past') b join k on k.id = b.id where k.label = 'k7'),
  (select r.id from public.reviews r join k on k.id = r.booking_id where k.label = 'k7'),
  'DB-MKT-01 review_id is the booking''s review');

select is(
  (select row(b.status, b.start_at, b.end_at, b.start_local, b.salon_id, b.salon_name, b.salon_slug,
     b.salon_published, b.staff_display_name, b.services, b.total_price_minor, b.currency, b.customer_note,
     b.cancellation_reason, b.created_at)::text
   from public.my_bookings('upcoming') b join k on k.id = b.id where k.label = 'k1'),
  (select row('confirmed'::public.booking_status, x.start_at, x.end_at,
     to_char(x.start_at at time zone 'Africa/Casablanca', 'YYYY-MM-DD"T"HH24:MI'),
     '27000000-0000-4000-8000-0000000000a1'::uuid, 'DB-MKT-01 G', 'db-mkt-01b-g', true, 'Ghita',
     array['Coupe', 'Barbe'], 8000, 'MAD', 'Merci', null::text, x.created_at)::text
   from public.bookings x join k on k.id = x.id where k.label = 'k1'),
  'DB-MKT-01 row fields: salon wall-clock start_local, salon, staff, services in position order, price, note');

select ok(
  (select pg_catalog.bool_and(b.start_local ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$')
   from public.my_bookings('past') b),
  'DB-MKT-01 start_local is YYYY-MM-DDTHH:MM');

select is(
  (select b.salon_published::text || ' ' || b.salon_name from public.my_bookings('upcoming') b join k on k.id = b.id where k.label = 'k10'),
  'false DB-MKT-01 H',
  'DB-MKT-01 a booking at a salon unpublished since is still listed, salon_published = false');

select is(
  (select b.cancellation_reason from public.my_bookings('past') b join k on k.id = b.id where k.label = 'k8'),
  'Empêchement',
  'DB-MKT-01 cancellation_reason is returned');

select results_eq(
  $$ select k.label from public.my_bookings('upcoming', 2, 1) with ordinality b join k on k.id = b.id order by b.ordinality $$,
  $$ values ('k3'), ('k4') $$,
  'DB-MKT-01 limit/offset paginate');

select results_eq(
  $$ select b.id from public.my_bookings() b $$,
  $$ select b.id from public.my_bookings('upcoming', 20, 0) b $$,
  'DB-MKT-01 defaults: upcoming, 20, 0');

select is(
  (select count(*)::integer from (
     select id from public.my_bookings('upcoming', 50) union all select id from public.my_bookings('past', 50)) x),
  10,
  'DB-MKT-01 only the caller''s bookings (no other customer''s, no walk-in)');

select pg_temp.as_user('03');
select results_eq(
  $$ select k.label from public.my_bookings('upcoming') b join k on k.id = b.id $$,
  $$ values ('d1') $$,
  'DB-MKT-01 another customer sees only their own booking');

select pg_temp.as_user('01');
select is_empty(
  $$ select 1 from public.my_bookings('upcoming', 50) union all select 1 from public.my_bookings('past', 50) $$,
  'DB-MKT-01 a salon owner gets no salon bookings from my_bookings (customer view only)');

select * from finish();
rollback;
