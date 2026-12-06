-- DB-SCH-05: create_salon makes the caller the only owner of a draft salon with a well-formed slug,
-- validates its input with the documented error codes, enforces the 5-salon limit, and is not
-- executable by anon (docs/database/erd.md §5, docs/security/rls-matrix.md §4).
begin;
select plan(34);

-- Users: O = owner under test, X = another signed-in user.
insert into auth.users (id, email, raw_user_meta_data) values
  ('05000000-0000-4000-8000-000000000001', 'db-sch-05-owner@salonix.test', '{"full_name": "Owner"}'),
  ('05000000-0000-4000-8000-000000000002', 'db-sch-05-other@salonix.test', '{"full_name": "Other"}');

-- Neighborhoods created by the test (seed data is never relied on).
-- A sixth active salon category for this test only (rolled back): only five are active in the
-- product (spa & hammam is inactive), and the six-categories case needs six visible, active ones.
insert into public.salon_categories (slug, name_fr, name_ar, name_en, sort_order) values
  ('db-sch-05-extra', 'Catégorie test', 'فئة اختبار', 'Test category', 99);

insert into public.neighborhoods (id, city_id, slug, name_fr, name_ar, name_en, is_active) values
  ('05000000-0000-4000-8000-0000000000e1', (select id from public.cities where slug = 'fes'),
    'db-sch-05-active', 'Quartier test', 'حي تجريبي', 'Test district', true),
  ('05000000-0000-4000-8000-0000000000e2', (select id from public.cities where slug = 'fes'),
    'db-sch-05-inactive', 'Quartier fermé', 'حي مغلق', 'Closed district', false);

-- An inactive city (rolled back with the test).
update public.cities set is_active = false where slug = 'figuig';

-- ---------------------------------------------------------------------------------------------
-- Slug helper
-- ---------------------------------------------------------------------------------------------
select is(private.slugify('Ça Va Coiffure'), 'ca-va-coiffure', 'DB-SCH-05 slugify strips accents');
select is(private.slugify('  Œuvre & Cœur — Beauté!  '), 'oeuvre-coeur-beaute', 'DB-SCH-05 slugify maps ligatures and punctuation');
select is(private.slugify('صالون الأناقة'), 'salon', 'DB-SCH-05 slugify falls back to "salon" for Arabic-only names');
select is(private.slugify(repeat('ab ', 40)), rtrim(left(rtrim(repeat('ab-', 40), '-'), 50), '-'), 'DB-SCH-05 slugify caps the base at 50 characters without a trailing dash');

-- ---------------------------------------------------------------------------------------------
-- Happy path as O
-- ---------------------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "05000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);

select lives_ok(
  $$
    select public.create_salon(
      '  Salon Élégance  ',
      'unisex',
      (select id from public.cities where slug = 'casablanca'),
      array[
        (select id from public.salon_categories where slug = 'hair-salon'),
        (select id from public.salon_categories where slug = 'barbershop'),
        (select id from public.salon_categories where slug = 'hair-salon')
      ]
    )
  $$,
  'DB-SCH-05 a signed-in user creates a salon'
);

select results_eq(
  $$
    select name, status::text, audience::text, is_verified
    from public.salons where created_by = '05000000-0000-4000-8000-000000000001'
  $$,
  $$ values ('Salon Élégance'::text, 'draft'::text, 'unisex'::text, false) $$,
  'DB-SCH-05 the salon is a draft named after the trimmed input, visible to its owner'
);

select results_eq(
  $$
    select m.user_id::text, m.role::text
    from public.salon_members m
    join public.salons s on s.id = m.salon_id
    where s.name = 'Salon Élégance' and s.created_by = '05000000-0000-4000-8000-000000000001'
  $$,
  $$ values ('05000000-0000-4000-8000-000000000001'::text, 'owner'::text) $$,
  'DB-SCH-05 the caller is the only member, as owner'
);

reset role;

select matches(
  (select slug from public.salons where name = 'Salon Élégance' and created_by = '05000000-0000-4000-8000-000000000001'),
  '^salon-elegance-[0-9a-f]{6}$',
  'DB-SCH-05 slug = ASCII name + "-" + 6 random hex characters'
);

select is(
  (select count(*)::integer from public.salon_category_links l join public.salons s on s.id = l.salon_id
   where s.name = 'Salon Élégance' and s.created_by = '05000000-0000-4000-8000-000000000001'),
  2,
  'DB-SCH-05 duplicate category ids are linked once'
);

select results_eq(
  $$
    select a.actor_id::text, a.entity_type, (a.entity_id = s.id), (a.salon_id = s.id), a.metadata ->> 'slug' = s.slug
    from public.audit_logs a
    join public.salons s on s.id = a.entity_id
    where a.action = 'salon.created' and s.created_by = '05000000-0000-4000-8000-000000000001'
  $$,
  $$ values ('05000000-0000-4000-8000-000000000001'::text, 'salon'::text, true, true, true) $$,
  'DB-SCH-05 creation writes one salon.created audit row for the caller'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "05000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);

select lives_ok(
  $$
    select public.create_salon('صالون الأناقة', 'women', (select id from public.cities where slug = 'rabat'),
      array[(select id from public.salon_categories where slug = 'beauty-institute')])
  $$,
  'DB-SCH-05 an Arabic-only name is accepted'
);

select lives_ok(
  $$
    select public.create_salon(
      'Le Grand Salon de Coiffure et de Beauté de la Médina de Marrakech Centre Ville', 'men',
      (select id from public.cities where slug = 'marrakech'),
      array[(select id from public.salon_categories where slug = 'barbershop')])
  $$,
  'DB-SCH-05 a long name is accepted'
);

select lives_ok(
  $$
    select public.create_salon('Salon du Quartier', 'women', (select id from public.cities where slug = 'fes'),
      array[(select id from public.salon_categories where slug = 'nail-salon')],
      '05000000-0000-4000-8000-0000000000e1')
  $$,
  'DB-SCH-05 a neighborhood of the chosen city is accepted'
);

reset role;

select matches(
  (select slug from public.salons where name = 'صالون الأناقة' and created_by = '05000000-0000-4000-8000-000000000001'),
  '^salon-[0-9a-f]{6}$',
  'DB-SCH-05 an Arabic-only name gets the "salon-" slug fallback'
);

select ok(
  (select slug ~ '^le-grand-salon-de-coiffure-et-de-beaute-de-la-medi-[0-9a-f]{6}$'
   from public.salons where created_by = '05000000-0000-4000-8000-000000000001' and audience = 'men'),
  'DB-SCH-05 a long name gives a slug base of at most 50 characters'
);

select is(
  (select neighborhood_id::text from public.salons where name = 'Salon du Quartier'
   and created_by = '05000000-0000-4000-8000-000000000001'),
  '05000000-0000-4000-8000-0000000000e1',
  'DB-SCH-05 the neighborhood is stored'
);

-- ---------------------------------------------------------------------------------------------
-- Validation errors (stable codes)
-- ---------------------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "05000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);

select throws_ok(
  $$ select public.create_salon('  a  ', 'unisex', (select id from public.cities where slug = 'rabat'),
       array[(select id from public.salon_categories where slug = 'hair-salon')]) $$,
  'PT422', 'INVALID_NAME', 'DB-SCH-05 a 1-character name → INVALID_NAME (PT422)'
);

select throws_ok(
  $$ select public.create_salon(repeat('x', 121), 'unisex', (select id from public.cities where slug = 'rabat'),
       array[(select id from public.salon_categories where slug = 'hair-salon')]) $$,
  'PT422', 'INVALID_NAME', 'DB-SCH-05 a 121-character name → INVALID_NAME'
);

select throws_ok(
  $$ select public.create_salon(null, 'unisex', (select id from public.cities where slug = 'rabat'),
       array[(select id from public.salon_categories where slug = 'hair-salon')]) $$,
  'PT422', 'INVALID_NAME', 'DB-SCH-05 a null name → INVALID_NAME'
);

select throws_ok(
  $$ select public.create_salon('Salon Test', 'unisex', gen_random_uuid(),
       array[(select id from public.salon_categories where slug = 'hair-salon')]) $$,
  'PT422', 'INVALID_CITY', 'DB-SCH-05 an unknown city → INVALID_CITY'
);

select throws_ok(
  $$ select public.create_salon('Salon Test', 'unisex',
       (select id from public.cities where slug = 'figuig'),
       array[(select id from public.salon_categories where slug = 'hair-salon')]) $$,
  'PT422', 'INVALID_CITY', 'DB-SCH-05 an inactive city → INVALID_CITY'
);

select throws_ok(
  $$ select public.create_salon('Salon Test', 'unisex', (select id from public.cities where slug = 'rabat'),
       array[]::uuid[]) $$,
  'PT422', 'INVALID_CATEGORY', 'DB-SCH-05 no category → INVALID_CATEGORY'
);

select throws_ok(
  $$ select public.create_salon('Salon Test', 'unisex', (select id from public.cities where slug = 'rabat'),
       (select array_agg(id) from public.salon_categories)) $$,
  'PT422', 'INVALID_CATEGORY', 'DB-SCH-05 six categories → INVALID_CATEGORY'
);

select throws_ok(
  $$ select public.create_salon('Salon Test', 'unisex', (select id from public.cities where slug = 'rabat'),
       array[gen_random_uuid()]) $$,
  'PT422', 'INVALID_CATEGORY', 'DB-SCH-05 an unknown category → INVALID_CATEGORY'
);

select throws_ok(
  $$ select public.create_salon('Salon Test', 'unisex', (select id from public.cities where slug = 'rabat'),
       array[(select id from public.salon_categories where slug = 'hair-salon'), null]) $$,
  'PT422', 'INVALID_CATEGORY', 'DB-SCH-05 a null category id → INVALID_CATEGORY'
);

select throws_ok(
  $$ select public.create_salon('Salon Test', 'unisex', (select id from public.cities where slug = 'rabat'),
       array[(select id from public.salon_categories where slug = 'hair-salon')],
       '05000000-0000-4000-8000-0000000000e1') $$,
  'PT422', 'INVALID_NEIGHBORHOOD', 'DB-SCH-05 a neighborhood of another city → INVALID_NEIGHBORHOOD'
);

select throws_ok(
  $$ select public.create_salon('Salon Test', 'unisex', (select id from public.cities where slug = 'fes'),
       array[(select id from public.salon_categories where slug = 'hair-salon')],
       '05000000-0000-4000-8000-0000000000e2') $$,
  'PT422', 'INVALID_NEIGHBORHOOD', 'DB-SCH-05 an inactive neighborhood → INVALID_NEIGHBORHOOD'
);

-- ---------------------------------------------------------------------------------------------
-- Limit: O already owns 4 salons; the 5th is allowed, the 6th is rejected.
-- ---------------------------------------------------------------------------------------------
select lives_ok(
  $$ select public.create_salon('Salon Cinq', 'unisex', (select id from public.cities where slug = 'tanger'),
       array[(select id from public.salon_categories where slug = 'makeup-studio')]) $$,
  'DB-SCH-05 the 5th salon is allowed'
);

select throws_ok(
  $$ select public.create_salon('Salon Six', 'unisex', (select id from public.cities where slug = 'tanger'),
       array[(select id from public.salon_categories where slug = 'makeup-studio')]) $$,
  'PT429', 'SALON_LIMIT_REACHED', 'DB-SCH-05 the 6th salon → SALON_LIMIT_REACHED (PT429)'
);

-- X still sees none of O's draft salons.
select set_config('request.jwt.claims', '{"sub": "05000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
select is_empty(
  $$ select id from public.salons where created_by = '05000000-0000-4000-8000-000000000001' $$,
  'DB-SCH-05 another user cannot see the draft salons'
);

-- ---------------------------------------------------------------------------------------------
-- Authorization
-- ---------------------------------------------------------------------------------------------
select set_config('request.jwt.claims', '', true);
select throws_ok(
  $$ select public.create_salon('Salon Test', 'unisex', (select id from public.cities where slug = 'rabat'),
       array[(select id from public.salon_categories where slug = 'hair-salon')]) $$,
  'PT403', 'NOT_AUTHORIZED', 'DB-SCH-05 no auth.uid() → NOT_AUTHORIZED (PT403)'
);

select set_config('request.jwt.claims', '{"sub": "05000000-0000-4000-8000-0000000000ff", "role": "authenticated"}', true);
select throws_ok(
  $$ select public.create_salon('Salon Test', 'unisex', (select id from public.cities where slug = 'rabat'),
       array[(select id from public.salon_categories where slug = 'hair-salon')]) $$,
  'PT403', 'NOT_AUTHORIZED', 'DB-SCH-05 a token for a user that does not exist → NOT_AUTHORIZED'
);

reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;

select throws_ok(
  $$ select public.create_salon('Salon Test', 'unisex', (select id from public.cities where slug = 'rabat'),
       array[(select id from public.salon_categories where slug = 'hair-salon')]) $$,
  '42501', null, 'DB-SCH-05 anon cannot execute create_salon'
);

reset role;

select is(
  (select count(*)::integer from public.salon_members
   where user_id = '05000000-0000-4000-8000-000000000001' and role = 'owner'),
  5,
  'DB-SCH-05 the owner ends with exactly 5 salons'
);

select * from finish();
rollback;
