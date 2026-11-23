-- Phase 3 marketplace read model: search_salons, get_salon_page, get_available_dates, my_bookings,
-- my_favorites. Contract: docs/database/phase-3-contracts.md §1 and §3.
-- The marketplace never reads salons, staff, services or media directly: these security definer
-- RPCs return public fields only (never staff.user_id, media.owner_id or any customer data).
-- Errors: INVALID_FILTER (PT422), NOT_FOUND (PT404), NOT_AUTHORIZED (PT403), and the
-- get_available_slots errors for get_available_dates.
--
-- "Listed service" (salon page, search card price, service-category filter): an active,
-- non-deleted service assigned to at least one active, bookable, non-deleted staff member — the
-- services a customer can actually book, and the same rule publish_salon uses for completeness.

create extension if not exists pg_trgm with schema extensions;

-- ---------------------------------------------------------------------------------------------
-- Name search normalisation: NFKD, combining marks removed (é → e, Ç → c), French ligatures
-- expanded (œ → oe, æ → ae, ß → ss), Arabic diacritics and tatweel removed (so أ/إ/آ match ا),
-- typographic apostrophe → ', lower case, whitespace collapsed and trimmed. Pure built-ins only:
-- honestly immutable.
-- ---------------------------------------------------------------------------------------------
create function private.search_normalize(p_value text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select pg_catalog.btrim(
    pg_catalog.regexp_replace(
      pg_catalog.lower(
        pg_catalog.replace(pg_catalog.replace(pg_catalog.replace(pg_catalog.replace(
        pg_catalog.replace(pg_catalog.replace(
          pg_catalog.regexp_replace(
            normalize(coalesce(p_value, ''), nfkd),
            -- U+0300–U+036F combining marks · U+064B–U+065F Arabic harakat (incl. hamza/madda
            -- marks) · U+0670 superscript alef · U+0640 tatweel
            '[' || pg_catalog.chr(768) || '-' || pg_catalog.chr(879)
              || pg_catalog.chr(1611) || '-' || pg_catalog.chr(1631)
              || pg_catalog.chr(1648) || pg_catalog.chr(1600) || ']',
            '', 'g'),
          'œ', 'oe'), 'Œ', 'oe'), 'æ', 'ae'), 'Æ', 'ae'), 'ß', 'ss'), pg_catalog.chr(8217), '''')
      ),
      '[[:space:]]+', ' ', 'g'
    ),
    ' '
  );
$$;

revoke all on function private.search_normalize(text) from public;

-- ---------------------------------------------------------------------------------------------
-- salons.search_name: the normalised name, kept by a trigger. Index choice: a GIN trigram index
-- (pg_trgm) on this plain column, partial on published, non-deleted salons (the only rows search
-- reads), serves the contains-match `search_name like '%…%'`. The column (instead of an index on
-- private.search_normalize(name)) is deliberate: an expression index evaluates its function with
-- the writer's privileges, so owners updating their salon name through the API would need EXECUTE
-- on a private helper. City, neighborhood, category and service filters use the existing indexes
-- salons_city_id_published_idx, salons_neighborhood_id_idx, salon_category_links_category_id_idx,
-- services_category_id_idx and services (salon_id, id). No index for the result order: every
-- search counts all matches (total_count), so an ordered index scan could not stop early.
-- ---------------------------------------------------------------------------------------------
alter table public.salons add column search_name text;

-- Back-fill without touching updated_at.
alter table public.salons disable trigger salons_set_updated_at;
update public.salons set search_name = private.search_normalize(name);
alter table public.salons enable trigger salons_set_updated_at;

alter table public.salons alter column search_name set not null;

comment on column public.salons.search_name is
  'private.search_normalize(name), maintained by trigger (marketplace name search). Not client-writable.';

create function private.salons_set_search_name()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.search_name := private.search_normalize(new.name);
  return new;
end;
$$;

revoke all on function private.salons_set_search_name() from public;

create trigger salons_set_search_name
  before insert or update of name on public.salons
  for each row execute function private.salons_set_search_name();

create index salons_search_name_trgm_idx on public.salons
  using gin (search_name extensions.gin_trgm_ops)
  where status = 'published' and deleted_at is null;

-- ---------------------------------------------------------------------------------------------
-- Search card of salons (search_salons, my_favorites): public fields, the cheapest listed fixed /
-- starting_at price and the active salon category slugs. Filtering and ordering are the callers'.
-- ---------------------------------------------------------------------------------------------
create function private.salon_cards(p_salon_ids uuid[])
returns table (
  id uuid, slug text, name text, audience public.salon_audience,
  city_id uuid, city_slug text, city_name_ar text, city_name_fr text, city_name_en text,
  neighborhood_name_ar text, neighborhood_name_fr text, neighborhood_name_en text,
  logo_path text, cover_path text, is_verified boolean,
  rating_avg numeric, rating_count integer,
  min_price_minor integer,
  category_slugs text[]
)
language sql
stable
set search_path = ''
as $$
  select
    s.id, s.slug, s.name, s.audience,
    c.id, c.slug, c.name_ar, c.name_fr, c.name_en,
    n.name_ar, n.name_fr, n.name_en,
    s.logo_path, s.cover_path, s.is_verified,
    s.rating_avg, s.rating_count,
    (
      select min(sv.price_minor)
      from public.services sv
      where sv.salon_id = s.id
        and sv.price_type in ('fixed', 'starting_at')
        and sv.is_active
        and sv.deleted_at is null
        and exists (
          select 1
          from public.staff_services ss
          join public.staff st on st.id = ss.staff_id
          where ss.service_id = sv.id
            and st.is_active and st.is_bookable and st.deleted_at is null
        )
    ),
    coalesce(
      (
        select pg_catalog.array_agg(sc.slug order by sc.sort_order, sc.slug)
        from public.salon_category_links l
        join public.salon_categories sc on sc.id = l.category_id
        where l.salon_id = s.id
          and sc.is_active
      ),
      '{}'::text[]
    )
  from public.salons s
  join public.cities c on c.id = s.city_id
  left join public.neighborhoods n on n.id = s.neighborhood_id
  where s.id = any (p_salon_ids);
$$;

revoke all on function private.salon_cards(uuid[]) from public;

-- ---------------------------------------------------------------------------------------------
-- search_salons (anon + authenticated)
-- ---------------------------------------------------------------------------------------------
create function public.search_salons(
  p_city_id uuid default null,
  p_neighborhood_id uuid default null,
  p_salon_category text default null,
  p_service_category text default null,
  p_audience public.salon_audience default null,
  p_query text default null,
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (
  id uuid, slug text, name text, audience public.salon_audience,
  city_id uuid, city_slug text, city_name_ar text, city_name_fr text, city_name_en text,
  neighborhood_name_ar text, neighborhood_name_fr text, neighborhood_name_en text,
  logo_path text, cover_path text, is_verified boolean,
  rating_avg numeric, rating_count integer,
  min_price_minor integer,
  category_slugs text[],
  total_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_salon_category_id uuid;
  v_service_category_id uuid;
  v_query text;
  v_pattern text;
begin
  if p_limit is null or p_limit not between 1 and 50
    or p_offset is null or p_offset not between 0 and 1000
  then
    raise sqlstate 'PT422' using message = 'INVALID_FILTER';
  end if;

  if p_city_id is not null and not exists (
    select 1 from public.cities c where c.id = p_city_id and c.is_active
  ) then
    raise sqlstate 'PT422' using message = 'INVALID_FILTER';
  end if;

  -- A neighborhood must exist and, when a city is given too, belong to it.
  if p_neighborhood_id is not null and not exists (
    select 1
    from public.neighborhoods n
    where n.id = p_neighborhood_id
      and n.is_active
      and (p_city_id is null or n.city_id = p_city_id)
  ) then
    raise sqlstate 'PT422' using message = 'INVALID_FILTER';
  end if;

  if p_salon_category is not null then
    select sc.id into v_salon_category_id
    from public.salon_categories sc
    where sc.slug = p_salon_category and sc.is_active;
    if v_salon_category_id is null then
      raise sqlstate 'PT422' using message = 'INVALID_FILTER';
    end if;
  end if;

  if p_service_category is not null then
    select sc.id into v_service_category_id
    from public.service_categories sc
    where sc.slug = p_service_category and sc.is_active;
    if v_service_category_id is null then
      raise sqlstate 'PT422' using message = 'INVALID_FILTER';
    end if;
  end if;

  -- Free text: whitespace collapsed and trimmed (as @salonix/domain parseSearchParams does), then
  -- 2–60 characters; matched case/accent-insensitively anywhere in the salon name. LIKE wildcards
  -- typed by the user are matched literally.
  if p_query is not null then
    v_query := pg_catalog.btrim(pg_catalog.regexp_replace(p_query, '[[:space:]]+', ' ', 'g'), ' ');
    if pg_catalog.char_length(v_query) not between 2 and 60 then
      raise sqlstate 'PT422' using message = 'INVALID_FILTER';
    end if;
    v_query := private.search_normalize(v_query);
    if v_query = '' then
      raise sqlstate 'PT422' using message = 'INVALID_FILTER';
    end if;
    v_pattern := '%' || pg_catalog.replace(pg_catalog.replace(pg_catalog.replace(
      v_query, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  return query
  with matched as (
    select
      s.id as salon_id,
      s.is_verified as verified,
      s.rating_avg as avg_rating,
      s.rating_count as review_count,
      s.published_at as published,
      count(*) over () as total
    from public.salons s
    where s.status = 'published'
      and s.deleted_at is null
      and (p_city_id is null or s.city_id = p_city_id)
      and (p_neighborhood_id is null or s.neighborhood_id = p_neighborhood_id)
      and (p_audience is null or s.audience = p_audience)
      and (v_pattern is null or s.search_name like v_pattern)
      and (
        v_salon_category_id is null
        or exists (
          select 1
          from public.salon_category_links l
          where l.salon_id = s.id and l.category_id = v_salon_category_id
        )
      )
      and (
        v_service_category_id is null
        or exists (
          select 1
          from public.services sv
          where sv.salon_id = s.id
            and sv.category_id = v_service_category_id
            and sv.is_active
            and sv.deleted_at is null
            and exists (
              select 1
              from public.staff_services ss
              join public.staff st on st.id = ss.staff_id
              where ss.service_id = sv.id
                and st.is_active and st.is_bookable and st.deleted_at is null
            )
        )
      )
    order by s.is_verified desc, s.rating_avg desc nulls last, s.rating_count desc,
      s.published_at desc, s.id
    limit p_limit
    offset p_offset
  )
  select
    c.id, c.slug, c.name, c.audience,
    c.city_id, c.city_slug, c.city_name_ar, c.city_name_fr, c.city_name_en,
    c.neighborhood_name_ar, c.neighborhood_name_fr, c.neighborhood_name_en,
    c.logo_path, c.cover_path, c.is_verified,
    c.rating_avg, c.rating_count,
    c.min_price_minor,
    c.category_slugs,
    m.total
  from matched m
  join private.salon_cards(array(select m2.salon_id from matched m2)) c on c.id = m.salon_id
  order by m.verified desc, m.avg_rating desc nulls last, m.review_count desc, m.published desc,
    m.salon_id;
end;
$$;

comment on function public.search_salons(uuid, uuid, text, text, public.salon_audience, text, integer, integer) is
  'Published salons matching the filters, ordered verified, rating, review count, newest; total_count on every row. Errors: INVALID_FILTER (PT422).';

revoke all on function public.search_salons(uuid, uuid, text, text, public.salon_audience, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.search_salons(uuid, uuid, text, text, public.salon_audience, text, integer, integer)
  to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- get_salon_page (anon + authenticated): published salons; owners/managers also preview their
-- own draft salon. Suspended or deleted salons are NOT_FOUND for everyone.
-- ---------------------------------------------------------------------------------------------
create function public.get_salon_page(p_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.current_user_id();
  v_salon public.salons;
begin
  select * into v_salon
  from public.salons s
  where s.slug = p_slug
    and s.deleted_at is null
    and (
      s.status = 'published'
      or (
        s.status = 'draft'
        and v_uid is not null
        and exists (
          select 1
          from public.salon_members m
          where m.salon_id = s.id
            and m.user_id = v_uid
            and m.role in ('owner', 'manager')
        )
      )
    );

  if not found then
    raise sqlstate 'PT404' using message = 'NOT_FOUND';
  end if;

  return pg_catalog.jsonb_build_object(
    'salon', pg_catalog.jsonb_build_object(
      'id', v_salon.id,
      'slug', v_salon.slug,
      'name', v_salon.name,
      'description', v_salon.description,
      'status', v_salon.status,
      'audience', v_salon.audience,
      'address_line', v_salon.address_line,
      'latitude', v_salon.latitude,
      'longitude', v_salon.longitude,
      'phone', v_salon.phone,
      'whatsapp', v_salon.whatsapp,
      'logo_path', v_salon.logo_path,
      'cover_path', v_salon.cover_path,
      'is_verified', v_salon.is_verified,
      'rating_avg', v_salon.rating_avg,
      'rating_count', v_salon.rating_count,
      'booking_mode', v_salon.booking_mode,
      'cancellation_cutoff_minutes', v_salon.cancellation_cutoff_minutes,
      'timezone', v_salon.timezone,
      'city', (
        select pg_catalog.jsonb_build_object(
          'id', c.id, 'slug', c.slug, 'name_ar', c.name_ar, 'name_fr', c.name_fr, 'name_en', c.name_en)
        from public.cities c
        where c.id = v_salon.city_id
      ),
      'neighborhood', (
        select pg_catalog.jsonb_build_object(
          'id', n.id, 'slug', n.slug, 'name_ar', n.name_ar, 'name_fr', n.name_fr, 'name_en', n.name_en)
        from public.neighborhoods n
        where n.id = v_salon.neighborhood_id
      ),
      'categories', coalesce(
        (
          select pg_catalog.jsonb_agg(
            pg_catalog.jsonb_build_object(
              'slug', sc.slug, 'name_ar', sc.name_ar, 'name_fr', sc.name_fr, 'name_en', sc.name_en)
            order by sc.sort_order, sc.slug)
          from public.salon_category_links l
          join public.salon_categories sc on sc.id = l.category_id
          where l.salon_id = v_salon.id
            and sc.is_active
        ),
        '[]'::jsonb
      )
    ),
    'hours', coalesce(
      (
        select pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'weekday', h.weekday,
            'opens_at', pg_catalog.to_char(h.opens_at, 'HH24:MI'),
            'closes_at', pg_catalog.to_char(h.closes_at, 'HH24:MI'))
          order by h.weekday, h.opens_at)
        from public.salon_hours h
        where h.salon_id = v_salon.id
      ),
      '[]'::jsonb
    ),
    'services', coalesce(
      (
        select pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'id', sv.id,
            'name', sv.name,
            'description', sv.description,
            'category', (
              select pg_catalog.jsonb_build_object(
                'slug', cat.slug, 'name_ar', cat.name_ar, 'name_fr', cat.name_fr, 'name_en', cat.name_en)
              from public.service_categories cat
              where cat.id = sv.category_id
            ),
            'price_type', sv.price_type,
            'price_minor', sv.price_minor,
            'currency', sv.currency,
            'duration_minutes', sv.duration_minutes,
            'booking_mode', coalesce(sv.booking_mode_override, v_salon.booking_mode),
            'staff_ids', (
              select pg_catalog.jsonb_agg(st.id order by st.sort_order, st.id)
              from public.staff_services ss
              join public.staff st on st.id = ss.staff_id
              where ss.service_id = sv.id
                and st.is_active and st.is_bookable and st.deleted_at is null
            ))
          order by sv.sort_order, sv.name, sv.id)
        from public.services sv
        where sv.salon_id = v_salon.id
          and sv.is_active
          and sv.deleted_at is null
          and exists (
            select 1
            from public.staff_services ss
            join public.staff st on st.id = ss.staff_id
            where ss.service_id = sv.id
              and st.is_active and st.is_bookable and st.deleted_at is null
          )
      ),
      '[]'::jsonb
    ),
    'staff', coalesce(
      (
        select pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'id', st.id, 'display_name', st.display_name, 'bio', st.bio, 'avatar_path', st.avatar_path)
          order by st.sort_order, st.id)
        from public.staff st
        where st.salon_id = v_salon.id
          and st.is_active and st.is_bookable and st.deleted_at is null
      ),
      '[]'::jsonb
    ),
    'gallery', coalesce(
      (
        select pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object('path', md.object_path, 'width', md.width, 'height', md.height)
          order by md.created_at, md.id)
        from public.media md
        where md.salon_id = v_salon.id
          and md.bucket = 'salon-public'
          and md.purpose = 'salon_gallery'
          and md.deleted_at is null
      ),
      '[]'::jsonb
    ),
    'reviews', coalesce(
      (
        select pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'id', r.id,
            'rating', r.rating,
            'comment', r.comment,
            'reviewer_name', r.reviewer_name,
            'created_at', r.created_at,
            'salon_reply', r.salon_reply,
            'salon_replied_at', r.salon_replied_at)
          order by r.created_at desc, r.id desc)
        from (
          select *
          from public.reviews rv
          where rv.salon_id = v_salon.id
            and rv.status = 'published'
          order by rv.created_at desc, rv.id desc
          limit 10
        ) r
      ),
      '[]'::jsonb
    )
  );
end;
$$;

comment on function public.get_salon_page(text) is
  'Public salon page (salon, hours, listed services, staff, gallery, latest 10 published reviews) of a published salon, or of a draft for its owner/managers. Errors: NOT_FOUND (PT404).';

revoke all on function public.get_salon_page(text) from public, anon, authenticated;
grant execute on function public.get_salon_page(text) to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- get_available_dates (anon + authenticated): the salon-local dates in [p_from, p_from + p_days)
-- with at least one slot. Same validation, errors and slot rules as get_available_slots, through
-- the same private helpers (check_booking_services, eligible_staff, available_slots); dates
-- before today or beyond the booking horizon have no slots, starts respect the lead time.
-- ---------------------------------------------------------------------------------------------
create function public.get_available_dates(
  p_salon_id uuid,
  p_service_ids uuid[],
  p_from date,
  p_days integer default 14,
  p_staff_id uuid default null
)
returns setof date
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_salon public.salons;
  v_services record;
  v_staff uuid[];
  v_today date;
  v_first date;
  v_last date;
  v_not_before timestamptz;
begin
  if p_from is null or p_days is null or p_days not between 1 and 31 then
    raise sqlstate 'PT422' using message = 'INVALID_FILTER';
  end if;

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

  v_today := (pg_catalog.now() at time zone v_salon.timezone)::date;
  v_first := greatest(p_from, v_today);
  v_last := least(p_from + (p_days - 1), v_today + v_salon.max_advance_days);
  v_not_before := pg_catalog.now() + make_interval(mins => v_salon.min_lead_time_minutes);

  return query
  select d.day::date
  from pg_catalog.generate_series(v_first::timestamp, v_last::timestamp, interval '1 day') as d (day)
  where exists (
    select 1
    from private.available_slots(
      p_salon_id,
      v_staff,
      d.day::date,
      v_services.duration_minutes,
      v_services.buffer_minutes,
      v_not_before
    )
  )
  order by d.day;
end;
$$;

comment on function public.get_available_dates(uuid, uuid[], date, integer, uuid) is
  'Salon-local dates in [p_from, p_from + p_days) with at least one bookable slot, ascending. Errors: INVALID_FILTER, SALON_NOT_BOOKABLE, SERVICE_NOT_AVAILABLE, STAFF_NOT_ELIGIBLE (PT422).';

revoke all on function public.get_available_dates(uuid, uuid[], date, integer, uuid)
  from public, anon, authenticated;
grant execute on function public.get_available_dates(uuid, uuid[], date, integer, uuid)
  to anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- my_bookings (authenticated): the caller's bookings (customer_id = auth.uid()).
--   upcoming = pending/confirmed starting now or later, ascending; past = everything else,
--   descending. Bookings of salons unpublished later are still listed (salon_published = false).
--   can_cancel: what transition_booking would allow the customer now — a pending request that
--     has not expired, or a confirmed booking until start_at − cancellation_cutoff_minutes.
--   can_review: completed (status_changed_at = completion time) at most 90 days ago, no review.
-- ---------------------------------------------------------------------------------------------
create function public.my_bookings(
  p_scope text default 'upcoming',
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (
  id uuid, status public.booking_status, start_at timestamptz, end_at timestamptz,
  start_local text,
  salon_id uuid, salon_name text, salon_slug text, salon_published boolean,
  staff_display_name text, services text[], total_price_minor integer, currency text,
  customer_note text, cancellation_reason text,
  can_cancel boolean,
  can_review boolean,
  review_id uuid, created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := private.current_user_id();
  v_upcoming boolean;
begin
  if v_uid is null then
    raise sqlstate 'PT403' using message = 'NOT_AUTHORIZED';
  end if;

  if p_scope is null or p_scope not in ('upcoming', 'past')
    or p_limit is null or p_limit not between 1 and 50
    or p_offset is null or p_offset not between 0 and 1000
  then
    raise sqlstate 'PT422' using message = 'INVALID_FILTER';
  end if;

  v_upcoming := p_scope = 'upcoming';

  return query
  select
    b.id,
    b.status,
    b.start_at,
    b.end_at,
    pg_catalog.to_char(b.start_at at time zone s.timezone, 'YYYY-MM-DD"T"HH24:MI'),
    s.id,
    s.name,
    s.slug,
    s.status = 'published' and s.deleted_at is null,
    st.display_name,
    coalesce(
      (
        select pg_catalog.array_agg(bs.service_name order by bs.position)
        from public.booking_services bs
        where bs.booking_id = b.id
      ),
      '{}'::text[]
    ),
    b.total_price_minor,
    b.currency::text,
    b.customer_note,
    b.cancellation_reason,
    case b.status
      when 'pending' then b.expires_at > pg_catalog.now()
      when 'confirmed' then
        pg_catalog.now() <= b.start_at - make_interval(mins => s.cancellation_cutoff_minutes)
      else false
    end,
    b.status = 'completed'
      and b.status_changed_at >= pg_catalog.now() - interval '90 days'
      and r.id is null,
    r.id,
    b.created_at
  from public.bookings b
  join public.salons s on s.id = b.salon_id
  join public.staff st on st.id = b.staff_id
  left join public.reviews r on r.booking_id = b.id
  where b.customer_id = v_uid
    and (b.status in ('pending', 'confirmed') and b.start_at >= pg_catalog.now()) = v_upcoming
  order by
    case when v_upcoming then b.start_at end asc,
    case when not v_upcoming then b.start_at end desc,
    case when v_upcoming then b.id end asc,
    case when not v_upcoming then b.id end desc
  limit p_limit
  offset p_offset;
end;
$$;

comment on function public.my_bookings(text, integer, integer) is
  'The caller''s upcoming or past bookings with can_cancel / can_review flags. Errors: NOT_AUTHORIZED (PT403), INVALID_FILTER (PT422).';

revoke all on function public.my_bookings(text, integer, integer) from public, anon, authenticated;
grant execute on function public.my_bookings(text, integer, integer) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- my_favorites (authenticated): the caller's favorite salons that are still published, newest
-- favorite first (search card columns, without total_count).
-- ---------------------------------------------------------------------------------------------
create function public.my_favorites()
returns table (
  id uuid, slug text, name text, audience public.salon_audience,
  city_id uuid, city_slug text, city_name_ar text, city_name_fr text, city_name_en text,
  neighborhood_name_ar text, neighborhood_name_fr text, neighborhood_name_en text,
  logo_path text, cover_path text, is_verified boolean,
  rating_avg numeric, rating_count integer,
  min_price_minor integer,
  category_slugs text[]
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := private.current_user_id();
begin
  if v_uid is null then
    raise sqlstate 'PT403' using message = 'NOT_AUTHORIZED';
  end if;

  return query
  with mine as (
    select f.salon_id as fav_salon_id, f.created_at as favorited_at
    from public.favorites f
    join public.salons s on s.id = f.salon_id
    where f.user_id = v_uid
      and s.status = 'published'
      and s.deleted_at is null
  )
  select
    c.id, c.slug, c.name, c.audience,
    c.city_id, c.city_slug, c.city_name_ar, c.city_name_fr, c.city_name_en,
    c.neighborhood_name_ar, c.neighborhood_name_fr, c.neighborhood_name_en,
    c.logo_path, c.cover_path, c.is_verified,
    c.rating_avg, c.rating_count,
    c.min_price_minor,
    c.category_slugs
  from mine
  join private.salon_cards(array(select m.fav_salon_id from mine m)) c on c.id = mine.fav_salon_id
  order by mine.favorited_at desc, mine.fav_salon_id;
end;
$$;

comment on function public.my_favorites() is
  'The caller''s favorite salons that are still published, newest favorite first. Errors: NOT_AUTHORIZED (PT403).';

revoke all on function public.my_favorites() from public, anon, authenticated;
grant execute on function public.my_favorites() to authenticated;
