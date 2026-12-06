-- DB-SCH-03: reference data shipped by migrations: 12 regions, every city in an active region,
-- salon and service categories present (docs/testing/test-plan.md §3.2).
begin;
select plan(17);

select is(
  (select count(*)::integer from public.regions),
  12,
  'DB-SCH-03 there are exactly 12 regions'
);

select set_eq(
  $$ select code from public.regions $$,
  $$ select 'MA-' || lpad(n::text, 2, '0') from generate_series(1, 12) as n $$,
  'DB-SCH-03 region codes are MA-01 … MA-12'
);

select is_empty(
  $$ select code from public.regions where sort_order <> substr(code, 4)::integer $$,
  'DB-SCH-03 regions are ordered by their code'
);

select is(
  (select count(*)::integer from public.cities),
  103,
  'DB-SCH-03 there are 103 cities'
);

select is_empty(
  $$
    select c.slug
    from public.cities c
    left join public.regions r on r.id = c.region_id
    where r.id is null or not r.is_active
  $$,
  'DB-SCH-03 every city belongs to an active region'
);

select set_eq(
  $$
    select r.code, count(c.id)::integer
    from public.regions r
    left join public.cities c on c.region_id = r.id
    group by r.code
  $$,
  $$
    values ('MA-01', 11), ('MA-02', 12), ('MA-03', 11), ('MA-04', 10), ('MA-05', 8), ('MA-06', 13),
           ('MA-07', 9), ('MA-08', 10), ('MA-09', 10), ('MA-10', 4), ('MA-11', 4), ('MA-12', 1)
  $$,
  'DB-SCH-03 cities per region match the reference list (every region has cities)'
);

select set_eq(
  $$ select slug from public.cities where is_featured $$,
  array[
    'tanger', 'tetouan', 'oujda', 'nador', 'fes', 'meknes', 'rabat', 'sale', 'kenitra', 'temara',
    'beni-mellal', 'casablanca', 'mohammedia', 'el-jadida', 'marrakech', 'safi', 'ben-guerir',
    'ouarzazate', 'agadir', 'inezgane', 'laayoune', 'dakhla'
  ],
  'DB-SCH-03 featured cities match the reference list'
);

select is_empty(
  $$ select slug from public.cities where latitude is not null or longitude is not null $$,
  'DB-SCH-03 city coordinates are left empty until verified (never guessed)'
);

select results_eq(
  $$ select slug from public.salon_categories order by sort_order $$,
  array['hair-salon', 'barbershop', 'beauty-institute', 'nail-salon', 'spa-hammam', 'makeup-studio'],
  'DB-SCH-03 the 6 salon categories are present, in order'
);

select results_eq(
  $$ select slug from public.service_categories order by sort_order $$,
  array[
    'haircut', 'kids-haircut', 'beard', 'shave', 'blow-dry', 'hair-coloring', 'highlights',
    'hair-treatment', 'straightening', 'hairstyle-event', 'makeup', 'henna', 'waxing', 'eyebrows',
    'facial', 'manicure', 'pedicure', 'hammam', 'massage'
  ],
  'DB-SCH-03 the 19 service categories are present, in order'
);

-- Product scope (2026-12-06): hair and beauty only; spa, hammam and massage are switched off.
select results_eq(
  $$ select slug from public.salon_categories where is_active order by sort_order $$,
  array['hair-salon', 'barbershop', 'beauty-institute', 'nail-salon', 'makeup-studio'],
  'DB-SCH-03 the active salon categories are hair and beauty only (no spa or hammam)'
);

select is_empty(
  $$ select slug from public.service_categories
     where is_active and slug in ('hammam', 'massage') $$,
  'DB-SCH-03 hammam and massage are not offered as services'
);

select is_empty(
  $$
    select 'regions:' || code from public.regions where name_ar !~ '[؀-ۿ]'
    union all
    select 'cities:' || slug from public.cities where name_ar !~ '[؀-ۿ]'
    union all
    select 'salon_categories:' || slug from public.salon_categories where name_ar !~ '[؀-ۿ]'
    union all
    select 'service_categories:' || slug from public.service_categories where name_ar !~ '[؀-ۿ]'
  $$,
  'DB-SCH-03 every Arabic name is written in Arabic script'
);

select set_eq(
  $$
    select 'regions:' || code from public.regions where not is_active
    union all
    select 'cities:' || slug from public.cities where not is_active
    union all
    select 'salon_categories:' || slug from public.salon_categories where not is_active
    union all
    select 'service_categories:' || slug from public.service_categories where not is_active
  $$,
  $$
    values ('salon_categories:spa-hammam'), ('service_categories:hammam'),
           ('service_categories:massage')
  $$,
  'DB-SCH-03 all shipped reference rows are active except the retired spa, hammam and massage'
);

select results_eq(
  $$
    select c.name_fr, c.name_ar, c.name_en, r.code
    from public.cities c join public.regions r on r.id = c.region_id
    where c.slug in ('casablanca', 'ben-guerir', 'smara')
    order by c.slug
  $$,
  $$
    values ('Ben Guerir'::text, 'ابن جرير'::text, 'Ben Guerir'::text, 'MA-07'::text),
           ('Casablanca', 'الدار البيضاء', 'Casablanca', 'MA-06'),
           ('Es-Semara', 'السمارة', 'Smara', 'MA-11')
  $$,
  'DB-SCH-03 spot check: names and regions of Casablanca, Ben Guerir and Smara'
);

select results_eq(
  $$ select name_fr, name_ar, name_en from public.regions where code = 'MA-02' $$,
  $$ values ('L''Oriental'::text, 'الشرق'::text, 'Oriental'::text) $$,
  'DB-SCH-03 spot check: region MA-02 names (apostrophe preserved)'
);

-- Visible through the API roles too (S active for anon).
set local role anon;
select is(
  (select count(*)::integer from public.cities),
  103,
  'DB-SCH-03 anon can read all active cities'
);
reset role;

select * from finish();
rollback;
