-- DB-FAV-01: favorites — own rows only (RLS), insert of published salons only with user_id from
-- auth.uid() (column grant), no update, anon has no access; my_favorites lists the caller's still
-- published favorites newest first with the search card columns. docs/database/phase-3-contracts.md §3.
begin;
select plan(24);

-- C, D customers · O owner of P1.
insert into auth.users (id, email) values
  ('25000000-0000-4000-8000-000000000001', 'db-fav-01-c@salonix.test'),
  ('25000000-0000-4000-8000-000000000002', 'db-fav-01-d@salonix.test'),
  ('25000000-0000-4000-8000-000000000003', 'db-fav-01-o@salonix.test');

insert into public.neighborhoods (id, city_id, slug, name_ar, name_fr, name_en) values
  ('25000000-0000-4000-8000-0000000000e1', (select id from public.cities where slug = 'rabat'), 'db-fav-01-agdal',
    'أكدال', 'Agdal', 'Agdal');

-- P1, P2, P3 published · DR draft · SU suspended · DE published but deleted.
insert into public.salons (id, slug, name, audience, city_id, neighborhood_id, status, published_at,
  suspended_at, deleted_at, logo_path) values
  ('25000000-0000-4000-8000-0000000000a1', 'db-fav-01-p1', 'DB-FAV-01 P1', 'women',
    (select id from public.cities where slug = 'rabat'), '25000000-0000-4000-8000-0000000000e1', 'published', now(),
    null, null, '25000000-0000-4000-8000-0000000000a1/logo/l.png'),
  ('25000000-0000-4000-8000-0000000000a2', 'db-fav-01-p2', 'DB-FAV-01 P2', 'men',
    (select id from public.cities where slug = 'fes'), null, 'published', now(), null, null, null),
  ('25000000-0000-4000-8000-0000000000a3', 'db-fav-01-p3', 'DB-FAV-01 P3', 'unisex',
    (select id from public.cities where slug = 'fes'), null, 'published', now(), null, null, null),
  ('25000000-0000-4000-8000-0000000000a4', 'db-fav-01-dr', 'DB-FAV-01 Draft', 'unisex',
    (select id from public.cities where slug = 'fes'), null, 'draft', null, null, null, null),
  ('25000000-0000-4000-8000-0000000000a5', 'db-fav-01-su', 'DB-FAV-01 Suspended', 'unisex',
    (select id from public.cities where slug = 'fes'), null, 'suspended', now(), now(), null, null),
  ('25000000-0000-4000-8000-0000000000a6', 'db-fav-01-de', 'DB-FAV-01 Deleted', 'unisex',
    (select id from public.cities where slug = 'fes'), null, 'published', now(), null, now(), null);

insert into public.salon_members (salon_id, user_id, role) values
  ('25000000-0000-4000-8000-0000000000a1', '25000000-0000-4000-8000-000000000003', 'owner');

insert into public.salon_category_links (salon_id, category_id)
select '25000000-0000-4000-8000-0000000000a1', sc.id
from public.salon_categories sc where sc.slug in ('barbershop', 'hair-salon');

-- P1 card price: listed fixed/starting_at services only (sv1 80.00, sv2 from 50.00); sv3 on request,
-- sv4 inactive, sv5 only performed by an inactive staff member, sv6 deleted are not listed.
insert into public.staff (id, salon_id, display_name, is_active) values
  ('25000000-0000-4000-8000-0000000000b1', '25000000-0000-4000-8000-0000000000a1', 'Active', true),
  ('25000000-0000-4000-8000-0000000000b2', '25000000-0000-4000-8000-0000000000a1', 'Inactive', false);

insert into public.services (id, salon_id, name, price_type, price_minor, duration_minutes, is_active, deleted_at) values
  ('25000000-0000-4000-8000-0000000000f1', '25000000-0000-4000-8000-0000000000a1', 'sv1', 'fixed', 8000, 30, true, null),
  ('25000000-0000-4000-8000-0000000000f2', '25000000-0000-4000-8000-0000000000a1', 'sv2', 'starting_at', 5000, 30, true, null),
  ('25000000-0000-4000-8000-0000000000f3', '25000000-0000-4000-8000-0000000000a1', 'sv3', 'on_request', null, 30, true, null),
  ('25000000-0000-4000-8000-0000000000f4', '25000000-0000-4000-8000-0000000000a1', 'sv4', 'fixed', 1000, 30, false, null),
  ('25000000-0000-4000-8000-0000000000f5', '25000000-0000-4000-8000-0000000000a1', 'sv5', 'fixed', 2000, 30, true, null),
  ('25000000-0000-4000-8000-0000000000f6', '25000000-0000-4000-8000-0000000000a1', 'sv6', 'fixed', 3000, 30, true, now());

insert into public.staff_services (salon_id, staff_id, service_id) values
  ('25000000-0000-4000-8000-0000000000a1', '25000000-0000-4000-8000-0000000000b1', '25000000-0000-4000-8000-0000000000f1'),
  ('25000000-0000-4000-8000-0000000000a1', '25000000-0000-4000-8000-0000000000b1', '25000000-0000-4000-8000-0000000000f2'),
  ('25000000-0000-4000-8000-0000000000a1', '25000000-0000-4000-8000-0000000000b1', '25000000-0000-4000-8000-0000000000f3'),
  ('25000000-0000-4000-8000-0000000000a1', '25000000-0000-4000-8000-0000000000b1', '25000000-0000-4000-8000-0000000000f4'),
  ('25000000-0000-4000-8000-0000000000a1', '25000000-0000-4000-8000-0000000000b2', '25000000-0000-4000-8000-0000000000f5'),
  ('25000000-0000-4000-8000-0000000000a1', '25000000-0000-4000-8000-0000000000b1', '25000000-0000-4000-8000-0000000000f6');

create function pg_temp.as_user(p_user text)
returns void
language sql
as $$
  select set_config('request.jwt.claims',
    pg_catalog.json_build_object('sub', '25000000-0000-4000-8000-0000000000' || p_user, 'role', 'authenticated')::text,
    true);
$$;

set local role authenticated;
select pg_temp.as_user('01');

-- ---------------------------------------------------------------------------------------------
-- Inserts
-- ---------------------------------------------------------------------------------------------
select lives_ok(
  $$ insert into public.favorites (salon_id) values ('25000000-0000-4000-8000-0000000000a1') $$,
  'DB-FAV-01 a customer adds a published salon to their favorites');
select is(
  (select user_id::text from public.favorites where salon_id = '25000000-0000-4000-8000-0000000000a1'),
  '25000000-0000-4000-8000-000000000001',
  'DB-FAV-01 user_id defaults to auth.uid()');
select lives_ok(
  $$ insert into public.favorites (salon_id) values ('25000000-0000-4000-8000-0000000000a2'),
       ('25000000-0000-4000-8000-0000000000a3') $$,
  'DB-FAV-01 several published salons can be favorites');

select throws_ok(
  $$ insert into public.favorites (salon_id) values ('25000000-0000-4000-8000-0000000000a4') $$,
  '42501', null, 'DB-FAV-01 a draft salon cannot be added (RLS)');
select throws_ok(
  $$ insert into public.favorites (salon_id) values ('25000000-0000-4000-8000-0000000000a5') $$,
  '42501', null, 'DB-FAV-01 a suspended salon cannot be added (RLS)');
select throws_ok(
  $$ insert into public.favorites (salon_id) values ('25000000-0000-4000-8000-0000000000a6') $$,
  '42501', null, 'DB-FAV-01 a deleted salon cannot be added (RLS)');
select throws_ok(
  $$ insert into public.favorites (user_id, salon_id) values ('25000000-0000-4000-8000-000000000002', '25000000-0000-4000-8000-0000000000a1') $$,
  '42501', null, 'DB-FAV-01 user_id cannot be supplied (column grant)');
select throws_ok(
  $$ insert into public.favorites (salon_id) values ('25000000-0000-4000-8000-0000000000a1') $$,
  '23505', null, 'DB-FAV-01 the same salon twice → unique violation');
select throws_ok(
  $$ update public.favorites set created_at = now() where salon_id = '25000000-0000-4000-8000-0000000000a1' $$,
  '42501', null, 'DB-FAV-01 favorites cannot be updated');

-- ---------------------------------------------------------------------------------------------
-- Own rows only
-- ---------------------------------------------------------------------------------------------
select pg_temp.as_user('02');
select is((select count(*)::integer from public.favorites), 0, 'DB-FAV-01 another user sees none of them');
select lives_ok(
  $$ insert into public.favorites (salon_id) values ('25000000-0000-4000-8000-0000000000a1') $$,
  'DB-FAV-01 another user can favorite the same salon');
select lives_ok(
  $$ delete from public.favorites where salon_id = '25000000-0000-4000-8000-0000000000a1' $$,
  'DB-FAV-01 a delete by salon only touches the caller''s row');

reset role;
select set_eq(
  $$ select user_id::text from public.favorites where salon_id = '25000000-0000-4000-8000-0000000000a1' $$,
  array['25000000-0000-4000-8000-000000000001'],
  'DB-FAV-01 the other user''s delete removed their own row only');

set local role anon;
select throws_ok(
  $$ insert into public.favorites (salon_id) values ('25000000-0000-4000-8000-0000000000a1') $$,
  '42501', null, 'DB-FAV-01 anon cannot add favorites');
select throws_ok(
  $$ select * from public.my_favorites() $$,
  '42501', null, 'DB-FAV-01 anon cannot execute my_favorites');

-- ---------------------------------------------------------------------------------------------
-- my_favorites
-- ---------------------------------------------------------------------------------------------
reset role;
update public.favorites set created_at = now() - interval '2 hours'
where user_id = '25000000-0000-4000-8000-000000000001' and salon_id = '25000000-0000-4000-8000-0000000000a1';
update public.favorites set created_at = now() - interval '1 hour'
where user_id = '25000000-0000-4000-8000-000000000001' and salon_id = '25000000-0000-4000-8000-0000000000a2';

set local role authenticated;
select set_config('request.jwt.claims', '', true);
select throws_ok(
  $$ select * from public.my_favorites() $$,
  'PT403', 'NOT_AUTHORIZED', 'DB-FAV-01 my_favorites without a session → NOT_AUTHORIZED');

select pg_temp.as_user('01');
select results_eq(
  $$ select slug from public.my_favorites() $$,
  $$ values ('db-fav-01-p3'), ('db-fav-01-p2'), ('db-fav-01-p1') $$,
  'DB-FAV-01 my_favorites lists the caller''s favorites, newest first');

select is(
  (select row(f.name, f.audience, f.city_slug, f.city_name_fr, f.neighborhood_name_fr, f.neighborhood_name_ar,
      f.logo_path, f.is_verified, f.rating_avg, f.rating_count, f.min_price_minor, f.category_slugs)::text
   from public.my_favorites() f where f.id = '25000000-0000-4000-8000-0000000000a1'),
  row('DB-FAV-01 P1', 'women'::public.salon_audience, 'rabat', 'Rabat', 'Agdal', 'أكدال',
    '25000000-0000-4000-8000-0000000000a1/logo/l.png', false, null::numeric, 0, 5000,
    array['hair-salon', 'barbershop'])::text,
  'DB-FAV-01 card columns: city, neighborhood, logo, rating, cheapest listed fixed/starting_at price, category slugs by sort order');

select is(
  (select f.min_price_minor is null and f.category_slugs = '{}'::text[] and f.neighborhood_name_fr is null
   from public.my_favorites() f where f.id = '25000000-0000-4000-8000-0000000000a2'),
  true,
  'DB-FAV-01 a salon without listed priced services or categories has a null price and no slugs');

reset role;
update public.salons set status = 'draft' where id = '25000000-0000-4000-8000-0000000000a2';
set local role authenticated;
select pg_temp.as_user('01');

select results_eq(
  $$ select slug from public.my_favorites() $$,
  $$ values ('db-fav-01-p3'), ('db-fav-01-p1') $$,
  'DB-FAV-01 a favorite salon that is no longer published is not listed');
select is(
  (select count(*)::integer from public.favorites where salon_id = '25000000-0000-4000-8000-0000000000a2'),
  1,
  'DB-FAV-01 its favorites row is kept (listed again if republished)');

select lives_ok(
  $$ delete from public.favorites where salon_id = '25000000-0000-4000-8000-0000000000a3' $$,
  'DB-FAV-01 the caller removes a favorite');
select results_eq(
  $$ select slug from public.my_favorites() $$,
  $$ values ('db-fav-01-p1') $$,
  'DB-FAV-01 a removed favorite disappears from my_favorites');

select pg_temp.as_user('02');
select is((select count(*)::integer from public.my_favorites()), 0,
  'DB-FAV-01 my_favorites never returns another user''s favorites');

select * from finish();
rollback;
