-- DB-STO-01: storage buckets created by migration (salon-public public, private-media private,
-- 5 MiB, JPEG/PNG/WebP) and storage.objects policies (rls-matrix.md §5, phase-2-contracts.md §6):
-- the first path segment decides ownership; salon members read a customer's file only when a
-- media row links it to a booking of their salon; the client reads a history photo only when it
-- is shared with them.
begin;
select plan(34);

insert into auth.users (id, email) values
  ('23000000-0000-4000-8000-000000000001', 'db-sto-01-oa@salonix.test'),
  ('23000000-0000-4000-8000-000000000002', 'db-sto-01-sa@salonix.test'),
  ('23000000-0000-4000-8000-000000000003', 'db-sto-01-ob@salonix.test'),
  ('23000000-0000-4000-8000-000000000004', 'db-sto-01-c@salonix.test'),
  ('23000000-0000-4000-8000-000000000005', 'db-sto-01-x@salonix.test');

insert into public.salons (id, slug, name, audience, city_id, status, published_at) values
  ('23000000-0000-4000-8000-0000000000a1', 'db-sto-01-a', 'DB-STO-01 A', 'unisex', (select id from public.cities where slug = 'rabat'), 'published', now()),
  ('23000000-0000-4000-8000-0000000000a2', 'db-sto-01-b', 'DB-STO-01 B', 'unisex', (select id from public.cities where slug = 'rabat'), 'published', now()),
  ('23000000-0000-4000-8000-0000000000a3', 'db-sto-01-d', 'DB-STO-01 Draft', 'unisex', (select id from public.cities where slug = 'rabat'), 'draft', null);

insert into public.salon_members (salon_id, user_id, role) values
  ('23000000-0000-4000-8000-0000000000a1', '23000000-0000-4000-8000-000000000001', 'owner'),
  ('23000000-0000-4000-8000-0000000000a1', '23000000-0000-4000-8000-000000000002', 'staff'),
  ('23000000-0000-4000-8000-0000000000a2', '23000000-0000-4000-8000-000000000003', 'owner'),
  ('23000000-0000-4000-8000-0000000000a3', '23000000-0000-4000-8000-000000000001', 'owner');

insert into public.staff (id, salon_id, display_name) values
  ('23000000-0000-4000-8000-0000000000b1', '23000000-0000-4000-8000-0000000000a1', 'A1');

insert into public.client_salon_profiles (id, salon_id, customer_id, display_name) values
  ('23000000-0000-4000-8000-0000000000d1', '23000000-0000-4000-8000-0000000000a1', '23000000-0000-4000-8000-000000000004', 'C'),
  ('23000000-0000-4000-8000-0000000000d2', '23000000-0000-4000-8000-0000000000a2', '23000000-0000-4000-8000-000000000005', 'X');

insert into public.bookings (id, salon_id, staff_id, client_profile_id, customer_id, start_at, end_at, blocked_until,
  status, booking_mode, source, total_duration_minutes) values
  ('23000000-0000-4000-8000-0000000000c1', '23000000-0000-4000-8000-0000000000a1', '23000000-0000-4000-8000-0000000000b1',
    '23000000-0000-4000-8000-0000000000d1', '23000000-0000-4000-8000-000000000004', now() + interval '1 day',
    now() + interval '1 day 30 minutes', now() + interval '1 day 30 minutes', 'confirmed', 'automatic', 'marketplace_web', 30);

insert into public.client_service_history (id, salon_id, client_profile_id, notes, shared_with_client) values
  ('23000000-0000-4000-8000-0000000000e1', '23000000-0000-4000-8000-0000000000a1', '23000000-0000-4000-8000-0000000000d1', 'Partagé', true),
  ('23000000-0000-4000-8000-0000000000e2', '23000000-0000-4000-8000-0000000000a1', '23000000-0000-4000-8000-0000000000d1', 'Interne', false);

insert into public.media (bucket, object_path, owner_id, salon_id, purpose, booking_id, client_history_id, mime_type, size_bytes) values
  ('private-media', 'customers/23000000-0000-4000-8000-000000000004/ref.jpg', '23000000-0000-4000-8000-000000000004',
    '23000000-0000-4000-8000-0000000000a1', 'booking_reference', '23000000-0000-4000-8000-0000000000c1', null, 'image/jpeg', 1000),
  ('private-media', 'salons/23000000-0000-4000-8000-0000000000a1/clients/23000000-0000-4000-8000-0000000000d1/h1.jpg',
    '23000000-0000-4000-8000-000000000002', '23000000-0000-4000-8000-0000000000a1', 'client_history', null,
    '23000000-0000-4000-8000-0000000000e1', 'image/jpeg', 1000),
  ('private-media', 'salons/23000000-0000-4000-8000-0000000000a1/clients/23000000-0000-4000-8000-0000000000d1/h2.jpg',
    '23000000-0000-4000-8000-000000000002', '23000000-0000-4000-8000-0000000000a1', 'client_history', null,
    '23000000-0000-4000-8000-0000000000e2', 'image/jpeg', 1000);

create function pg_temp.as_user(p_user text)
returns void
language sql
as $$
  select set_config('request.jwt.claims',
    pg_catalog.json_build_object('sub', '23000000-0000-4000-8000-0000000000' || p_user, 'role', 'authenticated')::text, true);
$$;

-- ---------------------------------------------------------------------------------------------
-- Buckets and policies
-- ---------------------------------------------------------------------------------------------
select results_eq(
  $$ select id::text, public, file_size_limit::bigint, allowed_mime_types::text[] from storage.buckets
     where id in ('salon-public', 'private-media') order by id $$,
  $$ values ('private-media'::text, false, 5242880::bigint, array['image/jpeg', 'image/png', 'image/webp']),
            ('salon-public', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']) $$,
  'DB-STO-01 both buckets exist with their visibility, 5 MiB limit and image types');

select set_eq(
  $$ select policyname::text, cmd::text, roles::text[] from pg_policies
     where schemaname = 'storage' and tablename = 'objects' and policyname like 'salonix_%' $$,
  $$ values ('salonix_salon_public_select', 'SELECT', array['anon', 'authenticated']),
            ('salonix_salon_public_insert', 'INSERT', array['authenticated']),
            ('salonix_salon_public_update', 'UPDATE', array['authenticated']),
            ('salonix_salon_public_delete', 'DELETE', array['authenticated']),
            ('salonix_private_media_select', 'SELECT', array['authenticated']),
            ('salonix_private_media_insert', 'INSERT', array['authenticated']),
            ('salonix_private_media_update', 'UPDATE', array['authenticated']),
            ('salonix_private_media_delete', 'DELETE', array['authenticated']) $$,
  'DB-STO-01 storage.objects has the eight Salonix policies');

-- ---------------------------------------------------------------------------------------------
-- salon-public: {salon_id}/{logo|cover|gallery|staff}/{file}
-- ---------------------------------------------------------------------------------------------
set local role authenticated;
select pg_temp.as_user('01');
select ok(private.storage_salon_public_can_write('23000000-0000-4000-8000-0000000000a1/logo/x.png'),
  'DB-STO-01 owner writes {salon_id}/logo/…');
select ok(private.storage_salon_public_can_write('23000000-0000-4000-8000-0000000000a1/gallery/x.webp'),
  'DB-STO-01 owner writes {salon_id}/gallery/…');
select ok(not private.storage_salon_public_can_write('23000000-0000-4000-8000-0000000000a1/other/x.png'),
  'DB-STO-01 unknown folder refused');
select ok(not private.storage_salon_public_can_write('23000000-0000-4000-8000-0000000000a1/logo'),
  'DB-STO-01 a path without a file name is refused');
select ok(not private.storage_salon_public_can_write('23000000-0000-4000-8000-0000000000a2/logo/x.png'),
  'DB-STO-01 another salon''s folder refused');
select ok(not private.storage_salon_public_can_write('not-a-uuid/logo/x.png'),
  'DB-STO-01 a malformed salon segment is refused without raising');
select ok(private.storage_salon_public_can_read('23000000-0000-4000-8000-0000000000a3/logo/x.png'),
  'DB-STO-01 members read their draft salon''s public files');

select pg_temp.as_user('02');
select ok(not private.storage_salon_public_can_write('23000000-0000-4000-8000-0000000000a1/logo/x.png'),
  'DB-STO-01 a staff member cannot write the salon''s public files');
reset role;

set local role anon;
select set_config('request.jwt.claims', '', true);
select ok(private.storage_salon_public_can_read('23000000-0000-4000-8000-0000000000a1/logo/x.png'),
  'DB-STO-01 anon reads (lists) files of published salons');
select ok(not private.storage_salon_public_can_read('23000000-0000-4000-8000-0000000000a3/logo/x.png'),
  'DB-STO-01 anon does not list files of draft salons');
reset role;

-- ---------------------------------------------------------------------------------------------
-- private-media: customers/{user_id}/{file} and salons/{salon_id}/clients/{client_profile_id}/{file}
-- ---------------------------------------------------------------------------------------------
set local role authenticated;
select pg_temp.as_user('04');
select ok(private.storage_private_media_can_write('customers/23000000-0000-4000-8000-000000000004/x.jpg'),
  'DB-STO-01 a customer writes in their own folder');
select ok(not private.storage_private_media_can_write('customers/23000000-0000-4000-8000-000000000005/x.jpg'),
  'DB-STO-01 a customer cannot write in another customer''s folder');
select ok(not private.storage_private_media_can_write('customers/23000000-0000-4000-8000-000000000004/sub/x.jpg'),
  'DB-STO-01 nested folders are refused');
select ok(private.storage_private_media_can_read('customers/23000000-0000-4000-8000-000000000004/ref.jpg'),
  'DB-STO-01 a customer reads their own files');
select ok(private.storage_private_media_can_read(
    'salons/23000000-0000-4000-8000-0000000000a1/clients/23000000-0000-4000-8000-0000000000d1/h1.jpg'),
  'DB-STO-01 the client reads a history photo shared with them');
select ok(not private.storage_private_media_can_read(
    'salons/23000000-0000-4000-8000-0000000000a1/clients/23000000-0000-4000-8000-0000000000d1/h2.jpg'),
  'DB-STO-01 the client cannot read an unshared history photo');
select ok(not private.storage_private_media_can_write(
    'salons/23000000-0000-4000-8000-0000000000a1/clients/23000000-0000-4000-8000-0000000000d1/x.jpg'),
  'DB-STO-01 the client cannot write in the salon''s client folder');

select pg_temp.as_user('02');
select ok(private.storage_private_media_can_read('customers/23000000-0000-4000-8000-000000000004/ref.jpg'),
  'DB-STO-01 a salon member reads a customer file linked to a booking of the salon');
select ok(not private.storage_private_media_can_read('customers/23000000-0000-4000-8000-000000000004/unlinked.jpg'),
  'DB-STO-01 … but not an unlinked customer file');
select ok(private.storage_private_media_can_write(
    'salons/23000000-0000-4000-8000-0000000000a1/clients/23000000-0000-4000-8000-0000000000d1/x.jpg'),
  'DB-STO-01 a staff member writes under a client profile of the salon');
select ok(not private.storage_private_media_can_write(
    'salons/23000000-0000-4000-8000-0000000000a1/clients/23000000-0000-4000-8000-0000000000d2/x.jpg'),
  'DB-STO-01 … not under another salon''s client profile');
select ok(private.storage_private_media_can_read(
    'salons/23000000-0000-4000-8000-0000000000a1/clients/23000000-0000-4000-8000-0000000000d1/h2.jpg'),
  'DB-STO-01 salon members read every client file of their salon');

select pg_temp.as_user('03');
select ok(not private.storage_private_media_can_read('customers/23000000-0000-4000-8000-000000000004/ref.jpg'),
  'DB-STO-01 another salon''s owner cannot read the customer file');
select ok(not private.storage_private_media_can_read(
    'salons/23000000-0000-4000-8000-0000000000a1/clients/23000000-0000-4000-8000-0000000000d1/h1.jpg'),
  'DB-STO-01 another salon''s owner cannot read salon A''s client files');
select ok(not private.storage_private_media_can_write('salons/not-a-uuid/clients/x/y.jpg'),
  'DB-STO-01 malformed private paths are refused without raising');

-- ---------------------------------------------------------------------------------------------
-- The policies on storage.objects (what Storage runs as the caller's role)
-- ---------------------------------------------------------------------------------------------
select pg_temp.as_user('01');
select lives_ok(
  $$ insert into storage.objects (bucket_id, name, owner_id)
     values ('salon-public', '23000000-0000-4000-8000-0000000000a1/logo/real.png', '23000000-0000-4000-8000-000000000001') $$,
  'DB-STO-01 the owner uploads the salon logo');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name, owner_id)
     values ('salon-public', '23000000-0000-4000-8000-0000000000a2/logo/real.png', '23000000-0000-4000-8000-000000000001') $$,
  '42501', null, 'DB-STO-01 the owner cannot upload into another salon''s folder');

select pg_temp.as_user('04');
select lives_ok(
  $$ insert into storage.objects (bucket_id, name, owner_id)
     values ('private-media', 'customers/23000000-0000-4000-8000-000000000004/real.jpg', '23000000-0000-4000-8000-000000000004') $$,
  'DB-STO-01 a customer uploads into their folder');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name, owner_id)
     values ('private-media', 'customers/23000000-0000-4000-8000-000000000005/real.jpg', '23000000-0000-4000-8000-000000000004') $$,
  '42501', null, 'DB-STO-01 a customer cannot upload into another customer''s folder');
select set_eq(
  $$ select name from storage.objects where bucket_id in ('private-media', 'salon-public') and name like '%real%' $$,
  array['customers/23000000-0000-4000-8000-000000000004/real.jpg', '23000000-0000-4000-8000-0000000000a1/logo/real.png'],
  'DB-STO-01 a customer lists their own private files and public files of published salons');

select pg_temp.as_user('05');
select is_empty(
  $$ select 1 from storage.objects where bucket_id = 'private-media' and name like '%real%' $$,
  'DB-STO-01 another customer sees none of those private files');
reset role;

set local role anon;
select set_config('request.jwt.claims', '', true);
select set_eq(
  $$ select name from storage.objects where name like '%real%' $$,
  array['23000000-0000-4000-8000-0000000000a1/logo/real.png'],
  'DB-STO-01 anon lists only public files of published salons');
reset role;

select * from finish();
rollback;
