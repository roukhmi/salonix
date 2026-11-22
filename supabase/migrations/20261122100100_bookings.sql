-- Phase 2 bookings and salon CRM: client_salon_profiles, bookings, booking_services, booking_events,
-- booking_status_transitions, client_service_history. Clients never write bookings directly: every
-- booking write goes through the security definer RPCs of the booking engine (later migrations).
-- Contract: docs/database/phase-2-contracts.md §3, docs/database/erd.md §3.5,
-- docs/database/booking-engine.md §1 and §3, docs/security/rls-matrix.md §3.

-- ---------------------------------------------------------------------------------------------
-- client_salon_profiles: the salon's CRM record of a client (contact snapshot shared at booking
-- time + salon-private notes). Created by create_booking / create_salon_booking only.
-- ---------------------------------------------------------------------------------------------
create table public.client_salon_profiles (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons (id) on delete cascade,
  customer_id uuid references auth.users (id) on delete set null,
  display_name text,
  phone text,
  email text,
  notes text,
  preferences jsonb not null default '{}'::jsonb,
  first_visit_at timestamptz,
  last_visit_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Target of the composite FKs (salon_id, client_profile_id).
  constraint client_salon_profiles_salon_id_id_key unique (salon_id, id),
  constraint client_salon_profiles_display_name_length check (char_length(display_name) between 1 and 120),
  constraint client_salon_profiles_phone_format check (phone ~ '^\+[1-9][0-9]{6,14}$'),
  constraint client_salon_profiles_email_format check (
    char_length(email) <= 320 and email ~ '^[^@[:space:]]+@[^@[:space:]]+$'
  ),
  constraint client_salon_profiles_notes_length check (char_length(notes) <= 2000),
  constraint client_salon_profiles_preferences_object check (jsonb_typeof(preferences) = 'object')
);

comment on table public.client_salon_profiles is
  'Salon CRM record: contact snapshot shared at booking time, salon-private notes and preferences.';

create unique index client_salon_profiles_salon_id_customer_id_key
  on public.client_salon_profiles (salon_id, customer_id) where customer_id is not null;
create index client_salon_profiles_customer_id_idx on public.client_salon_profiles (customer_id);
create index client_salon_profiles_salon_id_phone_idx
  on public.client_salon_profiles (salon_id, phone) where phone is not null;

create trigger client_salon_profiles_set_updated_at
  before update on public.client_salon_profiles
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- bookings: one staff member (resource) per booking; active bookings never overlap per staff.
-- ---------------------------------------------------------------------------------------------
create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons (id),
  staff_id uuid not null,
  client_profile_id uuid not null,
  customer_id uuid references auth.users (id) on delete set null,
  start_at timestamptz not null,
  end_at timestamptz not null,
  blocked_until timestamptz not null,
  status public.booking_status not null,
  booking_mode public.booking_mode not null,
  source public.booking_source not null,
  customer_note text,
  total_price_minor integer,
  total_duration_minutes smallint not null,
  currency char(3) not null default 'MAD',
  expires_at timestamptz,
  idempotency_key uuid,
  request_hash text,
  created_by uuid references auth.users (id) on delete set null,
  cancellation_reason text,
  status_changed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Target of the composite FK client_service_history (salon_id, booking_id).
  constraint bookings_salon_id_id_key unique (salon_id, id),
  constraint bookings_staff_fk foreign key (salon_id, staff_id)
    references public.staff (salon_id, id),
  constraint bookings_client_profile_fk foreign key (salon_id, client_profile_id)
    references public.client_salon_profiles (salon_id, id),
  constraint bookings_start_before_end check (start_at < end_at),
  -- blocked_until = end_at + buffer (clean-up time after the services).
  constraint bookings_end_before_blocked_until check (end_at <= blocked_until),
  constraint bookings_pending_has_expiry check (status <> 'pending' or expires_at is not null),
  constraint bookings_customer_note_length check (char_length(customer_note) <= 500),
  constraint bookings_cancellation_reason_length check (char_length(cancellation_reason) <= 300),
  constraint bookings_total_price_minor_non_negative check (total_price_minor >= 0),
  constraint bookings_total_duration_minutes_positive check (total_duration_minutes > 0),
  constraint bookings_currency_format check (currency ~ '^[A-Z]{3}$'),
  constraint bookings_request_hash_length check (char_length(request_hash) <= 128),
  -- booking-engine.md §3 #2: half-open ranges, so 10:00–10:30 and 10:30–11:00 do not conflict.
  constraint bookings_no_overlap exclude using gist (
    staff_id with =,
    tstzrange(start_at, blocked_until, '[)') with &&
  ) where (status in ('pending', 'confirmed'))
);

comment on table public.bookings is
  'Appointments. Written only by the booking engine RPCs (create_booking, create_salon_booking, transition_booking, private.expire_due_bookings).';

-- booking-engine.md §3 #5: idempotent creation per creator.
create unique index bookings_created_by_idempotency_key_key
  on public.bookings (created_by, idempotency_key) where idempotency_key is not null;
create index bookings_salon_id_start_at_idx on public.bookings (salon_id, start_at);
create index bookings_customer_id_start_at_idx on public.bookings (customer_id, start_at desc);
create index bookings_staff_id_start_at_idx on public.bookings (staff_id, start_at);
create index bookings_salon_id_client_profile_id_idx on public.bookings (salon_id, client_profile_id);
create index bookings_created_by_created_at_idx on public.bookings (created_by, created_at);
-- Immutable predicates only (a predicate using now() is invalid): expiry and reminder scans.
create index bookings_pending_expires_at_idx on public.bookings (expires_at) where status = 'pending';
create index bookings_confirmed_start_at_idx on public.bookings (start_at) where status = 'confirmed';

create trigger bookings_set_updated_at
  before update on public.bookings
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- booking_services: the services of a booking, snapshotted at creation (1-based position)
-- ---------------------------------------------------------------------------------------------
create table public.booking_services (
  booking_id uuid not null references public.bookings (id) on delete cascade,
  position smallint not null,
  service_id uuid references public.services (id) on delete set null,
  service_name text not null,
  price_type public.price_type not null,
  price_minor integer,
  duration_minutes smallint not null,
  buffer_minutes smallint not null default 0,
  primary key (booking_id, position),
  constraint booking_services_position_range check (position between 1 and 5),
  constraint booking_services_service_name_length check (char_length(service_name) between 1 and 120),
  constraint booking_services_price_minor_non_negative check (price_minor >= 0),
  constraint booking_services_price_minor_iff_priced check ((price_type = 'on_request') = (price_minor is null)),
  constraint booking_services_duration_minutes_range check (duration_minutes between 5 and 720),
  constraint booking_services_buffer_minutes_range check (buffer_minutes between 0 and 240)
);

create index booking_services_service_id_idx on public.booking_services (service_id);

-- ---------------------------------------------------------------------------------------------
-- booking_events: status history (from_status is null on creation)
-- ---------------------------------------------------------------------------------------------
create table public.booking_events (
  id bigint generated always as identity primary key,
  booking_id uuid not null references public.bookings (id) on delete cascade,
  from_status public.booking_status,
  to_status public.booking_status not null,
  actor_id uuid references auth.users (id) on delete set null,
  actor_kind public.booking_actor not null,
  reason text,
  created_at timestamptz not null default now(),
  constraint booking_events_reason_length check (char_length(reason) <= 300),
  constraint booking_events_status_changes check (from_status is distinct from to_status)
);

create index booking_events_booking_id_idx on public.booking_events (booking_id, id);
create index booking_events_actor_id_idx on public.booking_events (actor_id);

-- ---------------------------------------------------------------------------------------------
-- booking_status_transitions: the state machine (booking-engine.md §1.1), read-only reference data
-- identical to @salonix/domain BOOKING_TRANSITIONS. Creation statuses are not transitions.
-- ---------------------------------------------------------------------------------------------
create table public.booking_status_transitions (
  from_status public.booking_status not null,
  to_status public.booking_status not null,
  actor_kind public.booking_actor not null,
  primary key (from_status, to_status, actor_kind)
);

comment on table public.booking_status_transitions is
  'Permitted booking status changes per actor kind (docs/database/booking-engine.md §1.1). Checked by transition_booking().';

insert into public.booking_status_transitions (from_status, to_status, actor_kind) values
  ('pending', 'confirmed', 'salon'),
  ('pending', 'rejected', 'salon'),
  ('pending', 'cancelled', 'customer'),
  ('pending', 'cancelled', 'admin'),
  ('pending', 'expired', 'system'),
  ('confirmed', 'cancelled', 'customer'),
  ('confirmed', 'cancelled', 'salon'),
  ('confirmed', 'cancelled', 'admin'),
  ('confirmed', 'completed', 'salon'),
  ('confirmed', 'no_show', 'salon');

-- ---------------------------------------------------------------------------------------------
-- client_service_history: "what we did last time", written by salon members
-- ---------------------------------------------------------------------------------------------
create table public.client_service_history (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons (id) on delete cascade,
  client_profile_id uuid not null,
  booking_id uuid,
  staff_id uuid,
  notes text,
  shared_with_client boolean not null default false,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint client_service_history_client_profile_fk foreign key (salon_id, client_profile_id)
    references public.client_salon_profiles (salon_id, id) on delete cascade,
  constraint client_service_history_booking_fk foreign key (salon_id, booking_id)
    references public.bookings (salon_id, id) on delete set null (booking_id),
  constraint client_service_history_staff_fk foreign key (salon_id, staff_id)
    references public.staff (salon_id, id) on delete set null (staff_id),
  constraint client_service_history_notes_length check (char_length(notes) <= 2000)
);

create index client_service_history_salon_id_client_profile_id_idx
  on public.client_service_history (salon_id, client_profile_id);
create index client_service_history_salon_id_booking_id_idx
  on public.client_service_history (salon_id, booking_id);
create index client_service_history_salon_id_staff_id_idx
  on public.client_service_history (salon_id, staff_id);
create index client_service_history_created_by_idx on public.client_service_history (created_by);

create trigger client_service_history_set_updated_at
  before update on public.client_service_history
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- RLS helper: is a client profile the caller's own (customer side of a salon CRM record)?
-- security definer: customers cannot read client_salon_profiles themselves.
-- ---------------------------------------------------------------------------------------------
create function private.is_own_client_profile(p_client_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.client_salon_profiles p
    where p.id = p_client_profile_id
      and p.customer_id = (select auth.uid())
  );
$$;

revoke all on function private.is_own_client_profile(uuid) from public;
grant execute on function private.is_own_client_profile(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------------------------
alter table public.client_salon_profiles enable row level security;
alter table public.bookings enable row level security;
alter table public.booking_services enable row level security;
alter table public.booking_events enable row level security;
alter table public.booking_status_transitions enable row level security;
alter table public.client_service_history enable row level security;

-- client_salon_profiles: salon members (owner, manager, staff); platform admins read (support).
-- Customers do not see the salon's CRM record. Rows are created by the booking RPCs only.
create policy client_salon_profiles_select_members on public.client_salon_profiles
  for select to authenticated
  using (private.is_salon_member(salon_id) or (select private.is_platform_admin()));

create policy client_salon_profiles_update_members on public.client_salon_profiles
  for update to authenticated
  using (private.is_salon_member(salon_id))
  with check (private.is_salon_member(salon_id));

-- bookings: the customer's own, every booking of a salon the caller belongs to, all for admins.
create policy bookings_select on public.bookings
  for select to authenticated
  using (
    customer_id = (select auth.uid())
    or private.is_salon_member(salon_id)
    or (select private.is_platform_admin())
  );

-- booking_services / booking_events: visible exactly when the booking is visible (the subquery
-- runs under the bookings policy above).
create policy booking_services_select on public.booking_services
  for select to authenticated
  using (exists (select 1 from public.bookings b where b.id = booking_services.booking_id));

create policy booking_events_select on public.booking_events
  for select to authenticated
  using (exists (select 1 from public.bookings b where b.id = booking_events.booking_id));

-- booking_status_transitions: public reference data.
create policy booking_status_transitions_select on public.booking_status_transitions
  for select to anon, authenticated
  using (true);

-- client_service_history: members read and write; owner/manager delete; the client reads the
-- entries shared with them.
create policy client_service_history_select on public.client_service_history
  for select to authenticated
  using (
    private.is_salon_member(salon_id)
    or (select private.is_platform_admin())
    or (shared_with_client and private.is_own_client_profile(client_profile_id))
  );

create policy client_service_history_insert_members on public.client_service_history
  for insert to authenticated
  with check (
    private.is_salon_member(salon_id)
    and (
      booking_id is null
      or exists (
        select 1
        from public.bookings b
        where b.id = client_service_history.booking_id
          and b.client_profile_id = client_service_history.client_profile_id
      )
    )
  );

create policy client_service_history_update_members on public.client_service_history
  for update to authenticated
  using (private.is_salon_member(salon_id))
  with check (private.is_salon_member(salon_id));

create policy client_service_history_delete_owner_manager on public.client_service_history
  for delete to authenticated
  using (private.has_salon_role(salon_id, '{owner,manager}'::public.salon_member_role[]));

-- ---------------------------------------------------------------------------------------------
-- Grants (phase-2-contracts.md §3). No insert/update/delete on bookings, booking_services or
-- booking_events for any API role: booking-engine.md §3 #3.
-- ---------------------------------------------------------------------------------------------
revoke all on table public.client_salon_profiles, public.bookings, public.booking_services,
  public.booking_events, public.booking_status_transitions, public.client_service_history
  from anon, authenticated;
revoke all on sequence public.booking_events_id_seq from anon, authenticated;

grant select on table public.client_salon_profiles to authenticated;
grant update (display_name, phone, email, notes, preferences)
  on table public.client_salon_profiles to authenticated;

grant select on table public.bookings, public.booking_services, public.booking_events
  to authenticated;

grant select on table public.booking_status_transitions to anon, authenticated;

grant select, delete on table public.client_service_history to authenticated;
grant insert (salon_id, client_profile_id, booking_id, staff_id, notes, shared_with_client)
  on table public.client_service_history to authenticated;
grant update (notes, shared_with_client) on table public.client_service_history to authenticated;
