-- Phase 1 RPC: public.create_salon. Contract: docs/database/erd.md §5, docs/security/rls-matrix.md
-- §4. Error contract (PostgREST maps SQLSTATE PTxxx to HTTP status xxx; the message is a stable
-- code that clients translate):
--   NOT_AUTHORIZED (PT403) · INVALID_NAME / INVALID_CITY / INVALID_CATEGORY /
--   INVALID_NEIGHBORHOOD (PT422) · SALON_LIMIT_REACHED (PT429)

-- ---------------------------------------------------------------------------------------------
-- Slug base: lowercase ASCII, accents stripped, non-alphanumerics → '-', trimmed, ≤ p_max_length
-- characters; 'salon' when nothing is left (e.g. an Arabic-only name).
-- ---------------------------------------------------------------------------------------------
create function private.slugify(p_value text, p_max_length integer default 50)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce(
    nullif(
      pg_catalog.rtrim(
        pg_catalog.left(
          pg_catalog.btrim(
            pg_catalog.regexp_replace(
              pg_catalog.lower(
                pg_catalog.translate(
                  pg_catalog.replace(pg_catalog.replace(pg_catalog.replace(
                  pg_catalog.replace(pg_catalog.replace(
                    -- NFKD splits letters from their accents (é → e + U+0301); drop the marks.
                    pg_catalog.regexp_replace(
                      normalize(coalesce(p_value, ''), nfkd), '[̀-ͯ]', '', 'g'),
                    'œ', 'oe'), 'Œ', 'oe'), 'æ', 'ae'), 'Æ', 'ae'), 'ß', 'ss'),
                  'øØđĐłŁðÐı', 'ooddllddi'
                )
              ),
              '[^a-z0-9]+', '-', 'g'
            ),
            '-'
          ),
          greatest(coalesce(p_max_length, 50), 1)
        ),
        '-'
      ),
      ''
    ),
    'salon'
  );
$$;

revoke all on function private.slugify(text, integer) from public;

-- ---------------------------------------------------------------------------------------------
-- create_salon
-- ---------------------------------------------------------------------------------------------
create function public.create_salon(
  p_name text,
  p_audience public.salon_audience,
  p_city_id uuid,
  p_category_ids uuid[],
  p_neighborhood_id uuid default null
)
returns public.salons
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c_max_salons constant integer := 5;
  c_max_categories constant integer := 5;
  c_max_slug_attempts constant integer := 5;
  v_uid uuid := (select auth.uid());
  v_name text;
  v_category_ids uuid[];
  v_base_slug text;
  v_salon public.salons;
  v_constraint text;
  v_attempt integer := 0;
begin
  -- Identity comes from the verified JWT only.
  if v_uid is null
    or coalesce((select auth.jwt()) ->> 'is_anonymous', 'false') = 'true'
    or not exists (select 1 from auth.users u where u.id = v_uid)
  then
    raise sqlstate 'PT403' using message = 'NOT_AUTHORIZED';
  end if;

  v_name := pg_catalog.regexp_replace(coalesce(p_name, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g');
  if pg_catalog.char_length(v_name) not between 2 and 120 then
    raise sqlstate 'PT422' using message = 'INVALID_NAME';
  end if;

  if p_city_id is null or not exists (
    select 1 from public.cities c where c.id = p_city_id and c.is_active
  ) then
    raise sqlstate 'PT422' using message = 'INVALID_CITY';
  end if;

  select pg_catalog.array_agg(distinct u.category_id)
  into v_category_ids
  from pg_catalog.unnest(p_category_ids) as u(category_id);

  if p_category_ids is null
    or pg_catalog.array_position(p_category_ids, null) is not null
    or coalesce(pg_catalog.cardinality(v_category_ids), 0) not between 1 and c_max_categories
    or (
      select count(*)
      from public.salon_categories sc
      where sc.id = any (v_category_ids) and sc.is_active
    ) <> pg_catalog.cardinality(v_category_ids)
  then
    raise sqlstate 'PT422' using message = 'INVALID_CATEGORY';
  end if;

  if p_neighborhood_id is not null and not exists (
    select 1
    from public.neighborhoods n
    where n.id = p_neighborhood_id and n.city_id = p_city_id and n.is_active
  ) then
    raise sqlstate 'PT422' using message = 'INVALID_NEIGHBORHOOD';
  end if;

  -- Serialise concurrent calls of the same user so the limit cannot be raced.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('salonix:create_salon:' || v_uid::text, 0));

  if (
    select count(*)
    from public.salon_members m
    join public.salons s on s.id = m.salon_id
    where m.user_id = v_uid and m.role = 'owner' and s.deleted_at is null
  ) >= c_max_salons then
    raise sqlstate 'PT429' using message = 'SALON_LIMIT_REACHED';
  end if;

  v_base_slug := private.slugify(v_name, 50);

  loop
    v_attempt := v_attempt + 1;
    begin
      insert into public.salons (slug, name, audience, city_id, neighborhood_id, status, created_by)
      values (
        v_base_slug || '-'
          || pg_catalog.left(pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''), 6),
        v_name,
        p_audience,
        p_city_id,
        p_neighborhood_id,
        'draft',
        v_uid
      )
      returning * into v_salon;
      exit;
    exception
      when unique_violation then
        get stacked diagnostics v_constraint = constraint_name;
        if v_constraint is distinct from 'salons_slug_key' or v_attempt >= c_max_slug_attempts then
          raise;
        end if;
    end;
  end loop;

  insert into public.salon_members (salon_id, user_id, role)
  values (v_salon.id, v_uid, 'owner');

  insert into public.salon_category_links (salon_id, category_id)
  select v_salon.id, u.category_id
  from pg_catalog.unnest(v_category_ids) as u(category_id);

  perform private.write_audit_log(
    'salon.created',
    'salon',
    v_salon.id,
    v_salon.id,
    pg_catalog.jsonb_build_object(
      'name', v_salon.name,
      'slug', v_salon.slug,
      'audience', v_salon.audience,
      'city_id', v_salon.city_id,
      'neighborhood_id', v_salon.neighborhood_id,
      'category_ids', pg_catalog.to_jsonb(v_category_ids)
    )
  );

  return v_salon;
end;
$$;

comment on function public.create_salon(text, public.salon_audience, uuid, uuid[], uuid) is
  'Creates a draft salon owned by the caller. Errors: NOT_AUTHORIZED (PT403), INVALID_NAME, INVALID_CITY, INVALID_CATEGORY, INVALID_NEIGHBORHOOD (PT422), SALON_LIMIT_REACHED (PT429).';

revoke all on function public.create_salon(text, public.salon_audience, uuid, uuid[], uuid)
  from public, anon, authenticated;
grant execute on function public.create_salon(text, public.salon_audience, uuid, uuid[], uuid)
  to authenticated;
