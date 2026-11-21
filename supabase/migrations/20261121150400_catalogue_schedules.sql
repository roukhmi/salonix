-- Phase 1 catalogue and schedules: staff, services, staff_services, salon_hours, staff_hours,
-- availability_exceptions. Tables, constraints, RLS and grants now; the APIs arrive in Phase 2.
-- Contract: docs/database/erd.md §3.4, docs/security/rls-matrix.md §3.

-- ---------------------------------------------------------------------------------------------
-- staff: scheduling resources (a person or a chair)
-- ---------------------------------------------------------------------------------------------
create table public.staff (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons (id) on delete cascade,
  user_id uuid,
  display_name text not null,
  bio text,
  avatar_path text,
  is_bookable boolean not null default true,
  is_active boolean not null default true,
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint staff_salon_id_id_key unique (salon_id, id),
  constraint staff_display_name_length check (char_length(display_name) between 1 and 80),
  constraint staff_bio_length check (char_length(bio) <= 500),
  constraint staff_avatar_path_length check (char_length(avatar_path) between 1 and 512),
  -- A staff login must be a member of the same salon.
  constraint staff_salon_member_fk foreign key (salon_id, user_id)
    references public.salon_members (salon_id, user_id) on delete set null (user_id)
);

create unique index staff_salon_id_user_id_key on public.staff (salon_id, user_id)
  where user_id is not null;

create trigger staff_set_updated_at
  before update on public.staff
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- services
-- ---------------------------------------------------------------------------------------------
create table public.services (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons (id) on delete cascade,
  category_id uuid references public.service_categories (id),
  name text not null,
  description text,
  price_type public.price_type not null default 'fixed',
  price_minor integer,
  currency char(3) not null default 'MAD',
  duration_minutes smallint not null,
  buffer_minutes smallint not null default 0,
  booking_mode_override public.booking_mode,
  is_active boolean not null default true,
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint services_salon_id_id_key unique (salon_id, id),
  constraint services_name_length check (char_length(name) between 1 and 120),
  constraint services_description_length check (char_length(description) <= 1000),
  constraint services_price_minor_non_negative check (price_minor >= 0),
  -- price_minor is null if and only if the price is on request.
  constraint services_price_minor_iff_priced check ((price_type = 'on_request') = (price_minor is null)),
  constraint services_currency_format check (currency ~ '^[A-Z]{3}$'),
  constraint services_duration_minutes_range check (duration_minutes between 5 and 720),
  constraint services_buffer_minutes_range check (buffer_minutes between 0 and 240)
);

create index services_category_id_idx on public.services (category_id);

create trigger services_set_updated_at
  before update on public.services
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- staff_services: who performs what (same salon only, enforced by composite FKs)
-- ---------------------------------------------------------------------------------------------
create table public.staff_services (
  salon_id uuid not null,
  staff_id uuid not null,
  service_id uuid not null,
  primary key (staff_id, service_id),
  constraint staff_services_staff_fk foreign key (salon_id, staff_id)
    references public.staff (salon_id, id) on delete cascade,
  constraint staff_services_service_fk foreign key (salon_id, service_id)
    references public.services (salon_id, id) on delete cascade
);

create index staff_services_salon_id_staff_id_idx on public.staff_services (salon_id, staff_id);
create index staff_services_salon_id_service_id_idx on public.staff_services (salon_id, service_id);

-- ---------------------------------------------------------------------------------------------
-- salon_hours: opening hours, several rows per weekday for split shifts (ISO weekday 1 = Monday)
-- ---------------------------------------------------------------------------------------------
create table public.salon_hours (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons (id) on delete cascade,
  weekday smallint not null,
  opens_at time not null,
  closes_at time not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint salon_hours_weekday_range check (weekday between 1 and 7),
  -- Overnight opening is not supported in v1.
  constraint salon_hours_closes_after_opens check (closes_at > opens_at),
  constraint salon_hours_no_overlap exclude using gist (
    salon_id with =,
    weekday with =,
    private.timerange(opens_at, closes_at) with &&
  )
);

create trigger salon_hours_set_updated_at
  before update on public.salon_hours
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- staff_hours: working hours; a staff member without rows inherits the salon's opening hours
-- ---------------------------------------------------------------------------------------------
create table public.staff_hours (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null,
  staff_id uuid not null,
  weekday smallint not null,
  starts_at time not null,
  ends_at time not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint staff_hours_staff_fk foreign key (salon_id, staff_id)
    references public.staff (salon_id, id) on delete cascade,
  constraint staff_hours_weekday_range check (weekday between 1 and 7),
  constraint staff_hours_ends_after_starts check (ends_at > starts_at),
  constraint staff_hours_no_overlap exclude using gist (
    staff_id with =,
    weekday with =,
    private.timerange(starts_at, ends_at) with &&
  )
);

create index staff_hours_salon_id_staff_id_idx on public.staff_hours (salon_id, staff_id);

create trigger staff_hours_set_updated_at
  before update on public.staff_hours
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- availability_exceptions: closures, time off, breaks (remove availability) and extra hours (add)
-- ---------------------------------------------------------------------------------------------
create table public.availability_exceptions (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons (id) on delete cascade,
  staff_id uuid,
  kind public.availability_exception_kind not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  note text,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint availability_exceptions_ends_after_starts check (ends_at > starts_at),
  constraint availability_exceptions_note_length check (char_length(note) <= 300),
  -- staff_id null = whole salon; otherwise a staff member of the same salon.
  constraint availability_exceptions_staff_fk foreign key (salon_id, staff_id)
    references public.staff (salon_id, id) on delete cascade
);

create index availability_exceptions_salon_id_starts_at_idx
  on public.availability_exceptions (salon_id, starts_at);
create index availability_exceptions_salon_id_staff_id_idx
  on public.availability_exceptions (salon_id, staff_id);
create index availability_exceptions_created_by_idx on public.availability_exceptions (created_by);

create trigger availability_exceptions_set_updated_at
  before update on public.availability_exceptions
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------------------------
alter table public.staff enable row level security;
alter table public.services enable row level security;
alter table public.staff_services enable row level security;
alter table public.salon_hours enable row level security;
alter table public.staff_hours enable row level security;
alter table public.availability_exceptions enable row level security;

-- staff: public = active, bookable, not deleted, in a published salon.
create policy staff_select_public_anon on public.staff
  for select to anon
  using (is_active and is_bookable and deleted_at is null and private.is_salon_public(salon_id));

create policy staff_select_authenticated on public.staff
  for select to authenticated
  using (
    (is_active and is_bookable and deleted_at is null and private.is_salon_public(salon_id))
    or private.is_salon_member(salon_id)
    or (select private.is_platform_admin())
  );

create policy staff_insert_owner_manager on public.staff
  for insert to authenticated
  with check (private.has_salon_role(salon_id, '{owner,manager}'::public.salon_member_role[]));

create policy staff_update_owner_manager on public.staff
  for update to authenticated
  using (private.has_salon_role(salon_id, '{owner,manager}'::public.salon_member_role[]))
  with check (private.has_salon_role(salon_id, '{owner,manager}'::public.salon_member_role[]));

create policy staff_delete_owner_manager on public.staff
  for delete to authenticated
  using (private.has_salon_role(salon_id, '{owner,manager}'::public.salon_member_role[]));

-- services: public = active, not deleted, in a published salon.
create policy services_select_public_anon on public.services
  for select to anon
  using (is_active and deleted_at is null and private.is_salon_public(salon_id));

create policy services_select_authenticated on public.services
  for select to authenticated
  using (
    (is_active and deleted_at is null and private.is_salon_public(salon_id))
    or private.is_salon_member(salon_id)
    or (select private.is_platform_admin())
  );

create policy services_insert_owner_manager on public.services
  for insert to authenticated
  with check (private.has_salon_role(salon_id, '{owner,manager}'::public.salon_member_role[]));

create policy services_update_owner_manager on public.services
  for update to authenticated
  using (private.has_salon_role(salon_id, '{owner,manager}'::public.salon_member_role[]))
  with check (private.has_salon_role(salon_id, '{owner,manager}'::public.salon_member_role[]));

create policy services_delete_owner_manager on public.services
  for delete to authenticated
  using (private.has_salon_role(salon_id, '{owner,manager}'::public.salon_member_role[]));

-- staff_services: a link is visible when both its staff member and its service are visible to
-- the caller under their own policies (public + active for customers, whole salon for members,
-- everything for admins).
create policy staff_services_select on public.staff_services
  for select to anon, authenticated
  using (
    exists (select 1 from public.staff st where st.id = staff_services.staff_id)
    and exists (select 1 from public.services sv where sv.id = staff_services.service_id)
  );

create policy staff_services_insert_owner_manager on public.staff_services
  for insert to authenticated
  with check (private.has_salon_role(salon_id, '{owner,manager}'::public.salon_member_role[]));

create policy staff_services_delete_owner_manager on public.staff_services
  for delete to authenticated
  using (private.has_salon_role(salon_id, '{owner,manager}'::public.salon_member_role[]));

-- salon_hours
create policy salon_hours_select_public_anon on public.salon_hours
  for select to anon
  using (private.is_salon_public(salon_id));

create policy salon_hours_select_authenticated on public.salon_hours
  for select to authenticated
  using (
    private.is_salon_public(salon_id)
    or private.is_salon_member(salon_id)
    or (select private.is_platform_admin())
  );

create policy salon_hours_insert_owner_manager on public.salon_hours
  for insert to authenticated
  with check (private.has_salon_role(salon_id, '{owner,manager}'::public.salon_member_role[]));

create policy salon_hours_update_owner_manager on public.salon_hours
  for update to authenticated
  using (private.has_salon_role(salon_id, '{owner,manager}'::public.salon_member_role[]))
  with check (private.has_salon_role(salon_id, '{owner,manager}'::public.salon_member_role[]));

create policy salon_hours_delete_owner_manager on public.salon_hours
  for delete to authenticated
  using (private.has_salon_role(salon_id, '{owner,manager}'::public.salon_member_role[]));

-- staff_hours
create policy staff_hours_select_public_anon on public.staff_hours
  for select to anon
  using (private.is_salon_public(salon_id));

create policy staff_hours_select_authenticated on public.staff_hours
  for select to authenticated
  using (
    private.is_salon_public(salon_id)
    or private.is_salon_member(salon_id)
    or (select private.is_platform_admin())
  );

create policy staff_hours_insert_owner_manager on public.staff_hours
  for insert to authenticated
  with check (private.has_salon_role(salon_id, '{owner,manager}'::public.salon_member_role[]));

create policy staff_hours_update_owner_manager on public.staff_hours
  for update to authenticated
  using (private.has_salon_role(salon_id, '{owner,manager}'::public.salon_member_role[]))
  with check (private.has_salon_role(salon_id, '{owner,manager}'::public.salon_member_role[]));

create policy staff_hours_delete_owner_manager on public.staff_hours
  for delete to authenticated
  using (private.has_salon_role(salon_id, '{owner,manager}'::public.salon_member_role[]));

-- availability_exceptions: salon members and admins only (customers get slots via RPC, Phase 2).
create policy availability_exceptions_select_members on public.availability_exceptions
  for select to authenticated
  using (private.is_salon_member(salon_id) or (select private.is_platform_admin()));

create policy availability_exceptions_insert_owner_manager on public.availability_exceptions
  for insert to authenticated
  with check (private.has_salon_role(salon_id, '{owner,manager}'::public.salon_member_role[]));

create policy availability_exceptions_update_owner_manager on public.availability_exceptions
  for update to authenticated
  using (private.has_salon_role(salon_id, '{owner,manager}'::public.salon_member_role[]))
  with check (private.has_salon_role(salon_id, '{owner,manager}'::public.salon_member_role[]));

create policy availability_exceptions_delete_owner_manager on public.availability_exceptions
  for delete to authenticated
  using (private.has_salon_role(salon_id, '{owner,manager}'::public.salon_member_role[]));

-- ---------------------------------------------------------------------------------------------
-- Grants. Inserts/updates are column-scoped: ids, salon_id moves, timestamps and created_by are
-- never client-controlled.
-- ---------------------------------------------------------------------------------------------
revoke all on table public.staff, public.services, public.staff_services, public.salon_hours,
  public.staff_hours, public.availability_exceptions from anon, authenticated;

-- staff: anon sees public columns only.
grant select (id, salon_id, display_name, bio, avatar_path, is_bookable, is_active, sort_order)
  on table public.staff to anon;
grant select, delete on table public.staff to authenticated;
grant insert (salon_id, user_id, display_name, bio, avatar_path, is_bookable, is_active, sort_order)
  on table public.staff to authenticated;
grant update (user_id, display_name, bio, avatar_path, is_bookable, is_active, sort_order, deleted_at)
  on table public.staff to authenticated;

-- services
grant select on table public.services to anon;
grant select, delete on table public.services to authenticated;
grant insert (
  salon_id, category_id, name, description, price_type, price_minor, currency, duration_minutes,
  buffer_minutes, booking_mode_override, is_active, sort_order
) on table public.services to authenticated;
grant update (
  category_id, name, description, price_type, price_minor, currency, duration_minutes,
  buffer_minutes, booking_mode_override, is_active, sort_order, deleted_at
) on table public.services to authenticated;

-- staff_services: links are inserted and deleted, never updated.
grant select on table public.staff_services to anon, authenticated;
grant insert, delete on table public.staff_services to authenticated;

-- salon_hours
grant select on table public.salon_hours to anon;
grant select, delete on table public.salon_hours to authenticated;
grant insert (salon_id, weekday, opens_at, closes_at) on table public.salon_hours to authenticated;
grant update (weekday, opens_at, closes_at) on table public.salon_hours to authenticated;

-- staff_hours
grant select on table public.staff_hours to anon;
grant select, delete on table public.staff_hours to authenticated;
grant insert (salon_id, staff_id, weekday, starts_at, ends_at)
  on table public.staff_hours to authenticated;
grant update (weekday, starts_at, ends_at) on table public.staff_hours to authenticated;

-- availability_exceptions: no anon access.
grant select, delete on table public.availability_exceptions to authenticated;
grant insert (salon_id, staff_id, kind, starts_at, ends_at, note)
  on table public.availability_exceptions to authenticated;
grant update (staff_id, kind, starts_at, ends_at, note)
  on table public.availability_exceptions to authenticated;
