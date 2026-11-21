-- Phase 1 salons: salons, salon_category_links, salon_members and the salon RLS helpers.
-- Contract: docs/database/erd.md §3.3, docs/security/rls-matrix.md §3 (footnote ¹).

-- ---------------------------------------------------------------------------------------------
-- salons
-- ---------------------------------------------------------------------------------------------
create table public.salons (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  name text not null,
  description text,
  audience public.salon_audience not null,
  city_id uuid not null references public.cities (id),
  neighborhood_id uuid,
  address_line text,
  latitude numeric(8, 6),
  longitude numeric(9, 6),
  phone text,
  whatsapp text,
  email text,
  logo_path text,
  cover_path text,
  status public.salon_status not null default 'draft',
  published_at timestamptz,
  is_verified boolean not null default false,
  verified_at timestamptz,
  suspended_at timestamptz,
  suspension_reason text,
  booking_mode public.booking_mode not null default 'manual',
  pending_expiry_minutes smallint not null default 15,
  min_lead_time_minutes integer not null default 60,
  max_advance_days smallint not null default 60,
  cancellation_cutoff_minutes integer not null default 120,
  slot_interval_minutes smallint not null default 15,
  timezone text not null default 'Africa/Casablanca',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint salons_slug_key unique (slug),
  constraint salons_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  constraint salons_name_length check (char_length(name) between 2 and 120),
  constraint salons_description_length check (char_length(description) <= 2000),
  constraint salons_address_line_length check (char_length(address_line) <= 200),
  constraint salons_latitude_range check (latitude between -90 and 90),
  constraint salons_longitude_range check (longitude between -180 and 180),
  constraint salons_coordinates_both_or_neither check ((latitude is null) = (longitude is null)),
  -- Salon contact numbers: generic E.164 (future international salons).
  constraint salons_phone_format check (phone ~ '^\+[1-9][0-9]{6,14}$'),
  constraint salons_whatsapp_format check (whatsapp ~ '^\+[1-9][0-9]{6,14}$'),
  constraint salons_email_format check (char_length(email) <= 254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  constraint salons_logo_path_length check (char_length(logo_path) between 1 and 512),
  constraint salons_cover_path_length check (char_length(cover_path) between 1 and 512),
  constraint salons_suspension_reason_length check (char_length(suspension_reason) <= 500),
  constraint salons_pending_expiry_minutes_range check (pending_expiry_minutes between 5 and 1440),
  constraint salons_min_lead_time_minutes_range check (min_lead_time_minutes between 0 and 10080),
  constraint salons_max_advance_days_range check (max_advance_days between 1 and 365),
  constraint salons_cancellation_cutoff_minutes_range check (cancellation_cutoff_minutes between 0 and 10080),
  constraint salons_slot_interval_minutes_allowed check (slot_interval_minutes in (5, 10, 15, 20, 30, 60)),
  -- A neighborhood must belong to the salon's city (no check when neighborhood_id is null).
  constraint salons_neighborhood_in_city_fk foreign key (city_id, neighborhood_id)
    references public.neighborhoods (city_id, id)
);

create index salons_city_id_published_idx on public.salons (city_id)
  where status = 'published' and deleted_at is null;
create index salons_city_id_idx on public.salons (city_id);
create index salons_neighborhood_id_idx on public.salons (neighborhood_id);
create index salons_status_idx on public.salons (status);
create index salons_created_by_idx on public.salons (created_by);

create trigger salons_set_updated_at
  before update on public.salons
  for each row execute function private.set_updated_at();

-- timezone must be a known IANA name.
create function private.validate_salon_timezone()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from pg_catalog.pg_timezone_names tz where tz.name = new.timezone
  ) then
    raise exception 'INVALID_TIMEZONE'
      using errcode = '22023',
            detail = pg_catalog.format('Unknown IANA time zone: %s', new.timezone);
  end if;
  return new;
end;
$$;

revoke all on function private.validate_salon_timezone() from public;

create trigger salons_validate_timezone
  before insert or update of timezone on public.salons
  for each row execute function private.validate_salon_timezone();

-- ---------------------------------------------------------------------------------------------
-- salon_category_links
-- ---------------------------------------------------------------------------------------------
create table public.salon_category_links (
  salon_id uuid not null references public.salons (id) on delete cascade,
  category_id uuid not null references public.salon_categories (id),
  primary key (salon_id, category_id)
);

create index salon_category_links_category_id_idx on public.salon_category_links (category_id);

-- ---------------------------------------------------------------------------------------------
-- salon_members: per-salon roles. Exactly one owner, created only by public.create_salon.
-- ---------------------------------------------------------------------------------------------
create table public.salon_members (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.salon_member_role not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint salon_members_salon_id_user_id_key unique (salon_id, user_id)
);

create unique index salon_members_one_owner_per_salon_idx on public.salon_members (salon_id)
  where role = 'owner';
create index salon_members_user_id_idx on public.salon_members (user_id);

create trigger salon_members_set_updated_at
  before update on public.salon_members
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- RLS helpers (security definer: they read salon_members/salons without recursing into RLS)
-- ---------------------------------------------------------------------------------------------
create function private.has_salon_role(p_salon_id uuid, p_roles public.salon_member_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.salon_members m
    where m.salon_id = p_salon_id
      and m.user_id = (select auth.uid())
      and m.role = any (p_roles)
  );
$$;

create function private.is_salon_member(p_salon_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.salon_members m
    where m.salon_id = p_salon_id
      and m.user_id = (select auth.uid())
  );
$$;

create function private.is_salon_public(p_salon_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.salons s
    where s.id = p_salon_id
      and s.status = 'published'
      and s.deleted_at is null
  );
$$;

revoke all on function private.has_salon_role(uuid, public.salon_member_role[]) from public;
revoke all on function private.is_salon_member(uuid) from public;
revoke all on function private.is_salon_public(uuid) from public;
grant execute on function private.has_salon_role(uuid, public.salon_member_role[]) to authenticated;
grant execute on function private.is_salon_member(uuid) to authenticated;
grant execute on function private.is_salon_public(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------------------------
alter table public.salons enable row level security;
alter table public.salon_category_links enable row level security;
alter table public.salon_members enable row level security;

-- salons: anon reads published; members read their salons; admins read all.
create policy salons_select_published_anon on public.salons
  for select to anon
  using (status = 'published' and deleted_at is null);

create policy salons_select_authenticated on public.salons
  for select to authenticated
  using (
    (status = 'published' and deleted_at is null)
    or private.is_salon_member(id)
    or (select private.is_platform_admin())
  );

-- Owners and managers update profile columns (column grants below); creation via create_salon,
-- publication and moderation via later RPCs.
create policy salons_update_owner_manager on public.salons
  for update to authenticated
  using (private.has_salon_role(id, '{owner,manager}'::public.salon_member_role[]))
  with check (private.has_salon_role(id, '{owner,manager}'::public.salon_member_role[]));

-- salon_category_links
create policy salon_category_links_select_anon on public.salon_category_links
  for select to anon
  using (private.is_salon_public(salon_id));

create policy salon_category_links_select_authenticated on public.salon_category_links
  for select to authenticated
  using (
    private.is_salon_public(salon_id)
    or private.is_salon_member(salon_id)
    or (select private.is_platform_admin())
  );

create policy salon_category_links_insert_owner_manager on public.salon_category_links
  for insert to authenticated
  with check (private.has_salon_role(salon_id, '{owner,manager}'::public.salon_member_role[]));

create policy salon_category_links_delete_owner_manager on public.salon_category_links
  for delete to authenticated
  using (private.has_salon_role(salon_id, '{owner,manager}'::public.salon_member_role[]));

-- salon_members: own rows, rows of salons the caller belongs to, everything for admins.
create policy salon_members_select on public.salon_members
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or private.is_salon_member(salon_id)
    or (select private.is_platform_admin())
  );

-- The owner manages non-owner members; nobody creates, edits or removes an owner row via the API.
create policy salon_members_insert_owner on public.salon_members
  for insert to authenticated
  with check (
    role <> 'owner'
    and private.has_salon_role(salon_id, '{owner}'::public.salon_member_role[])
  );

create policy salon_members_update_owner on public.salon_members
  for update to authenticated
  using (
    role <> 'owner'
    and private.has_salon_role(salon_id, '{owner}'::public.salon_member_role[])
  )
  with check (
    role <> 'owner'
    and private.has_salon_role(salon_id, '{owner}'::public.salon_member_role[])
  );

create policy salon_members_delete_owner on public.salon_members
  for delete to authenticated
  using (
    role <> 'owner'
    and private.has_salon_role(salon_id, '{owner}'::public.salon_member_role[])
  );

-- ---------------------------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------------------------
revoke all on table public.salons, public.salon_category_links, public.salon_members
  from anon, authenticated;

grant select on table public.salons to anon, authenticated;
-- rls-matrix.md footnote ¹: the only salon columns owners/managers may change directly.
grant update (
  name, description, audience, city_id, neighborhood_id, address_line, latitude, longitude,
  phone, whatsapp, email, logo_path, cover_path, booking_mode, pending_expiry_minutes,
  min_lead_time_minutes, max_advance_days, cancellation_cutoff_minutes, slot_interval_minutes
) on table public.salons to authenticated;

grant select on table public.salon_category_links to anon, authenticated;
grant insert, delete on table public.salon_category_links to authenticated;

grant select, delete on table public.salon_members to authenticated;
grant insert (salon_id, user_id, role) on table public.salon_members to authenticated;
grant update (role) on table public.salon_members to authenticated;
