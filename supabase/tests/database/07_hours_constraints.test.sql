-- DB-SCH-07: opening and working hours: end after start, ISO weekday, no overlapping intervals
-- (split shifts and back-to-back intervals allowed) — docs/database/erd.md §3.4.
begin;
select plan(17);

insert into public.salons (id, slug, name, audience, city_id) values
  ('07000000-0000-4000-8000-0000000000a1', 'db-sch-07-a', 'DB-SCH-07 A', 'unisex', (select id from public.cities where slug = 'agadir')),
  ('07000000-0000-4000-8000-0000000000a2', 'db-sch-07-b', 'DB-SCH-07 B', 'unisex', (select id from public.cities where slug = 'agadir'));

insert into public.staff (id, salon_id, display_name) values
  ('07000000-0000-4000-8000-0000000000b1', '07000000-0000-4000-8000-0000000000a1', 'Staff 1'),
  ('07000000-0000-4000-8000-0000000000b2', '07000000-0000-4000-8000-0000000000a1', 'Staff 2');

-- salon_hours
select throws_ok(
  $$ insert into public.salon_hours (salon_id, weekday, opens_at, closes_at)
     values ('07000000-0000-4000-8000-0000000000a1', 1, '09:00', '09:00') $$,
  '23514', null, 'DB-SCH-07 closes_at equal to opens_at is rejected'
);

select throws_ok(
  $$ insert into public.salon_hours (salon_id, weekday, opens_at, closes_at)
     values ('07000000-0000-4000-8000-0000000000a1', 1, '18:00', '09:00') $$,
  '23514', null, 'DB-SCH-07 closes_at before opens_at is rejected (no overnight opening)'
);

select lives_ok(
  $$ insert into public.salon_hours (salon_id, weekday, opens_at, closes_at)
     values ('07000000-0000-4000-8000-0000000000a1', 1, '09:00', '12:00') $$,
  'DB-SCH-07 Monday morning shift accepted'
);

select lives_ok(
  $$ insert into public.salon_hours (salon_id, weekday, opens_at, closes_at)
     values ('07000000-0000-4000-8000-0000000000a1', 1, '14:00', '19:00') $$,
  'DB-SCH-07 Monday afternoon shift accepted (split shift)'
);

select lives_ok(
  $$ insert into public.salon_hours (salon_id, weekday, opens_at, closes_at)
     values ('07000000-0000-4000-8000-0000000000a1', 1, '12:00', '13:00') $$,
  'DB-SCH-07 a back-to-back interval (12:00 after a 12:00 close) is accepted'
);

select throws_ok(
  $$ insert into public.salon_hours (salon_id, weekday, opens_at, closes_at)
     values ('07000000-0000-4000-8000-0000000000a1', 1, '11:00', '15:00') $$,
  '23P01', null, 'DB-SCH-07 an overlapping interval on the same day is rejected'
);

select lives_ok(
  $$ insert into public.salon_hours (salon_id, weekday, opens_at, closes_at)
     values ('07000000-0000-4000-8000-0000000000a1', 2, '11:00', '15:00') $$,
  'DB-SCH-07 the same interval on another weekday is accepted'
);

select lives_ok(
  $$ insert into public.salon_hours (salon_id, weekday, opens_at, closes_at)
     values ('07000000-0000-4000-8000-0000000000a2', 1, '11:00', '15:00') $$,
  'DB-SCH-07 the same interval in another salon is accepted'
);

select throws_ok(
  $$ update public.salon_hours set closes_at = '15:00'
     where salon_id = '07000000-0000-4000-8000-0000000000a1' and weekday = 1 and opens_at = '12:00' $$,
  '23P01', null, 'DB-SCH-07 an update creating an overlap is rejected'
);

select throws_ok(
  $$ insert into public.salon_hours (salon_id, weekday, opens_at, closes_at)
     values ('07000000-0000-4000-8000-0000000000a1', 0, '09:00', '12:00') $$,
  '23514', null, 'DB-SCH-07 weekday 0 is rejected (ISO weekdays 1–7)'
);

select throws_ok(
  $$ insert into public.salon_hours (salon_id, weekday, opens_at, closes_at)
     values ('07000000-0000-4000-8000-0000000000a1', 8, '09:00', '12:00') $$,
  '23514', null, 'DB-SCH-07 weekday 8 is rejected'
);

-- staff_hours
select throws_ok(
  $$ insert into public.staff_hours (salon_id, staff_id, weekday, starts_at, ends_at)
     values ('07000000-0000-4000-8000-0000000000a1', '07000000-0000-4000-8000-0000000000b1', 3, '10:00', '10:00') $$,
  '23514', null, 'DB-SCH-07 staff ends_at equal to starts_at is rejected'
);

select lives_ok(
  $$ insert into public.staff_hours (salon_id, staff_id, weekday, starts_at, ends_at)
     values ('07000000-0000-4000-8000-0000000000a1', '07000000-0000-4000-8000-0000000000b1', 3, '09:00', '13:00') $$,
  'DB-SCH-07 staff Wednesday shift accepted'
);

select throws_ok(
  $$ insert into public.staff_hours (salon_id, staff_id, weekday, starts_at, ends_at)
     values ('07000000-0000-4000-8000-0000000000a1', '07000000-0000-4000-8000-0000000000b1', 3, '12:00', '14:00') $$,
  '23P01', null, 'DB-SCH-07 overlapping staff hours are rejected'
);

select lives_ok(
  $$ insert into public.staff_hours (salon_id, staff_id, weekday, starts_at, ends_at)
     values ('07000000-0000-4000-8000-0000000000a1', '07000000-0000-4000-8000-0000000000b1', 3, '13:00', '17:00') $$,
  'DB-SCH-07 back-to-back staff hours are accepted'
);

select lives_ok(
  $$ insert into public.staff_hours (salon_id, staff_id, weekday, starts_at, ends_at)
     values ('07000000-0000-4000-8000-0000000000a1', '07000000-0000-4000-8000-0000000000b2', 3, '12:00', '14:00') $$,
  'DB-SCH-07 another staff member may work the same hours'
);

-- availability_exceptions
select throws_ok(
  $$ insert into public.availability_exceptions (salon_id, kind, starts_at, ends_at)
     values ('07000000-0000-4000-8000-0000000000a1', 'closure', '2026-12-01 10:00+00', '2026-12-01 10:00+00') $$,
  '23514', null, 'DB-SCH-07 an exception must end after it starts'
);

select * from finish();
rollback;
