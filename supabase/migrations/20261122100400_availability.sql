-- Phase 2 availability: shared private helpers and public.get_available_slots.
-- The same helpers validate a chosen start in create_booking / create_salon_booking, so the slot
-- list and the write path share one implementation.
-- Contract: docs/database/phase-2-contracts.md §4.2, docs/database/booking-engine.md §2.
-- Error contract: SALON_NOT_BOOKABLE, SERVICE_NOT_AVAILABLE, STAFF_NOT_ELIGIBLE (PT422).
--
-- Working windows of a staff member on a local date (salon time zone):
--   (staff hours, or salon hours when the staff member has no hours at all) ∩ salon hours
--   ∪ extra_hours exceptions (salon-wide or the staff member's)
--   − closure / time_off / break exceptions (salon-wide or the staff member's)
--   ∩ the local day [date 00:00, date + 1 00:00)
-- Local wall-clock times convert with (date + time) at time zone salons.timezone, so UTC offset
-- changes (Morocco: permanent UTC+0 since 2026-09-20) come from the tz database, never from code.
-- A start s is offered when [s, s + duration) lies inside a working window and
-- [s, s + duration + buffer) lies inside a free range (working windows − busy bookings).

-- ---------------------------------------------------------------------------------------------
-- The local day as a UTC range (23, 24 or 25 hours long).
-- ---------------------------------------------------------------------------------------------
create function private.local_day_range(p_local_date date, p_timezone text)
returns tstzrange
language sql
stable
set search_path = ''
as $$
  select tstzrange(
    (p_local_date + time '00:00') at time zone p_timezone,
    ((p_local_date + 1) + time '00:00') at time zone p_timezone,
    '[)'
  );
$$;

-- ---------------------------------------------------------------------------------------------
-- Is a start on the salon's clock grid (local minutes since midnight divisible by the interval,
-- whole minutes)?
-- ---------------------------------------------------------------------------------------------
create function private.is_on_slot_grid(p_start timestamptz, p_timezone text, p_interval_minutes integer)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(
    extract(second from p_start at time zone p_timezone) = 0
    and (
      extract(hour from p_start at time zone p_timezone)::integer * 60
      + extract(minute from p_start at time zone p_timezone)::integer
    ) % p_interval_minutes = 0,
    false
  );
$$;

-- ---------------------------------------------------------------------------------------------
-- Validates the selected services (1–5 distinct, active, not deleted, of this salon) and sums them
-- up. Raises SERVICE_NOT_AVAILABLE. service_ids keeps the caller's order (first occurrence).
-- effective_mode (phase-2-contracts.md §4.3, lead decision 2026-11-22): each service's mode is its
-- booking_mode_override when set, otherwise the salon's booking_mode; the booking is manual if any
-- selected service's mode is manual, automatic otherwise.
-- ---------------------------------------------------------------------------------------------
create function private.check_booking_services(
  p_salon_id uuid,
  p_service_ids uuid[],
  out service_ids uuid[],
  out duration_minutes integer,
  out buffer_minutes integer,
  out total_price_minor integer,
  out currency text,
  out effective_mode public.booking_mode
)
language plpgsql
stable
set search_path = ''
as $$
declare
  v_ids uuid[];
  v_found integer;
  v_duration integer;
  v_buffer integer;
  v_price integer;
  v_currency text;
  v_manual boolean;
begin
  if p_service_ids is null or pg_catalog.array_position(p_service_ids, null) is not null then
    raise sqlstate 'PT422' using message = 'SERVICE_NOT_AVAILABLE';
  end if;

  select pg_catalog.array_agg(u.id order by u.first_ordinal)
  into v_ids
  from (
    select x.id, min(x.ordinal) as first_ordinal
    from pg_catalog.unnest(p_service_ids) with ordinality as x (id, ordinal)
    group by x.id
  ) u;

  if coalesce(pg_catalog.cardinality(v_ids), 0) not between 1 and 5 then
    raise sqlstate 'PT422' using message = 'SERVICE_NOT_AVAILABLE';
  end if;

  select
    count(*)::integer,
    sum(sv.duration_minutes)::integer,
    max(sv.buffer_minutes)::integer,
    -- null when any price is on request (or, defensively, when currencies differ)
    case
      when bool_or(sv.price_type = 'on_request') or count(distinct sv.currency) > 1 then null
      else sum(sv.price_minor)::integer
    end,
    min(sv.currency)::text,
    coalesce(bool_or(coalesce(sv.booking_mode_override, s.booking_mode) = 'manual'), false)
  into v_found, v_duration, v_buffer, v_price, v_currency, v_manual
  from public.services sv
  join public.salons s on s.id = sv.salon_id
  where sv.id = any (v_ids)
    and sv.salon_id = p_salon_id
    and sv.is_active
    and sv.deleted_at is null;

  if v_found <> pg_catalog.cardinality(v_ids) then
    raise sqlstate 'PT422' using message = 'SERVICE_NOT_AVAILABLE';
  end if;

  service_ids := v_ids;
  duration_minutes := v_duration;
  buffer_minutes := v_buffer;
  total_price_minor := v_price;
  currency := v_currency;
  effective_mode := case when v_manual then 'manual' else 'automatic' end;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Staff able to perform every selected service: active, bookable, not deleted, of this salon.
-- Ordered by sort_order, id.
-- ---------------------------------------------------------------------------------------------
create function private.eligible_staff(p_salon_id uuid, p_service_ids uuid[])
returns uuid[]
language sql
stable
set search_path = ''
as $$
  select coalesce(pg_catalog.array_agg(st.id order by st.sort_order, st.id), '{}'::uuid[])
  from public.staff st
  where st.salon_id = p_salon_id
    and st.is_active
    and st.is_bookable
    and st.deleted_at is null
    and coalesce(pg_catalog.cardinality(p_service_ids), 0) > 0
    and not exists (
      select 1
      from pg_catalog.unnest(p_service_ids) as wanted (service_id)
      where not exists (
        select 1
        from public.staff_services ss
        where ss.staff_id = st.id
          and ss.service_id = wanted.service_id
      )
    );
$$;

-- ---------------------------------------------------------------------------------------------
-- Working windows of one staff member on one local date (see the header).
-- ---------------------------------------------------------------------------------------------
create function private.staff_working_windows(p_salon_id uuid, p_staff_id uuid, p_local_date date)
returns tstzmultirange
language plpgsql
stable
set search_path = ''
as $$
declare
  v_timezone text;
  v_weekday smallint;
  v_day tstzrange;
  v_salon_hours tstzmultirange;
  v_base tstzmultirange;
  v_extra tstzmultirange;
  v_removed tstzmultirange;
begin
  select s.timezone into v_timezone from public.salons s where s.id = p_salon_id;
  if v_timezone is null or p_local_date is null or p_staff_id is null then
    return '{}'::tstzmultirange;
  end if;

  v_weekday := extract(isodow from p_local_date)::smallint;
  v_day := private.local_day_range(p_local_date, v_timezone);

  select coalesce(
    range_agg(tstzrange(
      (p_local_date + h.opens_at) at time zone v_timezone,
      (p_local_date + h.closes_at) at time zone v_timezone,
      '[)'
    )),
    '{}'::tstzmultirange
  )
  into v_salon_hours
  from public.salon_hours h
  where h.salon_id = p_salon_id
    and h.weekday = v_weekday;

  -- A staff member without any staff_hours row inherits the salon's opening hours.
  if exists (select 1 from public.staff_hours sh where sh.staff_id = p_staff_id) then
    select coalesce(
      range_agg(tstzrange(
        (p_local_date + sh.starts_at) at time zone v_timezone,
        (p_local_date + sh.ends_at) at time zone v_timezone,
        '[)'
      )),
      '{}'::tstzmultirange
    )
    into v_base
    from public.staff_hours sh
    where sh.staff_id = p_staff_id
      and sh.weekday = v_weekday;
  else
    v_base := v_salon_hours;
  end if;

  select
    coalesce(
      range_agg(tstzrange(e.starts_at, e.ends_at, '[)')) filter (where e.kind = 'extra_hours'),
      '{}'::tstzmultirange
    ),
    coalesce(
      range_agg(tstzrange(e.starts_at, e.ends_at, '[)')) filter (where e.kind <> 'extra_hours'),
      '{}'::tstzmultirange
    )
  into v_extra, v_removed
  from public.availability_exceptions e
  where e.salon_id = p_salon_id
    and (e.staff_id is null or e.staff_id = p_staff_id)
    and tstzrange(e.starts_at, e.ends_at, '[)') && v_day;

  return (((v_base * v_salon_hours) + v_extra) - v_removed) * tstzmultirange(v_day);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Busy ranges of a staff member: [start_at, blocked_until) of confirmed bookings and of pending
-- bookings that have not expired yet (a stale pending row never blocks, even before the cron job
-- marks it expired).
-- ---------------------------------------------------------------------------------------------
create function private.staff_busy_ranges(p_staff_id uuid, p_range tstzrange)
returns tstzmultirange
language sql
stable
set search_path = ''
as $$
  select coalesce(range_agg(tstzrange(b.start_at, b.blocked_until, '[)')), '{}'::tstzmultirange)
  from public.bookings b
  where b.staff_id = p_staff_id
    and b.status in ('pending', 'confirmed')
    and (b.status = 'confirmed' or b.expires_at > pg_catalog.now())
    and tstzrange(b.start_at, b.blocked_until, '[)') && p_range;
$$;

-- ---------------------------------------------------------------------------------------------
-- Slots of the given staff members on a local date, before customer limits (lead time and
-- horizon are the caller's business: p_not_before carries the lead time).
-- ---------------------------------------------------------------------------------------------
create function private.available_slots(
  p_salon_id uuid,
  p_staff_ids uuid[],
  p_local_date date,
  p_duration_minutes integer,
  p_buffer_minutes integer,
  p_not_before timestamptz default '-infinity'
)
returns table (slot_staff_id uuid, slot_start timestamptz, slot_end timestamptz, slot_sort_order smallint)
language sql
stable
set search_path = ''
as $$
  with salon as (
    select s.timezone as tz, s.slot_interval_minutes::integer as step
    from public.salons s
    where s.id = p_salon_id
  ),
  local_day as (
    select salon.tz, salon.step, private.local_day_range(p_local_date, salon.tz) as r
    from salon
  ),
  -- Every 5 minutes from local midnight, kept when the local wall-clock time is on the grid
  -- (works on 23- and 25-hour days: both occurrences of a repeated hour are real instants).
  grid as (
    select g.instant
    from local_day d,
      pg_catalog.generate_series(lower(d.r), upper(d.r) - interval '5 minutes', interval '5 minutes')
        as g (instant)
    where (
        extract(hour from g.instant at time zone d.tz)::integer * 60
        + extract(minute from g.instant at time zone d.tz)::integer
      ) % d.step = 0
      and g.instant >= coalesce(p_not_before, '-infinity'::timestamptz)
  ),
  windows as (
    select st.id as staff_id, st.sort_order,
      private.staff_working_windows(p_salon_id, st.id, p_local_date) as working
    from public.staff st
    where st.id = any (p_staff_ids)
      and st.salon_id = p_salon_id
  ),
  free as (
    select w.staff_id, w.sort_order, w.working,
      w.working - private.staff_busy_ranges(w.staff_id, (select d.r from local_day d)) as available
    from windows w
    where not isempty(w.working)
  )
  select f.staff_id, g.instant, g.instant + make_interval(mins => p_duration_minutes), f.sort_order
  from free f
  cross join grid g
  where tstzrange(g.instant, g.instant + make_interval(mins => p_duration_minutes), '[)') <@ f.working
    and tstzrange(
      g.instant, g.instant + make_interval(mins => p_duration_minutes + p_buffer_minutes), '[)'
    ) <@ f.available
  order by g.instant, f.sort_order, f.staff_id;
$$;

revoke all on function private.local_day_range(date, text) from public;
revoke all on function private.is_on_slot_grid(timestamptz, text, integer) from public;
revoke all on function private.check_booking_services(uuid, uuid[]) from public;
revoke all on function private.eligible_staff(uuid, uuid[]) from public;
revoke all on function private.staff_working_windows(uuid, uuid, date) from public;
revoke all on function private.staff_busy_ranges(uuid, tstzrange) from public;
revoke all on function private.available_slots(uuid, uuid[], date, integer, integer, timestamptz)
  from public;

-- ---------------------------------------------------------------------------------------------
-- get_available_slots (anon + authenticated). security definer: it sees busy times without
-- exposing other customers' bookings; it returns no customer data.
-- ---------------------------------------------------------------------------------------------
create function public.get_available_slots(
  p_salon_id uuid,
  p_service_ids uuid[],
  p_local_date date,
  p_staff_id uuid default null
)
returns table (staff_id uuid, start_at timestamptz, end_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_salon public.salons;
  v_services record;
  v_staff uuid[];
  v_today date;
begin
  select * into v_salon from public.salons s where s.id = p_salon_id;
  if not found or v_salon.status <> 'published' or v_salon.deleted_at is not null then
    raise sqlstate 'PT422' using message = 'SALON_NOT_BOOKABLE';
  end if;

  select * into v_services from private.check_booking_services(p_salon_id, p_service_ids);

  v_staff := private.eligible_staff(p_salon_id, v_services.service_ids);
  if p_staff_id is not null then
    if not (p_staff_id = any (v_staff)) then
      raise sqlstate 'PT422' using message = 'STAFF_NOT_ELIGIBLE';
    end if;
    v_staff := array[p_staff_id];
  end if;

  -- Customer limits: no past dates, nothing beyond the booking horizon, lead time on starts.
  v_today := (pg_catalog.now() at time zone v_salon.timezone)::date;
  if p_local_date is null
    or p_local_date < v_today
    or p_local_date > v_today + v_salon.max_advance_days
  then
    return;
  end if;

  return query
  select a.slot_staff_id, a.slot_start, a.slot_end
  from private.available_slots(
    p_salon_id,
    v_staff,
    p_local_date,
    v_services.duration_minutes,
    v_services.buffer_minutes,
    pg_catalog.now() + make_interval(mins => v_salon.min_lead_time_minutes)
  ) a
  order by a.slot_start, a.slot_sort_order, a.slot_staff_id;
end;
$$;

comment on function public.get_available_slots(uuid, uuid[], date, uuid) is
  'Bookable slots (staff_id, start_at, end_at) of a published salon on a local date. Errors: SALON_NOT_BOOKABLE, SERVICE_NOT_AVAILABLE, STAFF_NOT_ELIGIBLE (PT422).';

revoke all on function public.get_available_slots(uuid, uuid[], date, uuid)
  from public, anon, authenticated;
grant execute on function public.get_available_slots(uuid, uuid[], date, uuid)
  to anon, authenticated;
