-- DB-SCH-08: owners/managers update only the salon profile columns (rls-matrix.md footnote ¹);
-- protected columns (is_verified, status, slug, timezone, …, and since Phase 3 rating_avg,
-- rating_count, search_name) are denied by column grants.
begin;
select plan(23);

-- O = owner, M = manager, S = staff member, V = unrelated user.
insert into auth.users (id, email) values
  ('08000000-0000-4000-8000-000000000001', 'db-sch-08-owner@salonix.test'),
  ('08000000-0000-4000-8000-000000000002', 'db-sch-08-manager@salonix.test'),
  ('08000000-0000-4000-8000-000000000003', 'db-sch-08-staff@salonix.test'),
  ('08000000-0000-4000-8000-000000000004', 'db-sch-08-visitor@salonix.test');

insert into public.salons (id, slug, name, audience, city_id, description, created_by) values
  ('08000000-0000-4000-8000-0000000000a1', 'db-sch-08-salon', 'DB-SCH-08 Salon', 'unisex',
    (select id from public.cities where slug = 'casablanca'), 'Original', '08000000-0000-4000-8000-000000000001');

insert into public.salon_members (salon_id, user_id, role) values
  ('08000000-0000-4000-8000-0000000000a1', '08000000-0000-4000-8000-000000000001', 'owner'),
  ('08000000-0000-4000-8000-0000000000a1', '08000000-0000-4000-8000-000000000002', 'manager'),
  ('08000000-0000-4000-8000-0000000000a1', '08000000-0000-4000-8000-000000000003', 'staff');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "08000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);

select throws_ok(
  $$ update public.salons set is_verified = true where id = '08000000-0000-4000-8000-0000000000a1' $$,
  '42501', null, 'DB-SCH-08 owner cannot set is_verified'
);
select throws_ok(
  $$ update public.salons set verified_at = now() where id = '08000000-0000-4000-8000-0000000000a1' $$,
  '42501', null, 'DB-SCH-08 owner cannot set verified_at'
);
select throws_ok(
  $$ update public.salons set status = 'published' where id = '08000000-0000-4000-8000-0000000000a1' $$,
  '42501', null, 'DB-SCH-08 owner cannot change status directly'
);
select throws_ok(
  $$ update public.salons set published_at = now() where id = '08000000-0000-4000-8000-0000000000a1' $$,
  '42501', null, 'DB-SCH-08 owner cannot set published_at'
);
select throws_ok(
  $$ update public.salons set suspended_at = null, suspension_reason = null where id = '08000000-0000-4000-8000-0000000000a1' $$,
  '42501', null, 'DB-SCH-08 owner cannot change suspension columns'
);
select throws_ok(
  $$ update public.salons set slug = 'my-slug' where id = '08000000-0000-4000-8000-0000000000a1' $$,
  '42501', null, 'DB-SCH-08 owner cannot change the slug'
);
select throws_ok(
  $$ update public.salons set timezone = 'Europe/Paris' where id = '08000000-0000-4000-8000-0000000000a1' $$,
  '42501', null, 'DB-SCH-08 owner cannot change the timezone'
);
select throws_ok(
  $$ update public.salons set created_by = '08000000-0000-4000-8000-000000000004' where id = '08000000-0000-4000-8000-0000000000a1' $$,
  '42501', null, 'DB-SCH-08 owner cannot change created_by'
);
select throws_ok(
  $$ update public.salons set deleted_at = now() where id = '08000000-0000-4000-8000-0000000000a1' $$,
  '42501', null, 'DB-SCH-08 owner cannot soft-delete directly'
);
select throws_ok(
  $$ delete from public.salons where id = '08000000-0000-4000-8000-0000000000a1' $$,
  '42501', null, 'DB-SCH-08 owner cannot delete the salon row'
);

select lives_ok(
  $$ update public.salons
     set description = 'Nouvelle description', booking_mode = 'automatic', slot_interval_minutes = 30,
         phone = '+212522000000'
     where id = '08000000-0000-4000-8000-0000000000a1' $$,
  'DB-SCH-08 owner updates profile columns (description, booking mode, slot interval, phone)'
);

select results_eq(
  $$ select description, booking_mode::text, slot_interval_minutes::integer
     from public.salons where id = '08000000-0000-4000-8000-0000000000a1' $$,
  $$ values ('Nouvelle description'::text, 'automatic'::text, 30) $$,
  'DB-SCH-08 the owner''s changes are stored'
);

select throws_ok(
  $$ update public.salons set slot_interval_minutes = 7 where id = '08000000-0000-4000-8000-0000000000a1' $$,
  '23514', null, 'DB-SCH-08 profile columns keep their check constraints'
);

-- Phase 3: the rating aggregate and the search key are trigger-maintained, never client-written.
select throws_ok(
  $$ update public.salons set rating_avg = 5, rating_count = 1 where id = '08000000-0000-4000-8000-0000000000a1' $$,
  '42501', null, 'DB-SCH-08 owner cannot set rating_avg / rating_count'
);
select throws_ok(
  $$ update public.salons set search_name = 'x' where id = '08000000-0000-4000-8000-0000000000a1' $$,
  '42501', null, 'DB-SCH-08 owner cannot set search_name'
);
select lives_ok(
  $$ update public.salons set name = '  Ça  Coiffe Élégance' where id = '08000000-0000-4000-8000-0000000000a1' $$,
  'DB-SCH-08 owner renames the salon'
);
select is(
  (select search_name from public.salons where id = '08000000-0000-4000-8000-0000000000a1'),
  'ca coiffe elegance',
  'DB-SCH-08 renaming refreshes search_name (trigger: lower case, accents removed, spaces collapsed)'
);

-- Manager: same column set.
select set_config('request.jwt.claims', '{"sub": "08000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
select lives_ok(
  $$ update public.salons set description = 'Par le manager' where id = '08000000-0000-4000-8000-0000000000a1' $$,
  'DB-SCH-08 manager updates the description'
);
select throws_ok(
  $$ update public.salons set is_verified = true where id = '08000000-0000-4000-8000-0000000000a1' $$,
  '42501', null, 'DB-SCH-08 manager cannot set is_verified'
);

-- Staff role and unrelated users: the update matches no row.
select set_config('request.jwt.claims', '{"sub": "08000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
select is_empty(
  $$ update public.salons set description = 'Par le staff' where id = '08000000-0000-4000-8000-0000000000a1' returning id $$,
  'DB-SCH-08 a staff member cannot update the salon (0 rows)'
);

select set_config('request.jwt.claims', '{"sub": "08000000-0000-4000-8000-000000000004", "role": "authenticated"}', true);
select is_empty(
  $$ update public.salons set description = 'Piraté' where id = '08000000-0000-4000-8000-0000000000a1' returning id $$,
  'DB-SCH-08 an unrelated user cannot update the salon (0 rows)'
);

reset role;
select set_config('request.jwt.claims', '', true);

select results_eq(
  $$ select description, is_verified, status::text, slug, timezone
     from public.salons where id = '08000000-0000-4000-8000-0000000000a1' $$,
  $$ values ('Par le manager'::text, false, 'draft'::text, 'db-sch-08-salon'::text, 'Africa/Casablanca'::text) $$,
  'DB-SCH-08 protected columns are unchanged and only owner/manager edits were applied'
);

select throws_ok(
  $$ update public.salons set timezone = 'Mars/Olympus_Mons' where id = '08000000-0000-4000-8000-0000000000a1' $$,
  '22023', 'INVALID_TIMEZONE', 'DB-SCH-08 the timezone trigger rejects unknown IANA names'
);

select * from finish();
rollback;
