-- Phase 2 salon publication: publish_salon / unpublish_salon.
-- Contract: docs/database/phase-2-contracts.md §4.1, docs/security/rls-matrix.md §4.
-- Errors: NOT_AUTHORIZED (PT403), SALON_SUSPENDED (PT409), SALON_INCOMPLETE (PT422, missing items
-- in the error detail as a comma list in this order: hours, services, staff).
--
-- Completeness: at least one salon_hours row, and at least one active, non-deleted service
-- assigned to at least one active, bookable, non-deleted staff member.
--   hours    — no salon_hours row
--   services — no active, non-deleted service
--   staff    — no active, bookable, non-deleted staff member, or services exist but none of them
--              is assigned to such a staff member

-- Missing publication items of a salon (empty array = complete).
create function private.salon_missing_items(p_salon_id uuid)
returns text[]
language plpgsql
stable
set search_path = ''
as $$
declare
  v_missing text[] := '{}';
  v_has_service boolean;
  v_has_staff boolean;
  v_has_link boolean;
begin
  if not exists (select 1 from public.salon_hours h where h.salon_id = p_salon_id) then
    v_missing := v_missing || 'hours'::text;
  end if;

  v_has_service := exists (
    select 1 from public.services sv
    where sv.salon_id = p_salon_id and sv.is_active and sv.deleted_at is null
  );
  v_has_staff := exists (
    select 1 from public.staff st
    where st.salon_id = p_salon_id and st.is_active and st.is_bookable and st.deleted_at is null
  );
  v_has_link := exists (
    select 1
    from public.staff_services ss
    join public.services sv on sv.id = ss.service_id
    join public.staff st on st.id = ss.staff_id
    where ss.salon_id = p_salon_id
      and sv.is_active and sv.deleted_at is null
      and st.is_active and st.is_bookable and st.deleted_at is null
  );

  if not v_has_service then
    v_missing := v_missing || 'services'::text;
  end if;
  if not v_has_staff or (v_has_service and not v_has_link) then
    v_missing := v_missing || 'staff'::text;
  end if;

  return v_missing;
end;
$$;

revoke all on function private.salon_missing_items(uuid) from public;

create function public.publish_salon(p_salon_id uuid)
returns public.salons
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.current_user_id();
  v_salon public.salons;
  v_missing text[];
begin
  if v_uid is null or not exists (
    select 1 from public.salon_members m
    where m.salon_id = p_salon_id and m.user_id = v_uid and m.role in ('owner', 'manager')
  ) then
    raise sqlstate 'PT403' using message = 'NOT_AUTHORIZED';
  end if;

  select * into v_salon from public.salons s where s.id = p_salon_id for update;
  if not found or v_salon.deleted_at is not null then
    raise sqlstate 'PT403' using message = 'NOT_AUTHORIZED';
  end if;

  if v_salon.status = 'suspended' then
    raise sqlstate 'PT409' using message = 'SALON_SUSPENDED';
  end if;

  -- Idempotent.
  if v_salon.status = 'published' then
    return v_salon;
  end if;

  v_missing := private.salon_missing_items(p_salon_id);
  if pg_catalog.cardinality(v_missing) > 0 then
    raise sqlstate 'PT422' using
      message = 'SALON_INCOMPLETE',
      detail = pg_catalog.array_to_string(v_missing, ',');
  end if;

  update public.salons s
  set status = 'published',
      published_at = coalesce(s.published_at, pg_catalog.now())
  where s.id = p_salon_id
  returning * into v_salon;

  perform private.write_audit_log(
    'salon.published', 'salon', v_salon.id, v_salon.id,
    pg_catalog.jsonb_build_object('slug', v_salon.slug)
  );

  return v_salon;
end;
$$;

create function public.unpublish_salon(p_salon_id uuid)
returns public.salons
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.current_user_id();
  v_salon public.salons;
begin
  if v_uid is null or not exists (
    select 1 from public.salon_members m
    where m.salon_id = p_salon_id and m.user_id = v_uid and m.role in ('owner', 'manager')
  ) then
    raise sqlstate 'PT403' using message = 'NOT_AUTHORIZED';
  end if;

  select * into v_salon from public.salons s where s.id = p_salon_id for update;
  if not found or v_salon.deleted_at is not null then
    raise sqlstate 'PT403' using message = 'NOT_AUTHORIZED';
  end if;

  if v_salon.status = 'suspended' then
    raise sqlstate 'PT409' using message = 'SALON_SUSPENDED';
  end if;

  -- Idempotent.
  if v_salon.status = 'draft' then
    return v_salon;
  end if;

  update public.salons s
  set status = 'draft'
  where s.id = p_salon_id
  returning * into v_salon;

  perform private.write_audit_log(
    'salon.unpublished', 'salon', v_salon.id, v_salon.id,
    pg_catalog.jsonb_build_object('slug', v_salon.slug)
  );

  return v_salon;
end;
$$;

comment on function public.publish_salon(uuid) is
  'Publishes a complete salon (owner/manager). Errors: NOT_AUTHORIZED (PT403), SALON_SUSPENDED (PT409), SALON_INCOMPLETE (PT422, detail = missing items: hours,services,staff).';
comment on function public.unpublish_salon(uuid) is
  'Moves a published salon back to draft (owner/manager). Errors: NOT_AUTHORIZED (PT403), SALON_SUSPENDED (PT409).';

revoke all on function public.publish_salon(uuid) from public, anon, authenticated;
revoke all on function public.unpublish_salon(uuid) from public, anon, authenticated;
grant execute on function public.publish_salon(uuid) to authenticated;
grant execute on function public.unpublish_salon(uuid) to authenticated;
