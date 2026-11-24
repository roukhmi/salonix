-- Phase 4 read models: bounded salon CRM search and dashboard statistics.
-- Both RPCs use the caller's session and return fixed projections only.

create index client_salon_profiles_salon_recent_idx
  on public.client_salon_profiles (salon_id, (coalesce(last_visit_at, created_at)) desc, id);
create index bookings_salon_client_start_idx
  on public.bookings (salon_id, client_profile_id, start_at desc);
create index client_salon_profiles_display_name_trgm_idx
  on public.client_salon_profiles using gin (display_name extensions.gin_trgm_ops)
  where display_name is not null;
create index client_salon_profiles_phone_trgm_idx
  on public.client_salon_profiles using gin (phone extensions.gin_trgm_ops)
  where phone is not null;
create index client_salon_profiles_email_trgm_idx
  on public.client_salon_profiles using gin (email extensions.gin_trgm_ops)
  where email is not null;

create function public.get_salon_clients(
  p_salon_id uuid,
  p_query text default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns table (
  client_profile_id uuid,
  display_name text,
  phone text,
  email text,
  first_visit_at timestamptz,
  last_visit_at timestamptz,
  appointment_count bigint,
  completed_count bigint,
  no_show_count bigint,
  upcoming_count bigint,
  next_appointment_at timestamptz,
  recent_services text[],
  history_count bigint,
  last_history_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_query text := nullif(btrim(p_query), '');
  v_pattern text;
begin
  if (select auth.uid()) is null or not private.is_salon_member(p_salon_id) then
    raise exception 'NOT_AUTHORIZED' using errcode = 'PT403';
  end if;
  if p_limit is null or p_limit not between 1 and 100
    or p_offset is null or p_offset not between 0 and 5000
    or (p_query is not null and (
      v_query is null or char_length(v_query) < 3 or char_length(v_query) > 100
    ))
  then
    raise exception 'INVALID_CLIENT_QUERY' using errcode = 'PT422';
  end if;
  if v_query is not null then
    v_pattern := '%' || replace(
      replace(replace(v_query, chr(92), chr(92) || chr(92)), '%', chr(92) || '%'),
      '_',
      chr(92) || '_'
    ) || '%';
  end if;

  return query
  select
    cp.id,
    cp.display_name,
    cp.phone,
    cp.email,
    cp.first_visit_at,
    cp.last_visit_at,
    coalesce(a.appointment_count, 0),
    coalesce(a.completed_count, 0),
    coalesce(a.no_show_count, 0),
    coalesce(a.upcoming_count, 0),
    a.next_appointment_at,
    coalesce((
      select array(
        select bs.service_name
        from public.bookings rb
        join public.booking_services bs on bs.booking_id = rb.id
        where rb.salon_id = cp.salon_id and rb.client_profile_id = cp.id
        order by rb.start_at desc, bs.position
        limit 5
      )
    ), array[]::text[]),
    coalesce(h.history_count, 0),
    h.last_history_at
  from (
    select cp0.*
    from public.client_salon_profiles cp0
    where cp0.salon_id = p_salon_id
      and (
        v_pattern is null
        or cp0.display_name ilike v_pattern escape E'\\'
        or cp0.phone ilike v_pattern escape E'\\'
        or cp0.email ilike v_pattern escape E'\\'
      )
    order by coalesce(cp0.last_visit_at, cp0.created_at) desc, cp0.id
    limit p_limit offset p_offset
  ) cp
  left join lateral (
    select
      count(*) as appointment_count,
      count(*) filter (where b.status = 'completed') as completed_count,
      count(*) filter (where b.status = 'no_show') as no_show_count,
      count(*) filter (
        where b.status in ('pending', 'confirmed') and b.start_at > now()
      ) as upcoming_count,
      min(b.start_at) filter (
        where b.status in ('pending', 'confirmed') and b.start_at > now()
      ) as next_appointment_at
    from public.bookings b
    where b.salon_id = cp.salon_id and b.client_profile_id = cp.id
  ) a on true
  left join lateral (
    select count(*) as history_count, max(ch.created_at) as last_history_at
    from public.client_service_history ch
    where ch.salon_id = cp.salon_id and ch.client_profile_id = cp.id
  ) h on true
  order by coalesce(cp.last_visit_at, cp.created_at) desc, cp.id;
end;
$$;

create function public.get_salon_stats(
  p_salon_id uuid,
  p_from date,
  p_to date
)
returns table (
  appointment_count bigint,
  pending_count bigint,
  confirmed_count bigint,
  completed_count bigint,
  cancelled_count bigint,
  rejected_count bigint,
  expired_count bigint,
  no_show_count bigint,
  unique_client_count bigint,
  completed_revenue_minor bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_timezone text;
  v_from timestamptz;
  v_until timestamptz;
begin
  if (select auth.uid()) is null or not private.is_salon_member(p_salon_id) then
    raise exception 'NOT_AUTHORIZED' using errcode = 'PT403';
  end if;
  if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to) then
    raise exception 'INVALID_STATS_RANGE' using errcode = 'PT422';
  end if;
  if p_to < p_from or p_to - p_from >= 90 then
    raise exception 'INVALID_STATS_RANGE' using errcode = 'PT422';
  end if;

  select s.timezone into v_timezone
  from public.salons s
  where s.id = p_salon_id;
  if v_timezone is null then
    raise exception 'NOT_FOUND' using errcode = 'PT404';
  end if;
  v_from := p_from::timestamp at time zone v_timezone;
  v_until := (p_to + 1)::timestamp at time zone v_timezone;

  return query
  select
    count(*),
    count(*) filter (where b.status = 'pending'),
    count(*) filter (where b.status = 'confirmed'),
    count(*) filter (where b.status = 'completed'),
    count(*) filter (where b.status = 'cancelled'),
    count(*) filter (where b.status = 'rejected'),
    count(*) filter (where b.status = 'expired'),
    count(*) filter (where b.status = 'no_show'),
    count(distinct b.customer_id),
    coalesce(sum(b.total_price_minor) filter (where b.status = 'completed'), 0)::bigint
  from public.bookings b
  where b.salon_id = p_salon_id and b.start_at >= v_from and b.start_at < v_until;
end;
$$;

revoke all on function public.get_salon_clients(uuid, text, integer, integer) from public, anon;
revoke all on function public.get_salon_stats(uuid, date, date) from public, anon;
grant execute on function public.get_salon_clients(uuid, text, integer, integer) to authenticated;
grant execute on function public.get_salon_stats(uuid, date, date) to authenticated;
