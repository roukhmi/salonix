-- Phase 1 reference data tables: regions, cities, neighborhoods, salon and service categories.
-- Contract: docs/database/erd.md §3.1, docs/security/rls-matrix.md §3 (S active for everyone,
-- S all + I/U/D for platform admins). The rows themselves ship in a later migration.

-- ---------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------
create table public.regions (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  name_ar text not null,
  name_fr text not null,
  name_en text not null,
  sort_order smallint not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint regions_code_key unique (code),
  -- ISO 3166-2 subdivision code (MA-01 … MA-12 for Morocco)
  constraint regions_code_format check (code ~ '^[A-Z]{2}-[0-9A-Z]{1,3}$'),
  constraint regions_name_ar_length check (char_length(name_ar) between 1 and 120),
  constraint regions_name_fr_length check (char_length(name_fr) between 1 and 120),
  constraint regions_name_en_length check (char_length(name_en) between 1 and 120)
);

create table public.cities (
  id uuid primary key default gen_random_uuid(),
  region_id uuid not null references public.regions (id),
  slug text not null,
  name_ar text not null,
  name_fr text not null,
  name_en text not null,
  latitude numeric(8, 6),
  longitude numeric(9, 6),
  is_featured boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cities_slug_key unique (slug),
  constraint cities_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  constraint cities_name_ar_length check (char_length(name_ar) between 1 and 120),
  constraint cities_name_fr_length check (char_length(name_fr) between 1 and 120),
  constraint cities_name_en_length check (char_length(name_en) between 1 and 120),
  constraint cities_latitude_range check (latitude between -90 and 90),
  constraint cities_longitude_range check (longitude between -180 and 180),
  -- Coordinates are filled only once verified (never guessed): both or neither.
  constraint cities_coordinates_both_or_neither check ((latitude is null) = (longitude is null))
);

create index cities_region_id_idx on public.cities (region_id);

create table public.neighborhoods (
  id uuid primary key default gen_random_uuid(),
  city_id uuid not null references public.cities (id),
  slug text not null,
  name_ar text not null,
  name_fr text not null,
  name_en text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint neighborhoods_city_id_slug_key unique (city_id, slug),
  -- Target of the composite FK salons (city_id, neighborhood_id).
  constraint neighborhoods_city_id_id_key unique (city_id, id),
  constraint neighborhoods_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  constraint neighborhoods_name_ar_length check (char_length(name_ar) between 1 and 120),
  constraint neighborhoods_name_fr_length check (char_length(name_fr) between 1 and 120),
  constraint neighborhoods_name_en_length check (char_length(name_en) between 1 and 120)
);

create table public.salon_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  name_ar text not null,
  name_fr text not null,
  name_en text not null,
  sort_order smallint not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint salon_categories_slug_key unique (slug),
  constraint salon_categories_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  constraint salon_categories_name_ar_length check (char_length(name_ar) between 1 and 120),
  constraint salon_categories_name_fr_length check (char_length(name_fr) between 1 and 120),
  constraint salon_categories_name_en_length check (char_length(name_en) between 1 and 120)
);

create table public.service_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  name_ar text not null,
  name_fr text not null,
  name_en text not null,
  sort_order smallint not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint service_categories_slug_key unique (slug),
  constraint service_categories_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  constraint service_categories_name_ar_length check (char_length(name_ar) between 1 and 120),
  constraint service_categories_name_fr_length check (char_length(name_fr) between 1 and 120),
  constraint service_categories_name_en_length check (char_length(name_en) between 1 and 120)
);

create trigger regions_set_updated_at before update on public.regions
  for each row execute function private.set_updated_at();
create trigger cities_set_updated_at before update on public.cities
  for each row execute function private.set_updated_at();
create trigger neighborhoods_set_updated_at before update on public.neighborhoods
  for each row execute function private.set_updated_at();
create trigger salon_categories_set_updated_at before update on public.salon_categories
  for each row execute function private.set_updated_at();
create trigger service_categories_set_updated_at before update on public.service_categories
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- RLS: everyone reads active rows; platform admins read everything and write.
-- ---------------------------------------------------------------------------------------------
alter table public.regions enable row level security;
alter table public.cities enable row level security;
alter table public.neighborhoods enable row level security;
alter table public.salon_categories enable row level security;
alter table public.service_categories enable row level security;

-- regions
create policy regions_select_active_anon on public.regions
  for select to anon using (is_active);
create policy regions_select_authenticated on public.regions
  for select to authenticated using (is_active or (select private.is_platform_admin()));
create policy regions_insert_admin on public.regions
  for insert to authenticated with check ((select private.is_platform_admin()));
create policy regions_update_admin on public.regions
  for update to authenticated
  using ((select private.is_platform_admin()))
  with check ((select private.is_platform_admin()));
create policy regions_delete_admin on public.regions
  for delete to authenticated using ((select private.is_platform_admin()));

-- cities
create policy cities_select_active_anon on public.cities
  for select to anon using (is_active);
create policy cities_select_authenticated on public.cities
  for select to authenticated using (is_active or (select private.is_platform_admin()));
create policy cities_insert_admin on public.cities
  for insert to authenticated with check ((select private.is_platform_admin()));
create policy cities_update_admin on public.cities
  for update to authenticated
  using ((select private.is_platform_admin()))
  with check ((select private.is_platform_admin()));
create policy cities_delete_admin on public.cities
  for delete to authenticated using ((select private.is_platform_admin()));

-- neighborhoods
create policy neighborhoods_select_active_anon on public.neighborhoods
  for select to anon using (is_active);
create policy neighborhoods_select_authenticated on public.neighborhoods
  for select to authenticated using (is_active or (select private.is_platform_admin()));
create policy neighborhoods_insert_admin on public.neighborhoods
  for insert to authenticated with check ((select private.is_platform_admin()));
create policy neighborhoods_update_admin on public.neighborhoods
  for update to authenticated
  using ((select private.is_platform_admin()))
  with check ((select private.is_platform_admin()));
create policy neighborhoods_delete_admin on public.neighborhoods
  for delete to authenticated using ((select private.is_platform_admin()));

-- salon_categories
create policy salon_categories_select_active_anon on public.salon_categories
  for select to anon using (is_active);
create policy salon_categories_select_authenticated on public.salon_categories
  for select to authenticated using (is_active or (select private.is_platform_admin()));
create policy salon_categories_insert_admin on public.salon_categories
  for insert to authenticated with check ((select private.is_platform_admin()));
create policy salon_categories_update_admin on public.salon_categories
  for update to authenticated
  using ((select private.is_platform_admin()))
  with check ((select private.is_platform_admin()));
create policy salon_categories_delete_admin on public.salon_categories
  for delete to authenticated using ((select private.is_platform_admin()));

-- service_categories
create policy service_categories_select_active_anon on public.service_categories
  for select to anon using (is_active);
create policy service_categories_select_authenticated on public.service_categories
  for select to authenticated using (is_active or (select private.is_platform_admin()));
create policy service_categories_insert_admin on public.service_categories
  for insert to authenticated with check ((select private.is_platform_admin()));
create policy service_categories_update_admin on public.service_categories
  for update to authenticated
  using ((select private.is_platform_admin()))
  with check ((select private.is_platform_admin()));
create policy service_categories_delete_admin on public.service_categories
  for delete to authenticated using ((select private.is_platform_admin()));

-- ---------------------------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------------------------
revoke all on table public.regions, public.cities, public.neighborhoods,
  public.salon_categories, public.service_categories from anon, authenticated;

grant select on table public.regions, public.cities, public.neighborhoods,
  public.salon_categories, public.service_categories to anon, authenticated;

-- Writes are granted to authenticated but RLS restricts them to platform admins.
grant insert, update, delete on table public.regions, public.cities, public.neighborhoods,
  public.salon_categories, public.service_categories to authenticated;
