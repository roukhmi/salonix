-- DB-SCH-10: row-level security of the Phase 2 tables per role (rls-matrix.md §3,
-- phase-2-contracts.md §3): bookings and their children, the salon CRM (client_salon_profiles,
-- client_service_history) and media. Tenancy: salon A never sees salon B's rows.
begin;
select plan(42);

-- OA owner of A · SA staff of A (assigned staff) · OB owner of B · C customer of A · X customer of
-- B · AD platform admin.
insert into auth.users (id, email) values
  ('22000000-0000-4000-8000-000000000001', 'db-sch-10-oa@salonix.test'),
  ('22000000-0000-4000-8000-000000000002', 'db-sch-10-sa@salonix.test'),
  ('22000000-0000-4000-8000-000000000003', 'db-sch-10-ob@salonix.test'),
  ('22000000-0000-4000-8000-000000000004', 'db-sch-10-c@salonix.test'),
  ('22000000-0000-4000-8000-000000000005', 'db-sch-10-x@salonix.test'),
  ('22000000-0000-4000-8000-000000000006', 'db-sch-10-ad@salonix.test');
insert into public.platform_roles (user_id, role) values ('22000000-0000-4000-8000-000000000006', 'admin');

insert into public.salons (id, slug, name, audience, city_id, status, published_at) values
  ('22000000-0000-4000-8000-0000000000a1', 'db-sch-10-a', 'DB-SCH-10 A', 'unisex', (select id from public.cities where slug = 'rabat'), 'published', now()),
  ('22000000-0000-4000-8000-0000000000a2', 'db-sch-10-b', 'DB-SCH-10 B', 'unisex', (select id from public.cities where slug = 'rabat'), 'published', now()),
  ('22000000-0000-4000-8000-0000000000a3', 'db-sch-10-d', 'DB-SCH-10 Draft', 'unisex', (select id from public.cities where slug = 'rabat'), 'draft', null);

insert into public.salon_members (salon_id, user_id, role) values
  ('22000000-0000-4000-8000-0000000000a1', '22000000-0000-4000-8000-000000000001', 'owner'),
  ('22000000-0000-4000-8000-0000000000a1', '22000000-0000-4000-8000-000000000002', 'staff'),
  ('22000000-0000-4000-8000-0000000000a2', '22000000-0000-4000-8000-000000000003', 'owner'),
  ('22000000-0000-4000-8000-0000000000a3', '22000000-0000-4000-8000-000000000001', 'owner');

insert into public.staff (id, salon_id, user_id, display_name) values
  ('22000000-0000-4000-8000-0000000000b1', '22000000-0000-4000-8000-0000000000a1', '22000000-0000-4000-8000-000000000002', 'SA'),
  ('22000000-0000-4000-8000-0000000000b2', '22000000-0000-4000-8000-0000000000a2', null, 'B1');

insert into public.client_salon_profiles (id, salon_id, customer_id, display_name, notes) values
  ('22000000-0000-4000-8000-0000000000d1', '22000000-0000-4000-8000-0000000000a1', '22000000-0000-4000-8000-000000000004', 'C', 'VIP'),
  ('22000000-0000-4000-8000-0000000000d2', '22000000-0000-4000-8000-0000000000a2', '22000000-0000-4000-8000-000000000005', 'X', null);

insert into public.bookings (id, salon_id, staff_id, client_profile_id, customer_id, start_at, end_at, blocked_until,
  status, booking_mode, source, total_duration_minutes) values
  ('22000000-0000-4000-8000-0000000000c1', '22000000-0000-4000-8000-0000000000a1', '22000000-0000-4000-8000-0000000000b1',
    '22000000-0000-4000-8000-0000000000d1', '22000000-0000-4000-8000-000000000004', now() + interval '1 day',
    now() + interval '1 day 30 minutes', now() + interval '1 day 30 minutes', 'confirmed', 'automatic', 'marketplace_web', 30),
  ('22000000-0000-4000-8000-0000000000c2', '22000000-0000-4000-8000-0000000000a2', '22000000-0000-4000-8000-0000000000b2',
    '22000000-0000-4000-8000-0000000000d2', '22000000-0000-4000-8000-000000000005', now() + interval '1 day',
    now() + interval '1 day 30 minutes', now() + interval '1 day 30 minutes', 'confirmed', 'automatic', 'marketplace_web', 30);

insert into public.booking_services (booking_id, position, service_name, price_type, price_minor, duration_minutes) values
  ('22000000-0000-4000-8000-0000000000c1', 1, 'Coupe A', 'fixed', 5000, 30),
  ('22000000-0000-4000-8000-0000000000c2', 1, 'Coupe B', 'fixed', 5000, 30);
insert into public.booking_events (booking_id, from_status, to_status, actor_kind) values
  ('22000000-0000-4000-8000-0000000000c1', null, 'confirmed', 'customer'),
  ('22000000-0000-4000-8000-0000000000c2', null, 'confirmed', 'customer');

insert into public.client_service_history (id, salon_id, client_profile_id, booking_id, staff_id, notes, shared_with_client) values
  ('22000000-0000-4000-8000-0000000000e1', '22000000-0000-4000-8000-0000000000a1', '22000000-0000-4000-8000-0000000000d1',
    '22000000-0000-4000-8000-0000000000c1', '22000000-0000-4000-8000-0000000000b1', 'Dégradé n°1, 3 cm dessus', true),
  ('22000000-0000-4000-8000-0000000000e2', '22000000-0000-4000-8000-0000000000a1', '22000000-0000-4000-8000-0000000000d1',
    null, null, 'Note interne', false);

insert into public.media (id, bucket, object_path, owner_id, salon_id, purpose, booking_id, client_history_id, mime_type, size_bytes) values
  ('22000000-0000-4000-8000-0000000000f1', 'salon-public', '22000000-0000-4000-8000-0000000000a1/logo/logo.png',
    '22000000-0000-4000-8000-000000000001', '22000000-0000-4000-8000-0000000000a1', 'salon_logo', null, null, 'image/png', 1000),
  ('22000000-0000-4000-8000-0000000000f2', 'salon-public', '22000000-0000-4000-8000-0000000000a3/logo/logo.png',
    '22000000-0000-4000-8000-000000000001', '22000000-0000-4000-8000-0000000000a3', 'salon_logo', null, null, 'image/png', 1000),
  ('22000000-0000-4000-8000-0000000000f3', 'private-media', 'customers/22000000-0000-4000-8000-000000000004/ref.jpg',
    '22000000-0000-4000-8000-000000000004', '22000000-0000-4000-8000-0000000000a1', 'booking_reference',
    '22000000-0000-4000-8000-0000000000c1', null, 'image/jpeg', 1000),
  ('22000000-0000-4000-8000-0000000000f4', 'private-media',
    'salons/22000000-0000-4000-8000-0000000000a1/clients/22000000-0000-4000-8000-0000000000d1/h1.jpg',
    '22000000-0000-4000-8000-000000000002', '22000000-0000-4000-8000-0000000000a1', 'client_history', null,
    '22000000-0000-4000-8000-0000000000e1', 'image/jpeg', 1000),
  ('22000000-0000-4000-8000-0000000000f5', 'private-media',
    'salons/22000000-0000-4000-8000-0000000000a1/clients/22000000-0000-4000-8000-0000000000d1/h2.jpg',
    '22000000-0000-4000-8000-000000000002', '22000000-0000-4000-8000-0000000000a1', 'client_history', null,
    '22000000-0000-4000-8000-0000000000e2', 'image/jpeg', 1000);

create function pg_temp.as_user(p_user text)
returns void
language sql
as $$
  select set_config('request.jwt.claims',
    pg_catalog.json_build_object('sub', '22000000-0000-4000-8000-0000000000' || p_user, 'role', 'authenticated')::text, true);
$$;

set local role authenticated;

-- ---------------------------------------------------------------------------------------------
-- bookings, booking_services, booking_events
-- ---------------------------------------------------------------------------------------------
select pg_temp.as_user('04');
select set_eq($$ select right(id::text, 2) from public.bookings $$, array['c1'],
  'DB-SCH-10 a customer sees only their own bookings');
select set_eq($$ select service_name from public.booking_services $$, array['Coupe A'],
  'DB-SCH-10 a customer sees the services of their own bookings only');

select pg_temp.as_user('05');
select set_eq($$ select right(booking_id::text, 2) from public.booking_events $$, array['c2'],
  'DB-SCH-10 another customer sees only the events of their own bookings');

select pg_temp.as_user('02');
select set_eq($$ select right(id::text, 2) from public.bookings $$, array['c1'],
  'DB-SCH-10 a staff member sees the bookings of their salon, not another salon''s');

select pg_temp.as_user('03');
select set_eq($$ select right(id::text, 2) from public.bookings $$, array['c2'],
  'DB-SCH-10 the owner of salon B sees only salon B''s bookings');

select pg_temp.as_user('06');
select set_eq($$ select right(id::text, 2) from public.bookings where id::text like '22000000%' $$, array['c1', 'c2'],
  'DB-SCH-10 a platform admin sees every booking');

-- ---------------------------------------------------------------------------------------------
-- client_salon_profiles (salon CRM)
-- ---------------------------------------------------------------------------------------------
select pg_temp.as_user('04');
select is_empty($$ select 1 from public.client_salon_profiles $$,
  'DB-SCH-10 a customer does not see the salon''s CRM record about them');

select pg_temp.as_user('02');
select set_eq($$ select right(id::text, 2) from public.client_salon_profiles $$, array['d1'],
  'DB-SCH-10 a staff member sees the client profiles of their salon only');

select lives_ok(
  $$ update public.client_salon_profiles set notes = 'Préfère le matin', preferences = '{"drink": "thé"}'
     where id = '22000000-0000-4000-8000-0000000000d1' $$,
  'DB-SCH-10 a staff member updates notes and preferences');

select throws_ok(
  $$ update public.client_salon_profiles set customer_id = '22000000-0000-4000-8000-000000000005'
     where id = '22000000-0000-4000-8000-0000000000d1' $$,
  '42501', null, 'DB-SCH-10 customer_id is not updatable');

select throws_ok(
  $$ update public.client_salon_profiles set first_visit_at = now() where id = '22000000-0000-4000-8000-0000000000d1' $$,
  '42501', null, 'DB-SCH-10 visit dates are not updatable (set by transition_booking)');

select throws_ok(
  $$ insert into public.client_salon_profiles (salon_id, display_name) values ('22000000-0000-4000-8000-0000000000a1', 'New') $$,
  '42501', null, 'DB-SCH-10 client profiles are created by the booking RPCs only');

select pg_temp.as_user('03');
update public.client_salon_profiles set notes = 'Hacked' where id = '22000000-0000-4000-8000-0000000000d1';
select pg_temp.as_user('04');
update public.client_salon_profiles set notes = 'Hacked' where id = '22000000-0000-4000-8000-0000000000d1';
reset role;
select results_eq(
  $$ select notes, preferences from public.client_salon_profiles where id = '22000000-0000-4000-8000-0000000000d1' $$,
  $$ values ('Préfère le matin'::text, '{"drink": "thé"}'::jsonb) $$,
  'DB-SCH-10 another salon''s owner and the customer cannot change the CRM record');
set local role authenticated;

-- ---------------------------------------------------------------------------------------------
-- client_service_history
-- ---------------------------------------------------------------------------------------------
select pg_temp.as_user('04');
select set_eq($$ select right(id::text, 2) from public.client_service_history $$, array['e1'],
  'DB-SCH-10 the client sees only the history entries shared with them');

select pg_temp.as_user('05');
select is_empty($$ select 1 from public.client_service_history $$,
  'DB-SCH-10 other customers see no history');

select pg_temp.as_user('02');
select set_eq($$ select right(id::text, 2) from public.client_service_history $$, array['e1', 'e2'],
  'DB-SCH-10 salon members see all of their salon''s history');

select lives_ok(
  $$ insert into public.client_service_history (salon_id, client_profile_id, booking_id, staff_id, notes, shared_with_client)
     values ('22000000-0000-4000-8000-0000000000a1', '22000000-0000-4000-8000-0000000000d1',
       '22000000-0000-4000-8000-0000000000c1', '22000000-0000-4000-8000-0000000000b1', 'Coloration', false) $$,
  'DB-SCH-10 a staff member adds a history entry linked to the client''s booking');

select throws_ok(
  $$ insert into public.client_service_history (salon_id, client_profile_id, booking_id, notes)
     values ('22000000-0000-4000-8000-0000000000a1', '22000000-0000-4000-8000-0000000000d1',
       '22000000-0000-4000-8000-0000000000c2', 'Mauvais lien') $$,
  '42501', null, 'DB-SCH-10 a history entry cannot link another client''s or salon''s booking');

select throws_ok(
  $$ update public.client_service_history set booking_id = null where id = '22000000-0000-4000-8000-0000000000e1' $$,
  '42501', null, 'DB-SCH-10 only notes and shared_with_client are updatable');

select lives_ok(
  $$ update public.client_service_history set notes = 'Note interne (modifiée)' where id = '22000000-0000-4000-8000-0000000000e2' $$,
  'DB-SCH-10 a staff member edits a history note');

delete from public.client_service_history where id = '22000000-0000-4000-8000-0000000000e2';
reset role;
select is((select count(*)::integer from public.client_service_history where id = '22000000-0000-4000-8000-0000000000e2'), 1,
  'DB-SCH-10 a staff member cannot delete history (owner/manager only)');
set local role authenticated;

select pg_temp.as_user('03');
select throws_ok(
  $$ insert into public.client_service_history (salon_id, client_profile_id, notes)
     values ('22000000-0000-4000-8000-0000000000a1', '22000000-0000-4000-8000-0000000000d1', 'Intrus') $$,
  '42501', null, 'DB-SCH-10 another salon''s owner cannot write salon A''s history');

select pg_temp.as_user('04');
select throws_ok(
  $$ insert into public.client_service_history (salon_id, client_profile_id, notes)
     values ('22000000-0000-4000-8000-0000000000a1', '22000000-0000-4000-8000-0000000000d1', 'Client') $$,
  '42501', null, 'DB-SCH-10 a customer cannot write history');

select pg_temp.as_user('01');
select lives_ok(
  $$ delete from public.client_service_history where id = '22000000-0000-4000-8000-0000000000e2' $$,
  'DB-SCH-10 the owner deletes a history entry');
reset role;
select results_eq(
  $$ select count(*)::integer, min(right(created_by::text, 2)) from public.client_service_history
     where salon_id = '22000000-0000-4000-8000-0000000000a1' and notes = 'Coloration' $$,
  $$ values (1, '02'::text) $$,
  'DB-SCH-10 created_by defaults to the author');
select is((select count(*)::integer from public.client_service_history where id = '22000000-0000-4000-8000-0000000000e2'), 0,
  'DB-SCH-10 (deleted by the owner)');
set local role authenticated;

-- ---------------------------------------------------------------------------------------------
-- media
-- ---------------------------------------------------------------------------------------------
reset role;
set local role anon;
select set_eq($$ select right(id::text, 2) from public.media $$, array['f1'],
  'DB-SCH-10 anon sees only public-purpose media of published salons');
reset role;
set local role authenticated;

select pg_temp.as_user('04');
select set_eq($$ select right(id::text, 2) from public.media $$, array['f1', 'f3', 'f4'],
  'DB-SCH-10 a customer sees public media, their uploads and history photos shared with them');

select pg_temp.as_user('02');
select set_eq($$ select right(id::text, 2) from public.media $$, array['f1', 'f3', 'f4', 'f5'],
  'DB-SCH-10 a staff member sees salon media, reference photos of the salon''s bookings and history photos');

select pg_temp.as_user('03');
select set_eq($$ select right(id::text, 2) from public.media $$, array['f1'],
  'DB-SCH-10 another salon''s owner sees only public media');

select pg_temp.as_user('04');
select lives_ok(
  $$ insert into public.media (bucket, object_path, salon_id, purpose, booking_id, mime_type, size_bytes)
     values ('private-media', 'customers/22000000-0000-4000-8000-000000000004/new.jpg', '22000000-0000-4000-8000-0000000000a1',
       'booking_reference', '22000000-0000-4000-8000-0000000000c1', 'image/jpeg', 2048) $$,
  'DB-SCH-10 a customer attaches a reference photo to their booking (own folder)');

select throws_ok(
  $$ insert into public.media (bucket, object_path, purpose, booking_id, mime_type, size_bytes)
     values ('private-media', 'customers/22000000-0000-4000-8000-000000000004/other.jpg', 'booking_reference',
       '22000000-0000-4000-8000-0000000000c2', 'image/jpeg', 2048) $$,
  '42501', null, 'DB-SCH-10 a reference photo cannot be attached to someone else''s booking');

select throws_ok(
  $$ insert into public.media (bucket, object_path, purpose, booking_id, mime_type, size_bytes)
     values ('private-media', 'customers/22000000-0000-4000-8000-000000000005/x.jpg', 'booking_reference',
       '22000000-0000-4000-8000-0000000000c1', 'image/jpeg', 2048) $$,
  '42501', null, 'DB-SCH-10 a customer cannot register a file in another customer''s folder');

select throws_ok(
  $$ insert into public.media (bucket, object_path, purpose, mime_type, size_bytes)
     values ('private-media', 'customers/22000000-0000-4000-8000-000000000004/a.gif', 'profile_avatar', 'image/gif', 2048) $$,
  '23514', null, 'DB-SCH-10 only JPEG, PNG and WebP are accepted');

select pg_temp.as_user('01');
select lives_ok(
  $$ insert into public.media (bucket, object_path, salon_id, purpose, mime_type, size_bytes, width, height)
     values ('salon-public', '22000000-0000-4000-8000-0000000000a1/gallery/g1.webp', '22000000-0000-4000-8000-0000000000a1',
       'salon_gallery', 'image/webp', 4096, 1200, 800) $$,
  'DB-SCH-10 the owner adds a gallery picture');

select throws_ok(
  $$ insert into public.media (bucket, object_path, salon_id, purpose, mime_type, size_bytes)
     values ('salon-public', '22000000-0000-4000-8000-0000000000a1/cover/l.png', '22000000-0000-4000-8000-0000000000a1',
       'salon_logo', 'image/png', 4096) $$,
  '42501', null, 'DB-SCH-10 the path folder must match the purpose (logo ≠ cover)');

select throws_ok(
  $$ insert into public.media (bucket, object_path, salon_id, purpose, mime_type, size_bytes)
     values ('salon-public', '22000000-0000-4000-8000-0000000000a2/logo/l.png', '22000000-0000-4000-8000-0000000000a2',
       'salon_logo', 'image/png', 4096) $$,
  '42501', null, 'DB-SCH-10 an owner cannot add media to another salon');

select pg_temp.as_user('02');
select throws_ok(
  $$ insert into public.media (bucket, object_path, salon_id, purpose, mime_type, size_bytes)
     values ('salon-public', '22000000-0000-4000-8000-0000000000a1/logo/s.png', '22000000-0000-4000-8000-0000000000a1',
       'salon_logo', 'image/png', 4096) $$,
  '42501', null, 'DB-SCH-10 a staff member cannot change the salon''s public media');

select lives_ok(
  $$ insert into public.media (bucket, object_path, salon_id, purpose, client_history_id, mime_type, size_bytes)
     values ('private-media', 'salons/22000000-0000-4000-8000-0000000000a1/clients/22000000-0000-4000-8000-0000000000d1/h3.jpg',
       '22000000-0000-4000-8000-0000000000a1', 'client_history', '22000000-0000-4000-8000-0000000000e1', 'image/jpeg', 4096) $$,
  'DB-SCH-10 a staff member adds a client-history photo');

select throws_ok(
  $$ insert into public.media (bucket, object_path, salon_id, purpose, mime_type, size_bytes)
     values ('private-media', 'salons/22000000-0000-4000-8000-0000000000a1/clients/22000000-0000-4000-8000-0000000000d2/h.jpg',
       '22000000-0000-4000-8000-0000000000a1', 'client_history', 'image/jpeg', 4096) $$,
  '42501', null, 'DB-SCH-10 a client-history photo must belong to a client profile of the salon');

select pg_temp.as_user('01');
delete from public.media where id = '22000000-0000-4000-8000-0000000000f3';
reset role;
select is((select count(*)::integer from public.media where id = '22000000-0000-4000-8000-0000000000f3'), 1,
  'DB-SCH-10 the owner cannot delete a customer''s reference photo');
set local role authenticated;

select pg_temp.as_user('04');
delete from public.media where id = '22000000-0000-4000-8000-0000000000f3';
reset role;
select is((select count(*)::integer from public.media where id = '22000000-0000-4000-8000-0000000000f3'), 0,
  'DB-SCH-10 the customer deletes their own upload');

select * from finish();
rollback;
