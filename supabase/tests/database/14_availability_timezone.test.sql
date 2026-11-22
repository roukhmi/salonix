-- DB-BKG-05: availability across Morocco's move to permanent UTC+0 on 2026-09-20 (decree
-- 2.26.530, tz database 2026c). The same wall-clock opening hours give identical local slots on
-- Saturday 2026-09-19 (UTC+1) and Monday 2026-09-21 (UTC+0) while the UTC instants shift by one
-- hour; the change night (25-hour local day) is handled by the tz database, never by code.
-- Past dates are tested through private.available_slots (the helper shared with create_booking),
-- since get_available_slots returns nothing for past dates.
-- docs/database/booking-engine.md §2.4, docs/decisions.md R-03.
begin;
select plan(11);

insert into public.salons (id, slug, name, audience, city_id, status, published_at, timezone, slot_interval_minutes) values
  ('14000000-0000-4000-8000-0000000000a1', 'db-bkg-05', 'DB-BKG-05', 'unisex',
    (select id from public.cities where slug = 'casablanca'), 'published', now(), 'Africa/Casablanca', 30),
  ('14000000-0000-4000-8000-0000000000a2', 'db-bkg-05-night', 'DB-BKG-05 Night', 'unisex',
    (select id from public.cities where slug = 'casablanca'), 'draft', null, 'Africa/Casablanca', 60);

-- Saturday (6) and Monday (1) 09:00–12:00; the night salon is open around the clock on Sunday (7).
insert into public.salon_hours (salon_id, weekday, opens_at, closes_at) values
  ('14000000-0000-4000-8000-0000000000a1', 6, '09:00', '12:00'),
  ('14000000-0000-4000-8000-0000000000a1', 1, '09:00', '12:00'),
  ('14000000-0000-4000-8000-0000000000a2', 7, '00:00', '24:00');

insert into public.staff (id, salon_id, display_name) values
  ('14000000-0000-4000-8000-0000000000b1', '14000000-0000-4000-8000-0000000000a1', 'A'),
  ('14000000-0000-4000-8000-0000000000b2', '14000000-0000-4000-8000-0000000000a2', 'N');

insert into public.services (id, salon_id, name, price_minor, duration_minutes) values
  ('14000000-0000-4000-8000-0000000000c1', '14000000-0000-4000-8000-0000000000a1', 'Coupe', 8000, 60);
insert into public.staff_services (salon_id, staff_id, service_id) values
  ('14000000-0000-4000-8000-0000000000a1', '14000000-0000-4000-8000-0000000000b1', '14000000-0000-4000-8000-0000000000c1');

create function pg_temp.local_slots(p_date date)
returns text[]
language sql
as $$
  select array_agg(to_char(a.slot_start at time zone 'Africa/Casablanca', 'HH24:MI') order by a.slot_start)
  from private.available_slots('14000000-0000-4000-8000-0000000000a1',
    array['14000000-0000-4000-8000-0000000000b1']::uuid[], p_date, 60, 0) a;
$$;

create function pg_temp.utc_slots(p_date date)
returns text[]
language sql
as $$
  select array_agg(to_char(a.slot_start at time zone 'UTC', 'HH24:MI') order by a.slot_start)
  from private.available_slots('14000000-0000-4000-8000-0000000000a1',
    array['14000000-0000-4000-8000-0000000000b1']::uuid[], p_date, 60, 0) a;
$$;

select is(
  pg_temp.local_slots('2026-09-19'),
  array['09:00', '09:30', '10:00', '10:30', '11:00'],
  'DB-BKG-05 2026-09-19 (UTC+1): local starts 09:00–11:00 for a 60-minute service'
);

select is(
  pg_temp.local_slots('2026-09-21'),
  pg_temp.local_slots('2026-09-19'),
  'DB-BKG-05 2026-09-21 (UTC+0): identical wall-clock starts'
);

select is(
  pg_temp.utc_slots('2026-09-19'),
  array['08:00', '08:30', '09:00', '09:30', '10:00'],
  'DB-BKG-05 2026-09-19: the starts are 08:00–10:00 UTC (UTC+1)'
);

select is(
  pg_temp.utc_slots('2026-09-21'),
  array['09:00', '09:30', '10:00', '10:30', '11:00'],
  'DB-BKG-05 2026-09-21: the starts are 09:00–11:00 UTC (UTC+0), one hour later'
);

select is_empty(
  $$
    select s19.slot_start
    from private.available_slots('14000000-0000-4000-8000-0000000000a1',
      array['14000000-0000-4000-8000-0000000000b1']::uuid[], '2026-09-19', 60, 0) s19
    where not exists (
      select 1
      from private.available_slots('14000000-0000-4000-8000-0000000000a1',
        array['14000000-0000-4000-8000-0000000000b1']::uuid[], '2026-09-21', 60, 0) s21
      where s21.slot_start = s19.slot_start + interval '2 days 1 hour'
        and s21.slot_end = s19.slot_end + interval '2 days 1 hour'
    )
  $$,
  'DB-BKG-05 every 2026-09-19 slot has a 2026-09-21 twin exactly 2 days + 1 hour later (UTC)'
);

select is(
  private.local_day_range('2026-09-20', 'Africa/Casablanca'),
  tstzrange('2026-09-19 23:00+00', '2026-09-21 00:00+00', '[)'),
  'DB-BKG-05 the change night: local 2026-09-20 lasts 25 hours (23:00Z → 00:00Z)'
);

select is(
  (select count(*)::integer from private.available_slots('14000000-0000-4000-8000-0000000000a2',
     array['14000000-0000-4000-8000-0000000000b2']::uuid[], '2026-09-20', 60, 0)),
  25,
  'DB-BKG-05 a salon open 00:00–24:00 offers 25 hourly starts on the change night (02:00 occurs twice)'
);

select is(
  (select array_agg(to_char(a.slot_start at time zone 'UTC', 'HH24:MI') order by a.slot_start)
   from private.available_slots('14000000-0000-4000-8000-0000000000a2',
     array['14000000-0000-4000-8000-0000000000b2']::uuid[], '2026-09-20', 60, 0) a
   where a.slot_start < '2026-09-20 04:00+00'),
  array['23:00', '00:00', '01:00', '02:00', '03:00'],
  'DB-BKG-05 the hourly UTC starts are continuous across the change (local 00:00, 01:00, 02:00, 02:00, 03:00)'
);

select ok(
  private.is_on_slot_grid('2026-09-19 08:00+00', 'Africa/Casablanca', 30)
  and private.is_on_slot_grid('2026-09-21 09:00+00', 'Africa/Casablanca', 30)
  and not private.is_on_slot_grid('2026-09-21 08:45+00', 'Africa/Casablanca', 30)
  and not private.is_on_slot_grid('2026-09-21 09:00:30+00', 'Africa/Casablanca', 30),
  'DB-BKG-05 the slot grid is evaluated on the salon''s local clock (whole minutes)'
);

select is_empty(
  $$ select 1 from public.get_available_slots('14000000-0000-4000-8000-0000000000a1',
       array['14000000-0000-4000-8000-0000000000c1']::uuid[], '2026-09-21') $$,
  'DB-BKG-05 get_available_slots offers nothing for these past dates (customer limits)'
);

select is(
  '2026-09-21 09:00'::timestamp at time zone 'Africa/Casablanca',
  '2026-09-21 09:00+00'::timestamptz,
  'DB-BKG-05 the database tz data has Morocco at UTC+0 after 2026-09-20 (see DB-TZ-01)'
);

select * from finish();
rollback;
