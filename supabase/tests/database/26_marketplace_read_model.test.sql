-- DB-MKT-01 (part 1): marketplace read model — RPC privileges, no leak of staff.user_id /
-- media.owner_id / customer ids, search_salons (filters, INVALID_FILTER, order, pagination,
-- total_count, case/accent-insensitive name search with literal wildcards) and get_salon_page
-- (shape, listed services, staff, hours, gallery, latest 10 published reviews, draft preview for
-- owners/managers only). docs/database/phase-3-contracts.md §1.1–1.2 and §3.
begin;
select plan(60);

-- O owner (S1–S7, SD, SS, SX) · M manager of S7 and SD · T staff member of S7 and SD (staff row
-- with a login in S7) · C customer · N anonymous sign-in.
insert into auth.users (id, email, raw_user_meta_data, is_anonymous) values
  ('26000000-0000-4000-8000-000000000001', 'db-mkt-01-o@salonix.test', '{"full_name": "Owner"}', false),
  ('26000000-0000-4000-8000-000000000002', 'db-mkt-01-m@salonix.test', '{"full_name": "Manager"}', false),
  ('26000000-0000-4000-8000-000000000003', 'db-mkt-01-t@salonix.test', '{"full_name": "Staff T"}', false),
  ('26000000-0000-4000-8000-000000000004', 'db-mkt-01-c@salonix.test', '{"full_name": "Client Test"}', false),
  ('26000000-0000-4000-8000-000000000005', null, '{}', true);

insert into public.neighborhoods (id, city_id, slug, name_ar, name_fr, name_en) values
  ('26000000-0000-4000-8000-0000000000e1', (select id from public.cities where slug = 'casablanca'),
    'db-mkt-01-casa', 'حي', 'Quartier Casa', 'Casa district'),
  ('26000000-0000-4000-8000-0000000000e2', (select id from public.cities where slug = 'rabat'),
    'db-mkt-01-rabat', 'حي', 'Quartier Rabat', 'Rabat district');

-- Search fixtures (all named "DB-MKT-01 …"): expected order for the token query
-- S2 (verified) · S6 (4.80/25, newest) · S4 (4.80/25) · S3 (4.80/10) · S5 (4.50/3) · S1 (no rating).
insert into public.salons (id, slug, name, audience, city_id, neighborhood_id, status, published_at,
  is_verified, rating_avg, rating_count, suspended_at, deleted_at, booking_mode) values
  ('26000000-0000-4000-8000-0000000000a1', 'db-mkt-01-s1', 'DB-MKT-01 Élodie Coiffure', 'women',
    (select id from public.cities where slug = 'casablanca'), '26000000-0000-4000-8000-0000000000e1',
    'published', now() - interval '3 days', false, null, 0, null, null, 'manual'),
  ('26000000-0000-4000-8000-0000000000a2', 'db-mkt-01-s2', 'DB-MKT-01 Barbier Atlas', 'men',
    (select id from public.cities where slug = 'casablanca'), null,
    'published', now() - interval '3 days', true, null, 0, null, null, 'manual'),
  ('26000000-0000-4000-8000-0000000000a3', 'db-mkt-01-s3', 'DB-MKT-01 Spa Œuvre', 'unisex',
    (select id from public.cities where slug = 'rabat'), null,
    'published', now(), false, 4.80, 10, null, null, 'manual'),
  ('26000000-0000-4000-8000-0000000000a4', 'db-mkt-01-s4', 'DB-MKT-01 Studio 100% naturel', 'unisex',
    (select id from public.cities where slug = 'rabat'), null,
    'published', now() - interval '1 day', false, 4.80, 25, null, null, 'manual'),
  ('26000000-0000-4000-8000-0000000000a5', 'db-mkt-01-s5', 'DB-MKT-01 صالون أمل', 'women',
    (select id from public.cities where slug = 'fes'), null,
    'published', now(), false, 4.50, 3, null, null, 'manual'),
  ('26000000-0000-4000-8000-0000000000a6', 'db-mkt-01-s6', 'DB-MKT-01 Hair Plus', 'unisex',
    (select id from public.cities where slug = 'fes'), null,
    'published', now(), false, 4.80, 25, null, null, 'manual'),
  ('26000000-0000-4000-8000-0000000000a7', 'db-mkt-01-page', 'Salon Page Test', 'unisex',
    (select id from public.cities where slug = 'marrakech'), null,
    'published', now(), false, null, 0, null, null, 'manual'),
  ('26000000-0000-4000-8000-0000000000d1', 'db-mkt-01-draft', 'DB-MKT-01 Brouillon', 'unisex',
    (select id from public.cities where slug = 'casablanca'), null,
    'draft', null, false, null, 0, null, null, 'automatic'),
  ('26000000-0000-4000-8000-0000000000d2', 'db-mkt-01-suspended', 'DB-MKT-01 Suspendu', 'unisex',
    (select id from public.cities where slug = 'casablanca'), null,
    'suspended', now(), false, null, 0, now(), null, 'manual'),
  ('26000000-0000-4000-8000-0000000000d3', 'db-mkt-01-deleted', 'DB-MKT-01 Supprimé', 'unisex',
    (select id from public.cities where slug = 'casablanca'), null,
    'published', now(), false, null, 0, null, now(), 'manual');

insert into public.salon_members (salon_id, user_id, role)
select s.id, '26000000-0000-4000-8000-000000000001', 'owner'
from public.salons s where s.slug like 'db-mkt-01-%';
insert into public.salon_members (salon_id, user_id, role) values
  ('26000000-0000-4000-8000-0000000000a7', '26000000-0000-4000-8000-000000000002', 'manager'),
  ('26000000-0000-4000-8000-0000000000a7', '26000000-0000-4000-8000-000000000003', 'staff'),
  ('26000000-0000-4000-8000-0000000000d1', '26000000-0000-4000-8000-000000000002', 'manager'),
  ('26000000-0000-4000-8000-0000000000d1', '26000000-0000-4000-8000-000000000003', 'staff');

insert into public.salon_category_links (salon_id, category_id)
select v.salon::uuid, sc.id
from (values
  ('26000000-0000-4000-8000-0000000000a1', 'hair-salon'),
  ('26000000-0000-4000-8000-0000000000a2', 'barbershop'),
  ('26000000-0000-4000-8000-0000000000a3', 'makeup-studio'),
  ('26000000-0000-4000-8000-0000000000a4', 'nail-salon'),
  ('26000000-0000-4000-8000-0000000000a5', 'beauty-institute'),
  ('26000000-0000-4000-8000-0000000000a6', 'hair-salon'),
  ('26000000-0000-4000-8000-0000000000a7', 'beauty-institute'),
  ('26000000-0000-4000-8000-0000000000a7', 'hair-salon')
) as v (salon, slug)
join public.salon_categories sc on sc.slug = v.slug;

-- Service-category filter: S1 has a listed haircut service; S6's haircut service is inactive; S3's
-- is only performed by an inactive staff member; S2 offers beard only.
insert into public.staff (id, salon_id, user_id, display_name, bio, is_active, is_bookable, sort_order, deleted_at) values
  ('26000000-0000-4000-8000-0000000000b1', '26000000-0000-4000-8000-0000000000a1', null, 'S1 staff', null, true, true, 0, null),
  ('26000000-0000-4000-8000-0000000000b2', '26000000-0000-4000-8000-0000000000a2', null, 'S2 staff', null, true, true, 0, null),
  ('26000000-0000-4000-8000-0000000000b3', '26000000-0000-4000-8000-0000000000a3', null, 'S3 inactive', null, false, true, 0, null),
  ('26000000-0000-4000-8000-0000000000b6', '26000000-0000-4000-8000-0000000000a6', null, 'S6 staff', null, true, true, 0, null),
  -- page salon S7: pc (sort 0), pa (sort 1, login T), pb inactive, pd not bookable, pe deleted
  ('26000000-0000-4000-8000-0000000000c3', '26000000-0000-4000-8000-0000000000a7', null, 'Chair 1', null, true, true, 0, null),
  ('26000000-0000-4000-8000-0000000000c1', '26000000-0000-4000-8000-0000000000a7', '26000000-0000-4000-8000-000000000003', 'Amina', 'Coloriste', true, true, 1, null),
  ('26000000-0000-4000-8000-0000000000c2', '26000000-0000-4000-8000-0000000000a7', null, 'Inactive', null, false, true, 2, null),
  ('26000000-0000-4000-8000-0000000000c4', '26000000-0000-4000-8000-0000000000a7', null, 'Not bookable', null, true, false, 3, null),
  ('26000000-0000-4000-8000-0000000000c5', '26000000-0000-4000-8000-0000000000a7', null, 'Deleted', null, true, true, 4, now());

insert into public.services (id, salon_id, category_id, name, price_type, price_minor, duration_minutes,
  booking_mode_override, is_active, sort_order, deleted_at) values
  ('26000000-0000-4000-8000-0000000000f1', '26000000-0000-4000-8000-0000000000a1',
    (select id from public.service_categories where slug = 'haircut'), 'Coupe', 'fixed', 9000, 30, null, true, 0, null),
  ('26000000-0000-4000-8000-0000000000f2', '26000000-0000-4000-8000-0000000000a2',
    (select id from public.service_categories where slug = 'beard'), 'Barbe', 'fixed', 4000, 30, null, true, 0, null),
  ('26000000-0000-4000-8000-0000000000f3', '26000000-0000-4000-8000-0000000000a3',
    (select id from public.service_categories where slug = 'haircut'), 'Coupe', 'fixed', 9000, 30, null, true, 0, null),
  ('26000000-0000-4000-8000-0000000000f6', '26000000-0000-4000-8000-0000000000a6',
    (select id from public.service_categories where slug = 'haircut'), 'Coupe', 'fixed', 9000, 30, null, false, 0, null),
  -- page salon S7 (manual): expected listed order p3, p2, p1
  ('26000000-0000-4000-8000-0000000000e3', '26000000-0000-4000-8000-0000000000a7', null,
    'Abonnement', 'on_request', null, 60, null, true, 1, null),
  ('26000000-0000-4000-8000-0000000000e4', '26000000-0000-4000-8000-0000000000a7',
    (select id from public.service_categories where slug = 'haircut'), 'Coupe', 'starting_at', 8000, 30, 'automatic', true, 1, null),
  ('26000000-0000-4000-8000-0000000000e5', '26000000-0000-4000-8000-0000000000a7',
    (select id from public.service_categories where slug = 'blow-dry'), 'Brushing', 'fixed', 6000, 45, null, true, 2, null),
  ('26000000-0000-4000-8000-0000000000e6', '26000000-0000-4000-8000-0000000000a7', null, 'Inactive', 'fixed', 100, 30, null, false, 0, null),
  ('26000000-0000-4000-8000-0000000000e7', '26000000-0000-4000-8000-0000000000a7', null, 'Deleted', 'fixed', 100, 30, null, true, 0, now()),
  ('26000000-0000-4000-8000-0000000000e8', '26000000-0000-4000-8000-0000000000a7', null, 'Inactive staff only', 'fixed', 100, 30, null, true, 0, null),
  ('26000000-0000-4000-8000-0000000000e9', '26000000-0000-4000-8000-0000000000a7', null, 'Unassigned', 'fixed', 100, 30, null, true, 0, null);

insert into public.staff_services (salon_id, staff_id, service_id) values
  ('26000000-0000-4000-8000-0000000000a1', '26000000-0000-4000-8000-0000000000b1', '26000000-0000-4000-8000-0000000000f1'),
  ('26000000-0000-4000-8000-0000000000a2', '26000000-0000-4000-8000-0000000000b2', '26000000-0000-4000-8000-0000000000f2'),
  ('26000000-0000-4000-8000-0000000000a3', '26000000-0000-4000-8000-0000000000b3', '26000000-0000-4000-8000-0000000000f3'),
  ('26000000-0000-4000-8000-0000000000a6', '26000000-0000-4000-8000-0000000000b6', '26000000-0000-4000-8000-0000000000f6'),
  ('26000000-0000-4000-8000-0000000000a7', '26000000-0000-4000-8000-0000000000c3', '26000000-0000-4000-8000-0000000000e3'),
  ('26000000-0000-4000-8000-0000000000a7', '26000000-0000-4000-8000-0000000000c1', '26000000-0000-4000-8000-0000000000e4'),
  ('26000000-0000-4000-8000-0000000000a7', '26000000-0000-4000-8000-0000000000c3', '26000000-0000-4000-8000-0000000000e4'),
  ('26000000-0000-4000-8000-0000000000a7', '26000000-0000-4000-8000-0000000000c1', '26000000-0000-4000-8000-0000000000e5'),
  ('26000000-0000-4000-8000-0000000000a7', '26000000-0000-4000-8000-0000000000c2', '26000000-0000-4000-8000-0000000000e5'),
  ('26000000-0000-4000-8000-0000000000a7', '26000000-0000-4000-8000-0000000000c1', '26000000-0000-4000-8000-0000000000e6'),
  ('26000000-0000-4000-8000-0000000000a7', '26000000-0000-4000-8000-0000000000c1', '26000000-0000-4000-8000-0000000000e7'),
  ('26000000-0000-4000-8000-0000000000a7', '26000000-0000-4000-8000-0000000000c2', '26000000-0000-4000-8000-0000000000e8');

insert into public.salon_hours (salon_id, weekday, opens_at, closes_at) values
  ('26000000-0000-4000-8000-0000000000a7', 2, '14:00', '19:00'),
  ('26000000-0000-4000-8000-0000000000a7', 2, '09:00', '12:30'),
  ('26000000-0000-4000-8000-0000000000a7', 1, '09:00', '18:00');

insert into public.media (bucket, object_path, owner_id, salon_id, purpose, mime_type, size_bytes, width,
  height, created_at, deleted_at) values
  ('salon-public', '26000000-0000-4000-8000-0000000000a7/gallery/g1.jpg', '26000000-0000-4000-8000-000000000001',
    '26000000-0000-4000-8000-0000000000a7', 'salon_gallery', 'image/jpeg', 1000, 1200, 800, now() - interval '2 hours', null),
  ('salon-public', '26000000-0000-4000-8000-0000000000a7/gallery/g2.jpg', '26000000-0000-4000-8000-000000000001',
    '26000000-0000-4000-8000-0000000000a7', 'salon_gallery', 'image/jpeg', 1000, null, null, now() - interval '1 hour', null),
  ('salon-public', '26000000-0000-4000-8000-0000000000a7/gallery/g3.jpg', '26000000-0000-4000-8000-000000000001',
    '26000000-0000-4000-8000-0000000000a7', 'salon_gallery', 'image/jpeg', 1000, 10, 10, now() - interval '3 hours', now()),
  ('salon-public', '26000000-0000-4000-8000-0000000000a7/logo/l1.png', '26000000-0000-4000-8000-000000000001',
    '26000000-0000-4000-8000-0000000000a7', 'salon_logo', 'image/png', 1000, 10, 10, now(), null);

-- 13 completed bookings of C at S7: 12 published reviews (ratings 5/4 alternating, the oldest
-- with a reply) and a hidden one that is the newest.
insert into public.client_salon_profiles (id, salon_id, customer_id, display_name) values
  ('26000000-0000-4000-8000-0000000000f9', '26000000-0000-4000-8000-0000000000a7', '26000000-0000-4000-8000-000000000004', 'C');

insert into public.bookings (id, salon_id, staff_id, client_profile_id, customer_id, start_at, end_at,
  blocked_until, status, booking_mode, source, total_duration_minutes, status_changed_at)
select ('26000000-0000-4000-8000-0000000001' || pg_catalog.lpad(n::text, 2, '0'))::uuid,
  '26000000-0000-4000-8000-0000000000a7', '26000000-0000-4000-8000-0000000000c3',
  '26000000-0000-4000-8000-0000000000f9', '26000000-0000-4000-8000-000000000004',
  now() - make_interval(days => n + 1), now() - make_interval(days => n + 1) + interval '30 minutes',
  now() - make_interval(days => n + 1) + interval '30 minutes', 'completed', 'manual', 'marketplace_web', 30,
  now() - make_interval(days => n)
from generate_series(0, 12) n;

insert into public.reviews (booking_id, salon_id, customer_id, rating, comment, reviewer_name, status,
  salon_reply, salon_replied_at, created_at)
select ('26000000-0000-4000-8000-0000000001' || pg_catalog.lpad(n::text, 2, '0'))::uuid,
  '26000000-0000-4000-8000-0000000000a7', '26000000-0000-4000-8000-000000000004',
  case when n = 0 then 1 when n % 2 = 0 then 5 else 4 end,
  'Avis ' || n, 'Client T.',
  case when n = 0 then 'hidden' else 'published' end::public.review_status,
  case when n = 12 then 'Merci' end, case when n = 12 then now() end,
  now() - make_interval(mins => n)
from generate_series(0, 12) n;

create function pg_temp.as_user(p_user text, p_anonymous boolean default false)
returns void
language sql
as $$
  select set_config('request.jwt.claims',
    pg_catalog.json_build_object('sub', '26000000-0000-4000-8000-0000000000' || p_user, 'role', 'authenticated',
      'is_anonymous', p_anonymous)::text, true);
$$;

create function pg_temp.city(p_slug text)
returns uuid
language sql
as $$ select id from public.cities where slug = p_slug $$;

create temp table pages (label text primary key, page jsonb);
grant all on table pages to public;

-- ---------------------------------------------------------------------------------------------
-- Privileges and privacy of the result columns
-- ---------------------------------------------------------------------------------------------
select ok(
  has_function_privilege('anon', 'public.search_salons(uuid, uuid, text, text, public.salon_audience, text, integer, integer)', 'EXECUTE')
  and has_function_privilege('anon', 'public.get_salon_page(text)', 'EXECUTE')
  and has_function_privilege('anon', 'public.get_available_dates(uuid, uuid[], date, integer, uuid)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.search_salons(uuid, uuid, text, text, public.salon_audience, text, integer, integer)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.get_salon_page(text)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.get_available_dates(uuid, uuid[], date, integer, uuid)', 'EXECUTE'),
  'DB-MKT-01 search_salons, get_salon_page and get_available_dates are executable by anon and authenticated');

select ok(
  not has_function_privilege('anon', 'public.my_bookings(text, integer, integer)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.my_favorites()', 'EXECUTE')
  and not has_function_privilege('anon', 'public.submit_review(uuid, smallint, text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.reply_to_review(uuid, text)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.my_bookings(text, integer, integer)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.my_favorites()', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.submit_review(uuid, smallint, text)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.reply_to_review(uuid, text)', 'EXECUTE'),
  'DB-MKT-01 my_bookings, my_favorites, submit_review and reply_to_review are executable by authenticated only');

select is_empty(
  $$
    select p.proname::text, a.name
    from pg_catalog.pg_proc p
    cross join lateral unnest(p.proargnames, p.proargmodes) as a (name, mode)
    where p.oid in (
      'public.search_salons(uuid, uuid, text, text, public.salon_audience, text, integer, integer)'::regprocedure,
      'public.my_bookings(text, integer, integer)'::regprocedure,
      'public.my_favorites()'::regprocedure
    )
      and a.mode = 't'
      and a.name in ('user_id', 'owner_id', 'customer_id', 'created_by', 'email', 'phone', 'client_profile_id')
  $$,
  'DB-MKT-01 no marketplace RPC returns a user id, owner id, customer id or contact column');

select is(
  (select pg_catalog.array_agg(a.name order by a.ord)
   from pg_catalog.pg_proc p
   cross join lateral unnest(p.proargnames, p.proargmodes) with ordinality as a (name, mode, ord)
   where p.oid = 'public.my_favorites()'::regprocedure and a.mode = 't'),
  (select pg_catalog.array_agg(a.name order by a.ord)
   from pg_catalog.pg_proc p
   cross join lateral unnest(p.proargnames, p.proargmodes) with ordinality as a (name, mode, ord)
   where p.oid = 'public.search_salons(uuid, uuid, text, text, public.salon_audience, text, integer, integer)'::regprocedure
     and a.mode = 't' and a.name <> 'total_count'),
  'DB-MKT-01 my_favorites returns the search_salons columns without total_count');

-- ---------------------------------------------------------------------------------------------
-- search_salons
-- ---------------------------------------------------------------------------------------------
set local role anon;

select results_eq(
  $$ select slug, total_count from public.search_salons(p_query => 'db-mkt-01') $$,
  $$ values ('db-mkt-01-s2', 6::bigint), ('db-mkt-01-s6', 6::bigint), ('db-mkt-01-s4', 6::bigint),
       ('db-mkt-01-s3', 6::bigint), ('db-mkt-01-s5', 6::bigint), ('db-mkt-01-s1', 6::bigint) $$,
  'DB-MKT-01 published, non-deleted salons only, ordered verified, rating, review count, newest, id; total_count on every row');

select results_eq(
  $$ select slug, total_count from public.search_salons(p_query => 'db-mkt-01', p_limit => 2, p_offset => 2) $$,
  $$ values ('db-mkt-01-s4', 6::bigint), ('db-mkt-01-s3', 6::bigint) $$,
  'DB-MKT-01 limit/offset paginate; total_count counts every match');

select is_empty(
  $$ select 1 from public.search_salons(p_query => 'db-mkt-01', p_offset => 6) $$,
  'DB-MKT-01 an offset past the last match returns no row');

select results_eq(
  $$ select slug from public.search_salons(p_city_id => pg_temp.city('casablanca'), p_query => 'db-mkt-01') $$,
  $$ values ('db-mkt-01-s2'), ('db-mkt-01-s1') $$,
  'DB-MKT-01 city filter');

select results_eq(
  $$ select slug from public.search_salons(p_city_id => pg_temp.city('casablanca'),
       p_neighborhood_id => '26000000-0000-4000-8000-0000000000e1', p_query => 'db-mkt-01') $$,
  $$ values ('db-mkt-01-s1') $$,
  'DB-MKT-01 neighborhood filter (with its city)');

select results_eq(
  $$ select slug from public.search_salons(p_neighborhood_id => '26000000-0000-4000-8000-0000000000e1',
       p_query => 'db-mkt-01') $$,
  $$ values ('db-mkt-01-s1') $$,
  'DB-MKT-01 neighborhood filter without a city');

select results_eq(
  $$ select slug from public.search_salons(p_salon_category => 'hair-salon', p_query => 'db-mkt-01') $$,
  $$ values ('db-mkt-01-s6'), ('db-mkt-01-s1') $$,
  'DB-MKT-01 salon category filter');

select results_eq(
  $$ select slug from public.search_salons(p_service_category => 'haircut', p_query => 'db-mkt-01') $$,
  $$ values ('db-mkt-01-s1') $$,
  'DB-MKT-01 service category filter: only salons with a listed (active, performed by active bookable staff) service in it');

select results_eq(
  $$ select slug from public.search_salons(p_audience => 'women', p_query => 'db-mkt-01') $$,
  $$ values ('db-mkt-01-s5'), ('db-mkt-01-s1') $$,
  'DB-MKT-01 audience filter (exact audience)');

select results_eq(
  $$ select slug from public.search_salons(p_city_id => pg_temp.city('rabat'), p_audience => 'unisex',
       p_salon_category => 'nail-salon', p_query => 'db-mkt-01') $$,
  $$ values ('db-mkt-01-s4') $$,
  'DB-MKT-01 filters combine');

select results_eq(
  $$ select slug from public.search_salons(p_query => '  ÉLODIE    coiffure ') $$,
  $$ values ('db-mkt-01-s1') $$,
  'DB-MKT-01 name search is case/accent-insensitive and collapses whitespace');

select results_eq(
  $$ select slug from public.search_salons(p_query => 'elodie coif') $$,
  $$ values ('db-mkt-01-s1') $$,
  'DB-MKT-01 unaccented query matches an accented name (contains-match)');

select results_eq(
  $$ select slug from public.search_salons(p_query => 'spa oeuvre') $$,
  $$ values ('db-mkt-01-s3') $$,
  'DB-MKT-01 ligatures match their expansion (Œ = oe)');

select results_eq(
  $$ select slug from public.search_salons(p_query => 'صالون امل') $$,
  $$ values ('db-mkt-01-s5') $$,
  'DB-MKT-01 Arabic names match (hamza on alef ignored)');

select results_eq(
  $$ select slug from public.search_salons(p_query => '0%') $$,
  $$ values ('db-mkt-01-s4') $$,
  'DB-MKT-01 % in the query is matched literally');

select is_empty(
  $$ select 1 from public.search_salons(p_query => 'mkt_01') $$,
  'DB-MKT-01 _ in the query is matched literally');

select is(
  (select row(r.name, r.audience, r.city_slug, r.city_name_fr, r.neighborhood_name_fr, r.neighborhood_name_en,
     r.is_verified, r.rating_avg, r.rating_count, r.min_price_minor, r.category_slugs)::text
   from public.search_salons(p_query => 'db-mkt-01') r where r.id = '26000000-0000-4000-8000-0000000000a1'),
  row('DB-MKT-01 Élodie Coiffure', 'women'::public.salon_audience, 'casablanca', 'Casablanca', 'Quartier Casa',
    'Casa district', false, null::numeric, 0, 9000, array['hair-salon'])::text,
  'DB-MKT-01 search card columns');

-- INVALID_FILTER
select throws_ok($$ select * from public.search_salons(p_limit => 0) $$, 'PT422', 'INVALID_FILTER',
  'DB-MKT-01 limit 0 → INVALID_FILTER');
select throws_ok($$ select * from public.search_salons(p_limit => 51) $$, 'PT422', 'INVALID_FILTER',
  'DB-MKT-01 limit 51 → INVALID_FILTER');
select throws_ok($$ select * from public.search_salons(p_limit => null) $$, 'PT422', 'INVALID_FILTER',
  'DB-MKT-01 limit null → INVALID_FILTER');
select throws_ok($$ select * from public.search_salons(p_offset => -1) $$, 'PT422', 'INVALID_FILTER',
  'DB-MKT-01 offset -1 → INVALID_FILTER');
select throws_ok($$ select * from public.search_salons(p_offset => 1001) $$, 'PT422', 'INVALID_FILTER',
  'DB-MKT-01 offset 1001 → INVALID_FILTER');
select lives_ok($$ select * from public.search_salons(p_limit => 50, p_offset => 1000) $$,
  'DB-MKT-01 limit 50 and offset 1000 are accepted');
select throws_ok($$ select * from public.search_salons(p_city_id => gen_random_uuid()) $$, 'PT422', 'INVALID_FILTER',
  'DB-MKT-01 unknown city → INVALID_FILTER');
select throws_ok($$ select * from public.search_salons(p_neighborhood_id => gen_random_uuid()) $$, 'PT422', 'INVALID_FILTER',
  'DB-MKT-01 unknown neighborhood → INVALID_FILTER');
select throws_ok(
  $$ select * from public.search_salons(p_city_id => pg_temp.city('casablanca'),
       p_neighborhood_id => '26000000-0000-4000-8000-0000000000e2') $$,
  'PT422', 'INVALID_FILTER', 'DB-MKT-01 neighborhood of another city → INVALID_FILTER');
select throws_ok($$ select * from public.search_salons(p_salon_category => 'no-such-category') $$, 'PT422', 'INVALID_FILTER',
  'DB-MKT-01 unknown salon category slug → INVALID_FILTER');
select throws_ok($$ select * from public.search_salons(p_service_category => 'hair-salon') $$, 'PT422', 'INVALID_FILTER',
  'DB-MKT-01 unknown service category slug → INVALID_FILTER');
select throws_ok($$ select * from public.search_salons(p_query => '  é  ') $$, 'PT422', 'INVALID_FILTER',
  'DB-MKT-01 query of 1 character after trim → INVALID_FILTER');
select throws_ok($$ select * from public.search_salons(p_query => '   ') $$, 'PT422', 'INVALID_FILTER',
  'DB-MKT-01 blank query → INVALID_FILTER');
select throws_ok(format($$ select * from public.search_salons(p_query => %L) $$, repeat('a', 61)), 'PT422', 'INVALID_FILTER',
  'DB-MKT-01 query of 61 characters → INVALID_FILTER');
select lives_ok(format($$ select * from public.search_salons(p_query => %L) $$, ' ' || repeat('a', 60) || ' '),
  'DB-MKT-01 query of 60 characters (after trim) is accepted');

-- ---------------------------------------------------------------------------------------------
-- get_salon_page: published salon, anon
-- ---------------------------------------------------------------------------------------------
reset role;
insert into pages select 'anon', null;
set local role anon;
update pages set page = public.get_salon_page('db-mkt-01-page') where label = 'anon';
reset role;

select set_eq(
  $$ select pg_catalog.jsonb_object_keys(page) from pages where label = 'anon' $$,
  array['salon', 'hours', 'services', 'staff', 'gallery', 'reviews'],
  'DB-MKT-01 get_salon_page top-level keys');

select set_eq(
  $$ select pg_catalog.jsonb_object_keys(page -> 'salon') from pages where label = 'anon' $$,
  array['id', 'slug', 'name', 'description', 'status', 'audience', 'address_line', 'latitude', 'longitude',
    'phone', 'whatsapp', 'logo_path', 'cover_path', 'is_verified', 'rating_avg', 'rating_count',
    'booking_mode', 'cancellation_cutoff_minutes', 'timezone', 'city', 'neighborhood', 'categories'],
  'DB-MKT-01 salon object keys are exactly the contract''s');

select is(
  (select pg_catalog.jsonb_build_object(
     'status', page #> '{salon,status}', 'rating_avg', page #> '{salon,rating_avg}',
     'rating_count', page #> '{salon,rating_count}', 'city', page #> '{salon,city,slug}',
     'neighborhood', page #> '{salon,neighborhood}', 'timezone', page #> '{salon,timezone}',
     'categories', pg_catalog.jsonb_path_query_array(page, '$.salon.categories[*].slug'))
   from pages where label = 'anon'),
  '{"status": "published", "rating_avg": 4.50, "rating_count": 12, "city": "marrakech", "neighborhood": null,
    "timezone": "Africa/Casablanca", "categories": ["hair-salon", "beauty-institute"]}'::jsonb,
  'DB-MKT-01 salon fields: status, trigger-maintained rating, city, neighborhood, categories by sort order');

select is(
  (select page -> 'hours' from pages where label = 'anon'),
  '[{"weekday": 1, "opens_at": "09:00", "closes_at": "18:00"},
    {"weekday": 2, "opens_at": "09:00", "closes_at": "12:30"},
    {"weekday": 2, "opens_at": "14:00", "closes_at": "19:00"}]'::jsonb,
  'DB-MKT-01 hours as HH:MM, ordered by weekday then opening time');

select is(
  (select pg_catalog.jsonb_path_query_array(page, '$.services[*].name') from pages where label = 'anon'),
  '["Abonnement", "Coupe", "Brushing"]'::jsonb,
  'DB-MKT-01 listed services only (active, not deleted, performed by an active bookable staff member), by sort_order then name');

select is(
  (select page -> 'services' -> 1 from pages where label = 'anon'),
  pg_catalog.jsonb_build_object(
    'id', '26000000-0000-4000-8000-0000000000e4', 'name', 'Coupe', 'description', null,
    'category', (select pg_catalog.jsonb_build_object('slug', slug, 'name_ar', name_ar, 'name_fr', name_fr, 'name_en', name_en)
                 from public.service_categories where slug = 'haircut'),
    'price_type', 'starting_at', 'price_minor', 8000, 'currency', 'MAD', 'duration_minutes', 30,
    'booking_mode', 'automatic',
    'staff_ids', pg_catalog.jsonb_build_array('26000000-0000-4000-8000-0000000000c3', '26000000-0000-4000-8000-0000000000c1')),
  'DB-MKT-01 service shape: category, price, effective booking mode (override), eligible staff by sort order');

select is(
  (select pg_catalog.jsonb_build_object(
     'abonnement', page -> 'services' -> 0 -> 'category', 'abonnement_price', page -> 'services' -> 0 -> 'price_minor',
     'brushing_mode', page -> 'services' -> 2 -> 'booking_mode', 'brushing_staff', page -> 'services' -> 2 -> 'staff_ids')
   from pages where label = 'anon'),
  '{"abonnement": null, "abonnement_price": null, "brushing_mode": "manual",
    "brushing_staff": ["26000000-0000-4000-8000-0000000000c1"]}'::jsonb,
  'DB-MKT-01 no category → null; on request → null price; no override → the salon''s mode; inactive staff left out of staff_ids');

select is(
  (select page -> 'staff' from pages where label = 'anon'),
  '[{"id": "26000000-0000-4000-8000-0000000000c3", "display_name": "Chair 1", "bio": null, "avatar_path": null},
    {"id": "26000000-0000-4000-8000-0000000000c1", "display_name": "Amina", "bio": "Coloriste", "avatar_path": null}]'::jsonb,
  'DB-MKT-01 staff: active, bookable, non-deleted, public fields only');

select is(
  (select page -> 'gallery' from pages where label = 'anon'),
  '[{"path": "26000000-0000-4000-8000-0000000000a7/gallery/g1.jpg", "width": 1200, "height": 800},
    {"path": "26000000-0000-4000-8000-0000000000a7/gallery/g2.jpg", "width": null, "height": null}]'::jsonb,
  'DB-MKT-01 gallery: non-deleted salon_gallery media only, oldest first');

select is(
  (select pg_catalog.jsonb_path_query_array(page, '$.reviews[*].comment') from pages where label = 'anon'),
  '["Avis 1", "Avis 2", "Avis 3", "Avis 4", "Avis 5", "Avis 6", "Avis 7", "Avis 8", "Avis 9", "Avis 10"]'::jsonb,
  'DB-MKT-01 reviews: the latest 10 published (the hidden newest one left out)');

select set_eq(
  $$ select pg_catalog.jsonb_object_keys(page -> 'reviews' -> 0) from pages where label = 'anon' $$,
  array['id', 'rating', 'comment', 'reviewer_name', 'created_at', 'salon_reply', 'salon_replied_at'],
  'DB-MKT-01 review object keys (no customer or booking id)');

select ok(
  (select page::text !~ '(user_id|owner_id|customer_id|booking_id|created_by|"email")'
     and position('26000000-0000-4000-8000-000000000003' in page::text) = 0
     and position('26000000-0000-4000-8000-000000000001' in page::text) = 0
     and position('26000000-0000-4000-8000-000000000004' in page::text) = 0
   from pages where label = 'anon'),
  'DB-MKT-01 the page leaks neither the staff login (staff.user_id), the media owner (media.owner_id) nor the reviewer');

select ok(
  (select pg_catalog.bool_and(
     position('26000000-0000-4000-8000-000000000001' in r::text) = 0
     and position('26000000-0000-4000-8000-000000000003' in r::text) = 0)
   from public.search_salons(p_query => 'db-mkt-01') r),
  'DB-MKT-01 search rows contain no user id');

-- ---------------------------------------------------------------------------------------------
-- get_salon_page: draft preview, suspended, deleted, unknown
-- ---------------------------------------------------------------------------------------------
set local role anon;
select throws_ok($$ select public.get_salon_page('db-mkt-01-draft') $$, 'PT404', 'NOT_FOUND',
  'DB-MKT-01 anon cannot open a draft salon');
select throws_ok($$ select public.get_salon_page('db-mkt-01-deleted') $$, 'PT404', 'NOT_FOUND',
  'DB-MKT-01 a deleted salon → NOT_FOUND');
select throws_ok($$ select public.get_salon_page('no-such-salon') $$, 'PT404', 'NOT_FOUND',
  'DB-MKT-01 unknown slug → NOT_FOUND');
select throws_ok($$ select public.get_salon_page(null) $$, 'PT404', 'NOT_FOUND',
  'DB-MKT-01 null slug → NOT_FOUND');

set local role authenticated;
select pg_temp.as_user('04');
select throws_ok($$ select public.get_salon_page('db-mkt-01-draft') $$, 'PT404', 'NOT_FOUND',
  'DB-MKT-01 a customer cannot open a draft salon');
select pg_temp.as_user('03');
select throws_ok($$ select public.get_salon_page('db-mkt-01-draft') $$, 'PT404', 'NOT_FOUND',
  'DB-MKT-01 a staff member cannot preview the draft salon');
select pg_temp.as_user('01', true);
select throws_ok($$ select public.get_salon_page('db-mkt-01-draft') $$, 'PT404', 'NOT_FOUND',
  'DB-MKT-01 an anonymous-sign-in token never previews a draft');
select pg_temp.as_user('01');
select is(
  (select public.get_salon_page('db-mkt-01-draft') #>> '{salon,status}'),
  'draft',
  'DB-MKT-01 the owner previews their draft salon');
select throws_ok($$ select public.get_salon_page('db-mkt-01-suspended') $$, 'PT404', 'NOT_FOUND',
  'DB-MKT-01 a suspended salon → NOT_FOUND, even for its owner');
select pg_temp.as_user('02');
select is(
  (select public.get_salon_page('db-mkt-01-draft') #>> '{salon,booking_mode}'),
  'automatic',
  'DB-MKT-01 a manager previews the draft salon');
select is(
  (select pg_catalog.jsonb_path_query_array(public.get_salon_page('db-mkt-01-page'), '$.services[*].id')),
  (select pg_catalog.jsonb_path_query_array(page, '$.services[*].id') from pages where label = 'anon'),
  'DB-MKT-01 members get the same public page as everyone for a published salon');

select * from finish();
rollback;
