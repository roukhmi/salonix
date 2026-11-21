-- DB-SCH-06: composite foreign keys forbid links between two salons (staff ↔ services, staff
-- hours, exceptions, staff logins, neighborhoods) — docs/database/erd.md §2 "Tenancy".
begin;
select plan(12);

insert into auth.users (id, email) values
  ('06000000-0000-4000-8000-000000000001', 'db-sch-06-a@salonix.test'),
  ('06000000-0000-4000-8000-000000000002', 'db-sch-06-b@salonix.test');

insert into public.salons (id, slug, name, audience, city_id) values
  ('06000000-0000-4000-8000-0000000000a1', 'db-sch-06-a', 'DB-SCH-06 A', 'men', (select id from public.cities where slug = 'rabat')),
  ('06000000-0000-4000-8000-0000000000a2', 'db-sch-06-b', 'DB-SCH-06 B', 'women', (select id from public.cities where slug = 'rabat'));

insert into public.salon_members (salon_id, user_id, role) values
  ('06000000-0000-4000-8000-0000000000a1', '06000000-0000-4000-8000-000000000001', 'owner'),
  ('06000000-0000-4000-8000-0000000000a2', '06000000-0000-4000-8000-000000000002', 'owner');

insert into public.staff (id, salon_id, display_name) values
  ('06000000-0000-4000-8000-0000000000b1', '06000000-0000-4000-8000-0000000000a1', 'Staff A'),
  ('06000000-0000-4000-8000-0000000000b2', '06000000-0000-4000-8000-0000000000a2', 'Staff B');

insert into public.services (id, salon_id, name, price_minor, duration_minutes) values
  ('06000000-0000-4000-8000-0000000000c1', '06000000-0000-4000-8000-0000000000a1', 'Coupe A', 5000, 30),
  ('06000000-0000-4000-8000-0000000000c2', '06000000-0000-4000-8000-0000000000a2', 'Coupe B', 6000, 30);

insert into public.neighborhoods (id, city_id, slug, name_fr, name_ar, name_en) values
  ('06000000-0000-4000-8000-0000000000e1', (select id from public.cities where slug = 'fes'),
    'db-sch-06-district', 'Quartier', 'حي', 'District');

select lives_ok(
  $$ insert into public.staff_services (salon_id, staff_id, service_id) values
       ('06000000-0000-4000-8000-0000000000a1', '06000000-0000-4000-8000-0000000000b1', '06000000-0000-4000-8000-0000000000c1') $$,
  'DB-SCH-06 staff and service of the same salon can be linked'
);

select throws_ok(
  $$ insert into public.staff_services (salon_id, staff_id, service_id) values
       ('06000000-0000-4000-8000-0000000000a1', '06000000-0000-4000-8000-0000000000b1', '06000000-0000-4000-8000-0000000000c2') $$,
  '23503', null, 'DB-SCH-06 staff of salon A cannot be linked to a service of salon B'
);

select throws_ok(
  $$ insert into public.staff_services (salon_id, staff_id, service_id) values
       ('06000000-0000-4000-8000-0000000000a2', '06000000-0000-4000-8000-0000000000b1', '06000000-0000-4000-8000-0000000000c2') $$,
  '23503', null, 'DB-SCH-06 a link cannot claim salon B for staff of salon A'
);

select throws_ok(
  $$ update public.staff_services set service_id = '06000000-0000-4000-8000-0000000000c2'
     where staff_id = '06000000-0000-4000-8000-0000000000b1' $$,
  '23503', null, 'DB-SCH-06 an existing link cannot be re-pointed to another salon''s service'
);

select throws_ok(
  $$ insert into public.staff_hours (salon_id, staff_id, weekday, starts_at, ends_at) values
       ('06000000-0000-4000-8000-0000000000a2', '06000000-0000-4000-8000-0000000000b1', 1, '09:00', '12:00') $$,
  '23503', null, 'DB-SCH-06 staff hours cannot attach salon A staff to salon B'
);

select lives_ok(
  $$ insert into public.staff_hours (salon_id, staff_id, weekday, starts_at, ends_at) values
       ('06000000-0000-4000-8000-0000000000a1', '06000000-0000-4000-8000-0000000000b1', 1, '09:00', '12:00') $$,
  'DB-SCH-06 staff hours in the staff member''s own salon are accepted'
);

select throws_ok(
  $$ insert into public.availability_exceptions (salon_id, staff_id, kind, starts_at, ends_at) values
       ('06000000-0000-4000-8000-0000000000a2', '06000000-0000-4000-8000-0000000000b1', 'time_off',
        '2026-12-01 09:00+00', '2026-12-01 18:00+00') $$,
  '23503', null, 'DB-SCH-06 an exception cannot target staff of another salon'
);

select lives_ok(
  $$ insert into public.availability_exceptions (salon_id, staff_id, kind, starts_at, ends_at) values
       ('06000000-0000-4000-8000-0000000000a2', null, 'closure', '2026-12-01 00:00+00', '2026-12-02 00:00+00') $$,
  'DB-SCH-06 a salon-wide exception (no staff) is accepted'
);

select throws_ok(
  $$ insert into public.staff (salon_id, user_id, display_name) values
       ('06000000-0000-4000-8000-0000000000a1', '06000000-0000-4000-8000-000000000002', 'Not a member') $$,
  '23503', null, 'DB-SCH-06 a staff login must be a member of the same salon'
);

select lives_ok(
  $$ insert into public.staff (salon_id, user_id, display_name) values
       ('06000000-0000-4000-8000-0000000000a1', '06000000-0000-4000-8000-000000000001', 'Owner as staff') $$,
  'DB-SCH-06 a member of the salon can be linked as staff'
);

select throws_ok(
  $$ insert into public.salons (slug, name, audience, city_id, neighborhood_id) values
       ('db-sch-06-c', 'DB-SCH-06 C', 'unisex', (select id from public.cities where slug = 'rabat'),
        '06000000-0000-4000-8000-0000000000e1') $$,
  '23503', null, 'DB-SCH-06 a salon cannot use a neighborhood of another city'
);

delete from public.salon_members
where salon_id = '06000000-0000-4000-8000-0000000000a1' and user_id = '06000000-0000-4000-8000-000000000001';

select is(
  (select user_id from public.staff where display_name = 'Owner as staff'),
  null,
  'DB-SCH-06 removing the membership clears the staff login but keeps the staff row'
);

select * from finish();
rollback;
