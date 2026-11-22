-- Phase 2 booking engine: notifications outbox writer, pending expiry, create_booking,
-- create_salon_booking and transition_booking.
-- Contract: docs/database/phase-2-contracts.md §4.3–4.6 and §5, docs/database/booking-engine.md.
--
-- Concurrency (booking-engine.md §3, phase-2-contracts.md §9.1):
--   * per-creator advisory lock (limits, idempotency and OVERLAPPING_BOOKING checks cannot race);
--   * exclusion constraint bookings_no_overlap, each candidate insert in a sub-block catching
--     exclusion_violation (23P01), default READ COMMITTED;
--   * transition_booking locks the booking row (select … for update);
--   * in addition, writers that can create or keep an active booking on a staff member take a
--     per-staff advisory lock first (sorted by id; order: creator lock → staff locks → booking
--     rows). Two concurrent conflicting inserts would otherwise wait on each other inside the
--     exclusion check and one would fail with deadlock_detected (40P01) instead of the
--     documented SLOT_UNAVAILABLE.

-- ---------------------------------------------------------------------------------------------
-- Identity: auth.uid() of a real, non-anonymous, non-deleted user, else null.
-- ---------------------------------------------------------------------------------------------
create function private.current_user_id()
returns uuid
language sql
stable
set search_path = ''
as $$
  select u.id
  from auth.users u
  where u.id = (select auth.uid())
    and coalesce((select auth.jwt()) ->> 'is_anonymous', 'false') <> 'true'
    and not coalesce(u.is_anonymous, false)
    and u.deleted_at is null;
$$;

-- Trimmed text, null when empty.
create function private.clean_text(p_value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(pg_catalog.regexp_replace(p_value, '^[[:space:]]+|[[:space:]]+$', '', 'g'), '');
$$;

-- ---------------------------------------------------------------------------------------------
-- Advisory locks (transaction scoped)
-- ---------------------------------------------------------------------------------------------
create function private.lock_booking_creator(p_user_id uuid)
returns void
language sql
set search_path = ''
as $$
  select pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('salonix:booking:customer:' || p_user_id::text, 0));
$$;

create function private.lock_booking_staff(p_staff_ids uuid[])
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_staff_id uuid;
begin
  for v_staff_id in
    select distinct s.id from pg_catalog.unnest(p_staff_ids) as s (id) where s.id is not null order by s.id
  loop
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('salonix:booking:staff:' || v_staff_id::text, 0));
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- notify_booking: one notifications row per recipient and one e-mail outbox row per recipient
-- with an e-mail address whose preference for the event is not disabled (in-app always).
-- Recipients and channels follow booking-engine.md §6:
--   requested: customer + salon (in-app, e-mail)    confirmed: customer; salon only when the
--   booking was confirmed at creation by the customer (automatic mode) (in-app, e-mail)
--   rejected: customer (in-app, e-mail)             cancelled: the other party; both when an
--   admin cancelled (in-app, e-mail)                expired: customer + salon (in-app only)
--   reminder: customer (in-app, e-mail)             completed: customer (in-app only)
-- "salon" = owner, managers and the assigned staff member when they have an account.
-- The audience of confirmed/cancelled is derived from the booking's latest booking_events row,
-- so callers write the event first. Returns the number of notifications inserted (reminders
-- already queued for the same booking, user and kind are skipped by a unique index).
-- ---------------------------------------------------------------------------------------------
create function private.notify_booking(
  p_booking_id uuid,
  p_type public.notification_type,
  p_reminder text default null
)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
  v_salon_name text;
  v_salon_slug text;
  v_timezone text;
  v_client_name text;
  v_last_actor public.booking_actor;
  v_last_from public.booking_status;
  v_to_customer boolean := false;
  v_to_salon boolean := false;
  v_payload jsonb;
  v_count integer;
begin
  select * into v_booking from public.bookings b where b.id = p_booking_id;
  if not found or p_type is null then
    return 0;
  end if;

  select s.name, s.slug, s.timezone
  into v_salon_name, v_salon_slug, v_timezone
  from public.salons s
  where s.id = v_booking.salon_id;

  select p.display_name into v_client_name
  from public.client_salon_profiles p
  where p.id = v_booking.client_profile_id;

  select e.actor_kind, e.from_status
  into v_last_actor, v_last_from
  from public.booking_events e
  where e.booking_id = p_booking_id
  order by e.id desc
  limit 1;

  case p_type
    when 'booking_requested' then
      v_to_customer := true;
      v_to_salon := true;
    when 'booking_confirmed' then
      v_to_customer := true;
      v_to_salon := coalesce(v_last_from is null and v_last_actor = 'customer', false);
    when 'booking_rejected' then
      v_to_customer := true;
    when 'booking_cancelled' then
      v_to_customer := coalesce(v_last_actor in ('salon', 'admin'), false);
      v_to_salon := coalesce(v_last_actor in ('customer', 'admin'), false);
    when 'booking_expired' then
      v_to_customer := true;
      v_to_salon := true;
    when 'booking_reminder' then
      v_to_customer := true;
    when 'booking_completed' then
      v_to_customer := true;
  end case;

  -- No data the recipient may not see: client_name is added for salon recipients only.
  -- start_local is the salon wall-clock start computed here (the e-mail renderer never converts
  -- time zones itself).
  v_payload := pg_catalog.jsonb_build_object(
    'booking_id', v_booking.id,
    'status', v_booking.status,
    'salon_name', v_salon_name,
    'salon_slug', v_salon_slug,
    'start_at', pg_catalog.to_char(v_booking.start_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'end_at', pg_catalog.to_char(v_booking.end_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'timezone', v_timezone,
    'start_local', pg_catalog.to_char(v_booking.start_at at time zone v_timezone, 'YYYY-MM-DD"T"HH24:MI'),
    'services', coalesce(
      (
        select pg_catalog.jsonb_agg(bs.service_name order by bs.position)
        from public.booking_services bs
        where bs.booking_id = v_booking.id
      ),
      '[]'::jsonb
    )
  );

  if p_type in ('booking_cancelled', 'booking_rejected') then
    v_payload := v_payload || pg_catalog.jsonb_build_object('reason', v_booking.cancellation_reason);
  end if;

  if p_type = 'booking_reminder' then
    v_payload := v_payload || pg_catalog.jsonb_build_object('reminder', p_reminder);
  end if;

  with recipients as (
    select v_booking.customer_id as user_id, 'customer'::text as audience
    where v_to_customer and v_booking.customer_id is not null
    union
    select m.user_id, 'salon'::text
    from public.salon_members m
    where v_to_salon
      and m.salon_id = v_booking.salon_id
      and m.role in ('owner', 'manager')
    union
    select st.user_id, 'salon'::text
    from public.staff st
    where v_to_salon
      and st.id = v_booking.staff_id
      and st.user_id is not null
  ),
  inserted as (
    insert into public.notifications (user_id, type, booking_id, payload)
    select
      r.user_id,
      p_type,
      v_booking.id,
      v_payload
        || pg_catalog.jsonb_build_object('audience', r.audience)
        || case
             when r.audience = 'salon' then pg_catalog.jsonb_build_object('client_name', v_client_name)
             else '{}'::jsonb
           end
    from recipients r
    on conflict do nothing
    returning id, user_id
  ),
  deliveries as (
    insert into public.notification_deliveries (notification_id, channel)
    select i.id, 'email'
    from inserted i
    join auth.users u on u.id = i.user_id
    where p_type in (
        'booking_requested', 'booking_confirmed', 'booking_rejected', 'booking_cancelled',
        'booking_reminder'
      )
      and nullif(u.email, '') is not null
      and not exists (
        select 1
        from public.notification_preferences np
        where np.user_id = i.user_id
          and np.channel = 'email'
          and np.event_type = p_type
          and not np.enabled
      )
    returning notification_id
  )
  select count(*)::integer into v_count from inserted;

  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Pending expiry (booking-engine.md §4). apply_booking_expiry changes the given rows that are
-- still pending and due, then writes exactly one system event and the booking_expired
-- notifications per changed row. Callers lock the rows first.
-- ---------------------------------------------------------------------------------------------
create function private.apply_booking_expiry(p_booking_ids uuid[])
returns integer
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_expired uuid[];
  v_booking_id uuid;
begin
  if coalesce(pg_catalog.cardinality(p_booking_ids), 0) = 0 then
    return 0;
  end if;

  with expired as (
    update public.bookings b
    set status = 'expired',
        status_changed_at = pg_catalog.now()
    where b.id = any (p_booking_ids)
      and b.status = 'pending'
      and b.expires_at <= pg_catalog.now()
    returning b.id
  ),
  events as (
    insert into public.booking_events (booking_id, from_status, to_status, actor_id, actor_kind)
    select x.id, 'pending', 'expired', null, 'system'
    from expired x
    returning booking_id
  )
  select pg_catalog.array_agg(e.booking_id order by e.booking_id) into v_expired from events e;

  if v_expired is not null then
    foreach v_booking_id in array v_expired loop
      perform private.notify_booking(v_booking_id, 'booking_expired');
    end loop;
  end if;

  return coalesce(pg_catalog.cardinality(v_expired), 0);
end;
$$;

-- pg_cron entry point: idempotent and concurrent-safe (skip locked: rows another transaction is
-- confirming or expiring are left alone; a second run changes nothing).
create function private.expire_due_bookings(p_limit integer default 500)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  select pg_catalog.array_agg(d.id)
  into v_ids
  from (
    select b.id
    from public.bookings b
    where b.status = 'pending'
      and b.expires_at <= pg_catalog.now()
    order by b.expires_at
    limit greatest(coalesce(p_limit, 500), 0)
    for update skip locked
  ) d;

  return private.apply_booking_expiry(v_ids);
end;
$$;

-- In-transaction cleanup used by the create paths: stale pending bookings of the candidates that
-- overlap [p_start, p_end). Waits for row locks (ordered by id) instead of skipping, so a
-- concurrent approval of a stale request (which raises BOOKING_EXPIRED) never makes the new
-- booking fail spuriously.
create function private.expire_overlapping_pending(
  p_staff_ids uuid[],
  p_start timestamptz,
  p_end timestamptz
)
returns integer
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  select pg_catalog.array_agg(d.id)
  into v_ids
  from (
    select b.id
    from public.bookings b
    where b.staff_id = any (p_staff_ids)
      and b.status = 'pending'
      and b.expires_at <= pg_catalog.now()
      and tstzrange(b.start_at, b.blocked_until, '[)') && tstzrange(p_start, p_end, '[)')
    order by b.id
    for update
  ) d;

  return private.apply_booking_expiry(v_ids);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Candidates for a start: the given staff members whose working windows contain
-- [p_start, p_blocked_until), least busy that local day first, then sort_order, then id.
-- ---------------------------------------------------------------------------------------------
create function private.booking_candidates(
  p_salon_id uuid,
  p_staff_ids uuid[],
  p_local_date date,
  p_start timestamptz,
  p_blocked_until timestamptz
)
returns uuid[]
language sql
stable
set search_path = ''
as $$
  with salon as (
    select private.local_day_range(p_local_date, s.timezone) as day
    from public.salons s
    where s.id = p_salon_id
  )
  select coalesce(pg_catalog.array_agg(c.id order by c.day_bookings, c.sort_order, c.id), '{}'::uuid[])
  from (
    select st.id, st.sort_order,
      (
        select count(*)
        from public.bookings b, salon
        where b.staff_id = st.id
          and b.status in ('pending', 'confirmed')
          and (b.status = 'confirmed' or b.expires_at > pg_catalog.now())
          and b.start_at <@ salon.day
      ) as day_bookings
    from public.staff st
    where st.id = any (p_staff_ids)
      and st.salon_id = p_salon_id
      and tstzrange(p_start, p_blocked_until, '[)')
        <@ private.staff_working_windows(p_salon_id, st.id, p_local_date)
  ) c;
$$;

-- ---------------------------------------------------------------------------------------------
-- Shared insert step: tries the candidates in order, each insert in its own sub-block; an
-- exclusion violation (slot taken) moves on to the next candidate. Returns null when every
-- candidate is taken. Writes booking_services snapshots and the creation event.
-- ---------------------------------------------------------------------------------------------
create function private.insert_booking(
  p_candidates uuid[],
  p_booking public.bookings,
  p_service_ids uuid[],
  p_actor_kind public.booking_actor
)
returns public.bookings
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_staff_id uuid;
  v_booking public.bookings;
begin
  foreach v_staff_id in array p_candidates loop
    begin
      insert into public.bookings (
        salon_id, staff_id, client_profile_id, customer_id, start_at, end_at, blocked_until,
        status, booking_mode, source, customer_note, total_price_minor, total_duration_minutes,
        currency, expires_at, idempotency_key, request_hash, created_by
      )
      values (
        p_booking.salon_id, v_staff_id, p_booking.client_profile_id, p_booking.customer_id,
        p_booking.start_at, p_booking.end_at, p_booking.blocked_until, p_booking.status,
        p_booking.booking_mode, p_booking.source, p_booking.customer_note,
        p_booking.total_price_minor, p_booking.total_duration_minutes, p_booking.currency,
        p_booking.expires_at, p_booking.idempotency_key, p_booking.request_hash,
        p_booking.created_by
      )
      returning * into v_booking;
      exit;
    exception
      when exclusion_violation then
        v_booking := null;
    end;
  end loop;

  if v_booking.id is null then
    return null;
  end if;

  insert into public.booking_services (
    booking_id, position, service_id, service_name, price_type, price_minor, duration_minutes,
    buffer_minutes
  )
  select v_booking.id, x.ordinal, sv.id, sv.name, sv.price_type, sv.price_minor,
    sv.duration_minutes, sv.buffer_minutes
  from pg_catalog.unnest(p_service_ids) with ordinality as x (id, ordinal)
  join public.services sv on sv.id = x.id;

  insert into public.booking_events (booking_id, from_status, to_status, actor_id, actor_kind)
  values (v_booking.id, null, v_booking.status, v_booking.created_by, p_actor_kind);

  return v_booking;
end;
$$;

revoke all on function private.current_user_id() from public;
revoke all on function private.clean_text(text) from public;
revoke all on function private.lock_booking_creator(uuid) from public;
revoke all on function private.lock_booking_staff(uuid[]) from public;
revoke all on function private.notify_booking(uuid, public.notification_type, text) from public;
revoke all on function private.apply_booking_expiry(uuid[]) from public;
revoke all on function private.expire_due_bookings(integer) from public;
revoke all on function private.expire_overlapping_pending(uuid[], timestamptz, timestamptz) from public;
revoke all on function private.booking_candidates(uuid, uuid[], date, timestamptz, timestamptz) from public;
revoke all on function private.insert_booking(uuid[], public.bookings, uuid[], public.booking_actor)
  from public;

-- ---------------------------------------------------------------------------------------------
-- create_booking (customer). Order of checks: phase-2-contracts.md §4.3.
-- ---------------------------------------------------------------------------------------------
create function public.create_booking(
  p_salon_id uuid,
  p_service_ids uuid[],
  p_start_at timestamptz,
  p_staff_id uuid default null,
  p_customer_note text default null,
  p_idempotency_key uuid default null,
  p_source public.booking_source default 'marketplace_web'
)
returns public.bookings
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c_max_created_per_hour constant integer := 10;
  c_max_active_per_salon constant integer := 3;
  v_uid uuid;
  v_source public.booking_source := coalesce(p_source, 'marketplace_web');
  v_note text := private.clean_text(p_customer_note);
  v_hash text;
  v_existing public.bookings;
  v_salon public.salons;
  v_services record;
  v_local_date date;
  v_eligible uuid[];
  v_candidates uuid[];
  v_new public.bookings;
  v_booking public.bookings;
  v_full_name text;
  v_phone text;
  v_email text;
begin
  v_uid := private.current_user_id();
  if v_uid is null or v_source = 'salon_dashboard' then
    raise sqlstate 'PT403' using message = 'NOT_AUTHORIZED';
  end if;

  -- Normalised request: salon, sorted distinct services, start, staff, note, source.
  v_hash := pg_catalog.md5(pg_catalog.jsonb_build_array(
    'create_booking',
    p_salon_id,
    (select pg_catalog.array_agg(distinct s.id order by s.id) from pg_catalog.unnest(p_service_ids) as s (id)),
    extract(epoch from p_start_at),
    p_staff_id,
    v_note,
    v_source
  )::text);

  perform private.lock_booking_creator(v_uid);

  if p_idempotency_key is not null then
    select * into v_existing
    from public.bookings b
    where b.created_by = v_uid
      and b.idempotency_key = p_idempotency_key;
    if found then
      if v_existing.request_hash is not distinct from v_hash then
        return v_existing;
      end if;
      raise sqlstate 'PT409' using message = 'IDEMPOTENCY_KEY_REUSED';
    end if;
  end if;

  if (
    select count(*)
    from public.bookings b
    where b.created_by = v_uid
      and b.source <> 'salon_dashboard'
      and b.created_at > pg_catalog.now() - interval '1 hour'
  ) >= c_max_created_per_hour then
    raise sqlstate 'PT429' using message = 'RATE_LIMITED';
  end if;

  if (
    select count(*)
    from public.bookings b
    where b.customer_id = v_uid
      and b.salon_id = p_salon_id
      and b.start_at > pg_catalog.now()
      and b.status in ('pending', 'confirmed')
      and (b.status = 'confirmed' or b.expires_at > pg_catalog.now())
  ) >= c_max_active_per_salon then
    raise sqlstate 'PT429' using message = 'TOO_MANY_PENDING';
  end if;

  select * into v_salon from public.salons s where s.id = p_salon_id;
  if not found or v_salon.status <> 'published' or v_salon.deleted_at is not null then
    raise sqlstate 'PT422' using message = 'SALON_NOT_BOOKABLE';
  end if;

  select * into v_services from private.check_booking_services(p_salon_id, p_service_ids);

  if pg_catalog.char_length(v_note) > 500 then
    raise sqlstate 'PT422' using message = 'INVALID_NOTE';
  end if;

  if p_start_at is null
    or not private.is_on_slot_grid(p_start_at, v_salon.timezone, v_salon.slot_interval_minutes)
  then
    raise sqlstate 'PT422' using message = 'INVALID_START';
  end if;

  if p_start_at < pg_catalog.now() + make_interval(mins => v_salon.min_lead_time_minutes) then
    raise sqlstate 'PT422' using message = 'LEAD_TIME_VIOLATION';
  end if;

  v_local_date := (p_start_at at time zone v_salon.timezone)::date;
  if v_local_date > (pg_catalog.now() at time zone v_salon.timezone)::date + v_salon.max_advance_days then
    raise sqlstate 'PT422' using message = 'BEYOND_BOOKING_HORIZON';
  end if;

  v_new.salon_id := p_salon_id;
  v_new.customer_id := v_uid;
  v_new.start_at := p_start_at;
  v_new.end_at := p_start_at + make_interval(mins => v_services.duration_minutes);
  v_new.blocked_until := v_new.end_at + make_interval(mins => v_services.buffer_minutes);

  -- The caller cannot hold two appointments at the same time, at any salon (customer time, buffer
  -- excluded). Checked under the per-customer lock taken above, so concurrent double submits
  -- (no idempotency key, any staff) cannot both pass.
  if exists (
    select 1
    from public.bookings b
    where b.customer_id = v_uid
      and b.status in ('pending', 'confirmed')
      and (b.status = 'confirmed' or b.expires_at > pg_catalog.now())
      and b.start_at < v_new.end_at
      and b.end_at > v_new.start_at
  ) then
    raise sqlstate 'PT409' using message = 'OVERLAPPING_BOOKING';
  end if;

  v_eligible := private.eligible_staff(p_salon_id, v_services.service_ids);
  if p_staff_id is not null then
    if not (p_staff_id = any (v_eligible)) then
      raise sqlstate 'PT422' using message = 'STAFF_NOT_ELIGIBLE';
    end if;
    v_eligible := array[p_staff_id];
  end if;

  v_candidates := private.booking_candidates(
    p_salon_id, v_eligible, v_local_date, v_new.start_at, v_new.blocked_until);
  if pg_catalog.cardinality(v_candidates) = 0 then
    raise sqlstate 'PT422' using message = 'OUTSIDE_WORKING_HOURS';
  end if;

  perform private.lock_booking_staff(v_candidates);
  perform private.expire_overlapping_pending(v_candidates, v_new.start_at, v_new.blocked_until);

  -- Effective mode (private.check_booking_services): manual if any selected service's mode —
  -- its override, else the salon's mode — is manual.
  v_new.booking_mode := v_services.effective_mode;
  if v_new.booking_mode = 'manual' then
    v_new.status := 'pending';
    v_new.expires_at := least(
      pg_catalog.now() + make_interval(mins => v_salon.pending_expiry_minutes), v_new.start_at);
  else
    v_new.status := 'confirmed';
    v_new.expires_at := null;
  end if;

  -- Contact snapshot shared with the salon at booking time.
  select pr.full_name, pr.phone into v_full_name, v_phone from public.profiles pr where pr.id = v_uid;
  select u.email into v_email from auth.users u where u.id = v_uid;

  insert into public.client_salon_profiles (salon_id, customer_id, display_name, phone, email)
  values (
    p_salon_id,
    v_uid,
    coalesce(
      private.clean_text(v_full_name),
      pg_catalog.left(private.clean_text(pg_catalog.split_part(v_email, '@', 1)), 120)
    ),
    v_phone,
    private.clean_text(v_email)
  )
  on conflict (salon_id, customer_id) where customer_id is not null do update
    set display_name = excluded.display_name,
        phone = excluded.phone,
        email = excluded.email
  returning id into v_new.client_profile_id;

  v_new.source := v_source;
  v_new.customer_note := v_note;
  v_new.total_price_minor := v_services.total_price_minor;
  v_new.total_duration_minutes := v_services.duration_minutes;
  v_new.currency := coalesce(v_services.currency, 'MAD');
  v_new.idempotency_key := p_idempotency_key;
  v_new.request_hash := v_hash;
  v_new.created_by := v_uid;

  v_booking := private.insert_booking(v_candidates, v_new, v_services.service_ids, 'customer');
  if v_booking.id is null then
    raise sqlstate 'PT409' using message = 'SLOT_UNAVAILABLE';
  end if;

  perform private.notify_booking(
    v_booking.id,
    case
      when v_booking.status = 'pending' then 'booking_requested'
      else 'booking_confirmed'
    end::public.notification_type
  );

  return v_booking;
end;
$$;

comment on function public.create_booking(uuid, uuid[], timestamptz, uuid, text, uuid, public.booking_source) is
  'Customer booking. Errors (first failing check wins): NOT_AUTHORIZED (PT403), IDEMPOTENCY_KEY_REUSED (PT409), RATE_LIMITED, TOO_MANY_PENDING (PT429), SALON_NOT_BOOKABLE, SERVICE_NOT_AVAILABLE, INVALID_NOTE, INVALID_START, LEAD_TIME_VIOLATION, BEYOND_BOOKING_HORIZON (PT422), OVERLAPPING_BOOKING (PT409), STAFF_NOT_ELIGIBLE, OUTSIDE_WORKING_HOURS (PT422), SLOT_UNAVAILABLE (PT409).';

revoke all on function public.create_booking(uuid, uuid[], timestamptz, uuid, text, uuid, public.booking_source)
  from public, anon, authenticated;
grant execute on function public.create_booking(uuid, uuid[], timestamptz, uuid, text, uuid, public.booking_source)
  to authenticated;

-- ---------------------------------------------------------------------------------------------
-- create_salon_booking (walk-in / phone booking by an owner or manager). Always confirmed; lead
-- time and horizon are not applied; grid, working hours, exceptions and overlap are.
-- ---------------------------------------------------------------------------------------------
create function public.create_salon_booking(
  p_salon_id uuid,
  p_service_ids uuid[],
  p_start_at timestamptz,
  p_staff_id uuid,
  p_client_name text,
  p_client_phone text default null,
  p_note text default null,
  p_idempotency_key uuid default null
)
returns public.bookings
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_name text := private.clean_text(p_client_name);
  v_phone text := private.clean_text(p_client_phone);
  v_note text := private.clean_text(p_note);
  v_hash text;
  v_existing public.bookings;
  v_salon public.salons;
  v_services record;
  v_local_date date;
  v_candidates uuid[];
  v_new public.bookings;
  v_booking public.bookings;
begin
  v_uid := private.current_user_id();
  if v_uid is null or not exists (
    select 1
    from public.salon_members m
    where m.salon_id = p_salon_id
      and m.user_id = v_uid
      and m.role in ('owner', 'manager')
  ) then
    raise sqlstate 'PT403' using message = 'NOT_AUTHORIZED';
  end if;

  v_hash := pg_catalog.md5(pg_catalog.jsonb_build_array(
    'create_salon_booking',
    p_salon_id,
    (select pg_catalog.array_agg(distinct s.id order by s.id) from pg_catalog.unnest(p_service_ids) as s (id)),
    extract(epoch from p_start_at),
    p_staff_id,
    v_name,
    v_phone,
    v_note
  )::text);

  perform private.lock_booking_creator(v_uid);

  if p_idempotency_key is not null then
    select * into v_existing
    from public.bookings b
    where b.created_by = v_uid
      and b.idempotency_key = p_idempotency_key;
    if found then
      if v_existing.request_hash is not distinct from v_hash then
        return v_existing;
      end if;
      raise sqlstate 'PT409' using message = 'IDEMPOTENCY_KEY_REUSED';
    end if;
  end if;

  -- Draft salons are allowed (appointments entered before publishing).
  select * into v_salon from public.salons s where s.id = p_salon_id;
  if not found or v_salon.status = 'suspended' or v_salon.deleted_at is not null then
    raise sqlstate 'PT422' using message = 'SALON_NOT_BOOKABLE';
  end if;

  select * into v_services from private.check_booking_services(p_salon_id, p_service_ids);

  if pg_catalog.char_length(v_note) > 500 then
    raise sqlstate 'PT422' using message = 'INVALID_NOTE';
  end if;

  if v_name is null
    or pg_catalog.char_length(v_name) > 120
    or (v_phone is not null and v_phone !~ '^\+[1-9][0-9]{6,14}$')
  then
    raise sqlstate 'PT422' using message = 'INVALID_CLIENT';
  end if;

  if p_start_at is null
    or not private.is_on_slot_grid(p_start_at, v_salon.timezone, v_salon.slot_interval_minutes)
  then
    raise sqlstate 'PT422' using message = 'INVALID_START';
  end if;

  if p_staff_id is null
    or not (p_staff_id = any (private.eligible_staff(p_salon_id, v_services.service_ids)))
  then
    raise sqlstate 'PT422' using message = 'STAFF_NOT_ELIGIBLE';
  end if;

  v_local_date := (p_start_at at time zone v_salon.timezone)::date;
  v_new.salon_id := p_salon_id;
  v_new.start_at := p_start_at;
  v_new.end_at := p_start_at + make_interval(mins => v_services.duration_minutes);
  v_new.blocked_until := v_new.end_at + make_interval(mins => v_services.buffer_minutes);

  v_candidates := private.booking_candidates(
    p_salon_id, array[p_staff_id], v_local_date, v_new.start_at, v_new.blocked_until);
  if pg_catalog.cardinality(v_candidates) = 0 then
    raise sqlstate 'PT422' using message = 'OUTSIDE_WORKING_HOURS';
  end if;

  perform private.lock_booking_staff(v_candidates);
  perform private.expire_overlapping_pending(v_candidates, v_new.start_at, v_new.blocked_until);

  -- Client profile: the salon's profile with the same phone when one is given, else a new one.
  if v_phone is not null then
    select p.id into v_new.client_profile_id
    from public.client_salon_profiles p
    where p.salon_id = p_salon_id
      and p.phone = v_phone
    order by p.created_at, p.id
    limit 1;
  end if;
  if v_new.client_profile_id is null then
    insert into public.client_salon_profiles (salon_id, display_name, phone)
    values (p_salon_id, v_name, v_phone)
    returning id into v_new.client_profile_id;
  end if;

  v_new.customer_id := null;
  v_new.status := 'confirmed';
  -- Snapshot of the effective mode (informational: salon bookings are always confirmed).
  v_new.booking_mode := v_services.effective_mode;
  v_new.source := 'salon_dashboard';
  v_new.customer_note := v_note;
  v_new.total_price_minor := v_services.total_price_minor;
  v_new.total_duration_minutes := v_services.duration_minutes;
  v_new.currency := coalesce(v_services.currency, 'MAD');
  v_new.expires_at := null;
  v_new.idempotency_key := p_idempotency_key;
  v_new.request_hash := v_hash;
  v_new.created_by := v_uid;

  v_booking := private.insert_booking(v_candidates, v_new, v_services.service_ids, 'salon');
  if v_booking.id is null then
    raise sqlstate 'PT409' using message = 'SLOT_UNAVAILABLE';
  end if;

  return v_booking;
end;
$$;

comment on function public.create_salon_booking(uuid, uuid[], timestamptz, uuid, text, text, text, uuid) is
  'Walk-in / phone booking by an owner or manager (confirmed, source salon_dashboard). Errors: NOT_AUTHORIZED (PT403), IDEMPOTENCY_KEY_REUSED (PT409), SALON_NOT_BOOKABLE, SERVICE_NOT_AVAILABLE, INVALID_NOTE, INVALID_CLIENT, INVALID_START, STAFF_NOT_ELIGIBLE, OUTSIDE_WORKING_HOURS (PT422), SLOT_UNAVAILABLE (PT409).';

revoke all on function public.create_salon_booking(uuid, uuid[], timestamptz, uuid, text, text, text, uuid)
  from public, anon, authenticated;
grant execute on function public.create_salon_booking(uuid, uuid[], timestamptz, uuid, text, text, text, uuid)
  to authenticated;

-- ---------------------------------------------------------------------------------------------
-- transition_booking (phase-2-contracts.md §4.5, booking-engine.md §1.1)
-- ---------------------------------------------------------------------------------------------
create function public.transition_booking(
  p_booking_id uuid,
  p_to_status public.booking_status,
  p_reason text default null
)
returns public.bookings
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_staff_id uuid;
  v_booking public.bookings;
  v_from public.booking_status;
  v_role public.salon_member_role;
  v_is_admin boolean;
  v_is_assigned_staff boolean;
  v_actor public.booking_actor;
  v_reason text := private.clean_text(p_reason);
  v_cutoff integer;
begin
  v_uid := private.current_user_id();
  if v_uid is null then
    raise sqlstate 'PT403' using message = 'NOT_AUTHORIZED';
  end if;

  -- An approval keeps the booking active: serialise it with booking creation on the same staff
  -- member (lock order: staff lock, then booking row; see the header).
  if p_to_status = 'confirmed' then
    select b.staff_id into v_staff_id from public.bookings b where b.id = p_booking_id;
    if v_staff_id is not null then
      perform private.lock_booking_staff(array[v_staff_id]);
    end if;
  end if;

  select * into v_booking from public.bookings b where b.id = p_booking_id for update;
  if not found then
    raise sqlstate 'PT404' using message = 'NOT_FOUND';
  end if;

  select m.role into v_role
  from public.salon_members m
  where m.salon_id = v_booking.salon_id
    and m.user_id = v_uid;

  v_is_admin := exists (
    select 1 from public.platform_roles pr where pr.user_id = v_uid and pr.role = 'admin'
  );

  if v_role is null and v_booking.customer_id is distinct from v_uid and not v_is_admin then
    raise sqlstate 'PT404' using message = 'NOT_FOUND';
  end if;

  v_is_assigned_staff := exists (
    select 1 from public.staff st where st.id = v_booking.staff_id and st.user_id = v_uid
  );

  if v_role in ('owner', 'manager')
    or (v_is_assigned_staff and p_to_status in ('completed', 'no_show'))
  then
    v_actor := 'salon';
  elsif v_booking.customer_id = v_uid then
    v_actor := 'customer';
  elsif v_is_admin then
    v_actor := 'admin';
  else
    -- A plain staff member asking for anything but completing/no-show of their own appointment.
    raise sqlstate 'PT403' using message = 'NOT_AUTHORIZED';
  end if;

  -- Idempotent: the current status is returned unchanged (no event, no notification).
  if p_to_status = v_booking.status then
    return v_booking;
  end if;

  if p_to_status is null or not exists (
    select 1
    from public.booking_status_transitions t
    where t.from_status = v_booking.status
      and t.to_status = p_to_status
      and t.actor_kind = v_actor
  ) then
    raise sqlstate 'PT409' using message = 'INVALID_TRANSITION';
  end if;

  -- Guards
  if v_booking.status = 'pending' and p_to_status = 'confirmed'
    and (v_booking.expires_at <= pg_catalog.now() or v_booking.start_at <= pg_catalog.now())
  then
    raise sqlstate 'PT409' using message = 'BOOKING_EXPIRED';
  end if;

  if v_actor = 'customer' and v_booking.status = 'confirmed' and p_to_status = 'cancelled' then
    select s.cancellation_cutoff_minutes into v_cutoff from public.salons s where s.id = v_booking.salon_id;
    if pg_catalog.now() > v_booking.start_at - make_interval(mins => v_cutoff) then
      raise sqlstate 'PT409' using message = 'CANCELLATION_WINDOW_CLOSED';
    end if;
  end if;

  if p_to_status in ('completed', 'no_show') and pg_catalog.now() < v_booking.start_at then
    raise sqlstate 'PT409' using message = 'APPOINTMENT_NOT_STARTED';
  end if;

  if v_actor = 'salon' and v_booking.status = 'confirmed' and p_to_status = 'cancelled'
    and pg_catalog.now() >= v_booking.end_at
  then
    raise sqlstate 'PT409' using message = 'INVALID_TRANSITION';
  end if;

  if pg_catalog.char_length(v_reason) > 300 then
    raise sqlstate 'PT422' using message = 'INVALID_REASON';
  end if;

  if p_to_status = 'cancelled' and v_actor in ('salon', 'admin') and v_reason is null then
    raise sqlstate 'PT422' using message = 'REASON_REQUIRED';
  end if;

  v_from := v_booking.status;

  update public.bookings b
  set status = p_to_status,
      status_changed_at = pg_catalog.now(),
      cancellation_reason = case
        when p_to_status in ('cancelled', 'rejected') then v_reason
        else b.cancellation_reason
      end
  where b.id = v_booking.id
  returning * into v_booking;

  insert into public.booking_events (booking_id, from_status, to_status, actor_id, actor_kind, reason)
  values (v_booking.id, v_from, p_to_status, v_uid, v_actor, v_reason);

  if v_actor = 'admin' then
    perform private.write_audit_log(
      'booking.status_changed',
      'booking',
      v_booking.id,
      v_booking.salon_id,
      pg_catalog.jsonb_build_object('from', v_from, 'to', p_to_status, 'reason', v_reason)
    );
  end if;

  if p_to_status = 'completed' then
    update public.client_salon_profiles p
    set first_visit_at = least(coalesce(p.first_visit_at, v_booking.start_at), v_booking.start_at),
        last_visit_at = greatest(coalesce(p.last_visit_at, v_booking.start_at), v_booking.start_at)
    where p.id = v_booking.client_profile_id
      and p.salon_id = v_booking.salon_id;
  end if;

  if p_to_status in ('confirmed', 'rejected', 'cancelled', 'completed') then
    perform private.notify_booking(
      v_booking.id,
      case p_to_status
        when 'confirmed' then 'booking_confirmed'
        when 'rejected' then 'booking_rejected'
        when 'cancelled' then 'booking_cancelled'
        else 'booking_completed'
      end::public.notification_type
    );
  end if;

  return v_booking;
end;
$$;

comment on function public.transition_booking(uuid, public.booking_status, text) is
  'Booking status change by the customer, the salon or an admin. Errors: NOT_AUTHORIZED (PT403), NOT_FOUND (PT404), INVALID_TRANSITION, BOOKING_EXPIRED, CANCELLATION_WINDOW_CLOSED, APPOINTMENT_NOT_STARTED (PT409), INVALID_REASON, REASON_REQUIRED (PT422).';

revoke all on function public.transition_booking(uuid, public.booking_status, text)
  from public, anon, authenticated;
grant execute on function public.transition_booking(uuid, public.booking_status, text)
  to authenticated;
