-- DB-SCH-02: privilege audit. The table, column, function, sequence and schema privileges of anon
-- and authenticated equal docs/security/rls-matrix.md, docs/database/phase-2-contracts.md §3–4 and
-- docs/database/phase-3-contracts.md §1–3 exactly: nothing missing, nothing extra. service_role
-- (trusted jobs only) is audited too.
begin;
select plan(34);

-- ---------------------------------------------------------------------------------------------
-- Table-level privileges (information_schema.role_table_grants lists table-level grants only)
-- ---------------------------------------------------------------------------------------------
select set_eq(
  $$
    select table_name::text, grantee::text, privilege_type::text
    from information_schema.role_table_grants
    where table_schema = 'public' and grantee in ('anon', 'authenticated', 'PUBLIC')
  $$,
  $$
    select t as table_name, 'anon' as grantee, 'SELECT' as privilege_type
    from unnest(array[
      'regions', 'cities', 'neighborhoods', 'salon_categories', 'service_categories',
      'salons', 'salon_category_links', 'services', 'staff_services', 'salon_hours', 'staff_hours',
      -- Phase 2
      'booking_status_transitions', 'media'
    ]) as t
    union all
    select t, 'authenticated', p
    from unnest(array[
      'regions', 'cities', 'neighborhoods', 'salon_categories', 'service_categories',
      -- Phase 2
      'notification_preferences',
      -- Phase 5
      'push_tokens'
    ]) as t,
      unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) as p
    union all
    select t, 'authenticated', 'SELECT'
    from unnest(array[
      'profiles', 'platform_roles', 'salons', 'audit_logs',
      -- Phase 2
      'bookings', 'booking_services', 'booking_events', 'booking_status_transitions',
      'client_salon_profiles', 'notifications', 'portfolio_consents',
      -- Phase 6
      'content_reports'
    ]) as t
    union all
    select t, 'authenticated', p
    from unnest(array['salon_category_links', 'staff_services']) as t,
      unnest(array['SELECT', 'INSERT', 'DELETE']) as p
    union all
    select t, 'authenticated', p
    from unnest(array[
      'salon_members', 'staff', 'services', 'salon_hours', 'staff_hours', 'availability_exceptions',
      -- Phase 2
      'client_service_history', 'media',
      -- Phase 3
      'favorites'
    ]) as t,
      unnest(array['SELECT', 'DELETE']) as p
  $$,
  'DB-SCH-02 table-level privileges of anon/authenticated/PUBLIC match the RLS matrix'
);

-- ---------------------------------------------------------------------------------------------
-- Column-level privileges (column_privileges minus what a table-level grant already implies)
-- ---------------------------------------------------------------------------------------------
select set_eq(
  $$
    select cp.table_name::text, cp.column_name::text, cp.grantee::text, cp.privilege_type::text
    from information_schema.column_privileges cp
    where cp.table_schema = 'public'
      and cp.grantee in ('anon', 'authenticated', 'PUBLIC')
      and not exists (
        select 1
        from information_schema.role_table_grants t
        where t.table_schema = cp.table_schema
          and t.table_name = cp.table_name
          and t.grantee = cp.grantee
          and t.privilege_type = cp.privilege_type
      )
  $$,
  $$
    select 'staff' as table_name, c as column_name, 'anon' as grantee, 'SELECT' as privilege_type
    from unnest(array[
      'id', 'salon_id', 'display_name', 'bio', 'avatar_path', 'is_bookable', 'is_active', 'sort_order'
    ]) as c
    union all
    select 'profiles', c, 'authenticated', 'UPDATE'
    from unnest(array['full_name', 'phone', 'locale', 'account_type', 'avatar_path']) as c
    union all
    select 'salons', c, 'authenticated', 'UPDATE'
    from unnest(array[
      'name', 'description', 'audience', 'city_id', 'neighborhood_id', 'address_line', 'latitude',
      'longitude', 'phone', 'whatsapp', 'email', 'logo_path', 'cover_path', 'booking_mode',
      'pending_expiry_minutes', 'min_lead_time_minutes', 'max_advance_days',
      'cancellation_cutoff_minutes', 'slot_interval_minutes'
    ]) as c
    union all
    select 'salon_members', 'role', 'authenticated', 'UPDATE'
    union all
    select 'staff', c, 'authenticated', 'INSERT'
    from unnest(array[
      'salon_id', 'user_id', 'display_name', 'bio', 'avatar_path', 'is_bookable', 'is_active', 'sort_order'
    ]) as c
    union all
    select 'staff', c, 'authenticated', 'UPDATE'
    from unnest(array[
      'user_id', 'display_name', 'bio', 'avatar_path', 'is_bookable', 'is_active', 'sort_order', 'deleted_at'
    ]) as c
    union all
    select 'services', c, 'authenticated', 'INSERT'
    from unnest(array[
      'salon_id', 'category_id', 'name', 'description', 'price_type', 'price_minor', 'currency',
      'duration_minutes', 'buffer_minutes', 'booking_mode_override', 'is_active', 'sort_order'
    ]) as c
    union all
    select 'services', c, 'authenticated', 'UPDATE'
    from unnest(array[
      'category_id', 'name', 'description', 'price_type', 'price_minor', 'currency',
      'duration_minutes', 'buffer_minutes', 'booking_mode_override', 'is_active', 'sort_order', 'deleted_at'
    ]) as c
    union all
    select 'salon_hours', c, 'authenticated', 'INSERT'
    from unnest(array['salon_id', 'weekday', 'opens_at', 'closes_at']) as c
    union all
    select 'salon_hours', c, 'authenticated', 'UPDATE'
    from unnest(array['weekday', 'opens_at', 'closes_at']) as c
    union all
    select 'staff_hours', c, 'authenticated', 'INSERT'
    from unnest(array['salon_id', 'staff_id', 'weekday', 'starts_at', 'ends_at']) as c
    union all
    select 'staff_hours', c, 'authenticated', 'UPDATE'
    from unnest(array['weekday', 'starts_at', 'ends_at']) as c
    union all
    select 'availability_exceptions', c, 'authenticated', 'INSERT'
    from unnest(array['salon_id', 'staff_id', 'kind', 'starts_at', 'ends_at', 'note']) as c
    union all
    select 'availability_exceptions', c, 'authenticated', 'UPDATE'
    from unnest(array['staff_id', 'kind', 'starts_at', 'ends_at', 'note']) as c
    -- Phase 2 (phase-2-contracts.md §3)
    union all
    select 'client_salon_profiles', c, 'authenticated', 'UPDATE'
    from unnest(array['display_name', 'phone', 'email', 'notes', 'preferences']) as c
    union all
    select 'client_service_history', c, 'authenticated', 'INSERT'
    from unnest(array[
      'salon_id', 'client_profile_id', 'booking_id', 'staff_id', 'notes', 'shared_with_client'
    ]) as c
    union all
    select 'client_service_history', c, 'authenticated', 'UPDATE'
    from unnest(array['notes', 'shared_with_client']) as c
    union all
    select 'notifications', 'read_at', 'authenticated', 'UPDATE'
    union all
    select 'media', c, 'authenticated', 'INSERT'
    from unnest(array[
      'bucket', 'object_path', 'salon_id', 'purpose', 'booking_id', 'client_history_id', 'mime_type',
      'size_bytes', 'width', 'height', 'portfolio_consent_id'
    ]) as c
    -- Phase 3 (phase-3-contracts.md §2–3): reviews are read-only and never expose customer_id;
    -- anon does not see booking_id either. favorites: user_id comes from the default auth.uid().
    union all
    select 'reviews', c, 'anon', 'SELECT'
    from unnest(array[
      'id', 'salon_id', 'rating', 'comment', 'reviewer_name', 'status', 'salon_reply',
      'salon_replied_at', 'created_at', 'updated_at'
    ]) as c
    union all
    select 'reviews', c, 'authenticated', 'SELECT'
    from unnest(array[
      'id', 'booking_id', 'salon_id', 'rating', 'comment', 'reviewer_name', 'status', 'salon_reply',
      'salon_replied_at', 'created_at', 'updated_at'
    ]) as c
    union all
    select 'favorites', 'salon_id', 'authenticated', 'INSERT'
  $$,
  'DB-SCH-02 column-level privileges of anon/authenticated/PUBLIC match the RLS matrix'
);

-- ---------------------------------------------------------------------------------------------
-- Functions: every routine in public/private (including PUBLIC's default EXECUTE) is audited.
-- The single exception is the set of built-in range constructors of private.timerange (internal
-- language, owned by the bootstrap superuser, so migrations cannot revoke PUBLIC EXECUTE); the
-- two assertions after this one pin that exception down so it cannot grow silently.
-- ---------------------------------------------------------------------------------------------
select set_eq(
  $$
    select p.oid::regprocedure::text, r.rolname::text
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    cross join (values ('anon'::name), ('authenticated'::name)) as r (rolname)
    where n.nspname in ('public', 'private')
      and not exists (
        select 1 from pg_catalog.pg_depend d
        where d.classid = 'pg_catalog.pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e'
      )
      and not (
        p.prolang = (select l.oid from pg_catalog.pg_language l where l.lanname = 'internal')
        and exists (
          select 1 from pg_catalog.pg_range rg where p.prorettype in (rg.rngtypid, rg.rngmultitypid)
        )
      )
      and has_function_privilege(r.rolname, p.oid, 'EXECUTE')
  $$,
  $$
    values
      ('private.is_salon_public(uuid)'::regprocedure::text, 'anon'),
      ('private.is_salon_public(uuid)'::regprocedure::text, 'authenticated'),
      ('private.is_salon_member(uuid)'::regprocedure::text, 'authenticated'),
      ('private.has_salon_role(uuid, public.salon_member_role[])'::regprocedure::text, 'authenticated'),
      ('private.is_platform_admin()'::regprocedure::text, 'authenticated'),
      ('public.create_salon(text, public.salon_audience, uuid, uuid[], uuid)'::regprocedure::text, 'authenticated'),
      -- Phase 2 RPCs (rls-matrix.md §4)
      ('public.get_available_slots(uuid, uuid[], date, uuid)'::regprocedure::text, 'anon'),
      ('public.get_available_slots(uuid, uuid[], date, uuid)'::regprocedure::text, 'authenticated'),
      ('public.create_booking(uuid, uuid[], timestamptz, uuid, text, uuid, public.booking_source)'::regprocedure::text, 'authenticated'),
      ('public.create_salon_booking(uuid, uuid[], timestamptz, uuid, text, text, text, uuid)'::regprocedure::text, 'authenticated'),
      ('public.transition_booking(uuid, public.booking_status, text)'::regprocedure::text, 'authenticated'),
      ('public.publish_salon(uuid)'::regprocedure::text, 'authenticated'),
      ('public.unpublish_salon(uuid)'::regprocedure::text, 'authenticated'),
      -- Phase 2 RLS / storage policy helpers
      ('private.is_own_client_profile(uuid)'::regprocedure::text, 'authenticated'),
      ('private.is_booking_salon_member(uuid)'::regprocedure::text, 'authenticated'),
      ('private.is_shared_client_history(uuid)'::regprocedure::text, 'authenticated'),
      ('private.can_insert_media(text, text, uuid, public.media_purpose, uuid, uuid)'::regprocedure::text, 'authenticated'),
      ('private.storage_salon_public_can_read(text)'::regprocedure::text, 'anon'),
      ('private.storage_salon_public_can_read(text)'::regprocedure::text, 'authenticated'),
      ('private.storage_salon_public_can_write(text)'::regprocedure::text, 'authenticated'),
      ('private.storage_private_media_can_read(text)'::regprocedure::text, 'authenticated'),
      ('private.storage_private_media_can_write(text)'::regprocedure::text, 'authenticated'),
      -- Phase 3 RPCs (phase-3-contracts.md §1–3)
      ('public.search_salons(uuid, uuid, text, text, public.salon_audience, text, integer, integer)'::regprocedure::text, 'anon'),
      ('public.search_salons(uuid, uuid, text, text, public.salon_audience, text, integer, integer)'::regprocedure::text, 'authenticated'),
      ('public.get_salon_page(text)'::regprocedure::text, 'anon'),
      ('public.get_salon_page(text)'::regprocedure::text, 'authenticated'),
      ('public.get_available_dates(uuid, uuid[], date, integer, uuid)'::regprocedure::text, 'anon'),
      ('public.get_available_dates(uuid, uuid[], date, integer, uuid)'::regprocedure::text, 'authenticated'),
      ('public.my_bookings(text, integer, integer)'::regprocedure::text, 'authenticated'),
      ('public.my_favorites()'::regprocedure::text, 'authenticated'),
      ('public.submit_review(uuid, smallint, text)'::regprocedure::text, 'authenticated'),
      ('public.reply_to_review(uuid, text)'::regprocedure::text, 'authenticated'),
      ('public.invite_salon_member(uuid, text, public.salon_member_role)'::regprocedure::text, 'authenticated'),
      ('public.accept_salon_invitation(uuid)'::regprocedure::text, 'authenticated'),
      ('public.revoke_salon_invitation(uuid)'::regprocedure::text, 'authenticated'),
      ('public.grant_portfolio_consent(uuid)'::regprocedure::text, 'authenticated'),
      ('public.revoke_portfolio_consent(uuid)'::regprocedure::text, 'authenticated'),
      ('public.get_salon_calendar(uuid, timestamptz, timestamptz, integer, integer)'::regprocedure::text, 'authenticated'),
      ('public.get_salon_clients(uuid, text, integer, integer)'::regprocedure::text, 'authenticated'),
      ('public.get_salon_stats(uuid, date, date)'::regprocedure::text, 'authenticated'),
      -- Phase 6 (phase-6-contracts.md)
      ('private.is_platform_staff()'::regprocedure::text, 'authenticated'),
      ('public.report_content(public.report_target, uuid, text, text)'::regprocedure::text, 'authenticated'),
      ('public.resolve_report(uuid, public.report_status, text)'::regprocedure::text, 'authenticated'),
      ('public.moderate_review(uuid, public.review_status, text)'::regprocedure::text, 'authenticated'),
      ('public.admin_set_salon_suspended(uuid, boolean, text)'::regprocedure::text, 'authenticated'),
      ('public.admin_set_salon_verified(uuid, boolean)'::regprocedure::text, 'authenticated'),
      ('public.admin_set_platform_role(uuid, public.platform_role)'::regprocedure::text, 'authenticated'),
      ('public.admin_list_users(text, integer, integer)'::regprocedure::text, 'authenticated'),
      ('public.admin_platform_stats()'::regprocedure::text, 'authenticated')
  $$,
  'DB-SCH-02 anon/authenticated can execute exactly the RPCs and RLS helpers of the matrix'
);

select set_eq(
  $$
    select p.oid::regprocedure::text
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private')
      and p.prolang = (select l.oid from pg_catalog.pg_language l where l.lanname = 'internal')
      and exists (
        select 1 from pg_catalog.pg_range rg where p.prorettype in (rg.rngtypid, rg.rngmultitypid)
      )
  $$,
  $$
    values
      ('private.timerange(time, time)'::regprocedure::text),
      ('private.timerange(time, time, text)'::regprocedure::text),
      ('private.timemultirange()'::regprocedure::text),
      ('private.timemultirange(private.timerange)'::regprocedure::text),
      ('private.timemultirange(private.timerange[])'::regprocedure::text)
  $$,
  'DB-SCH-02 the only range constructors (audit exception) are those of private.timerange'
);

select is_empty(
  $$
    select p.oid::regprocedure::text
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private')
      and p.prolang = (select l.oid from pg_catalog.pg_language l where l.lanname = 'internal')
      and exists (
        select 1 from pg_catalog.pg_range rg where p.prorettype in (rg.rngtypid, rg.rngmultitypid)
      )
      and (
        p.proowner = (select r.oid from pg_catalog.pg_roles r where r.rolname = current_user)
        or p.provolatile <> 'i'
        or p.prosecdef
      )
  $$,
  'DB-SCH-02 those constructors are immutable, invoker-rights and not owned by the migration role (hence not revocable)'
);

select ok(
  not has_function_privilege('anon', 'public.create_salon(text, public.salon_audience, uuid, uuid[], uuid)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.create_salon(text, public.salon_audience, uuid, uuid[], uuid)', 'EXECUTE'),
  'DB-SCH-02 create_salon is executable by authenticated only (routine grant check)'
);

select is_empty(
  $$
    select p.oid::regprocedure::text
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private')
      and p.prosecdef
      and not coalesce('search_path=""' = any (p.proconfig), false)
  $$,
  'DB-SCH-02 every security definer function sets search_path = '''''
);

-- Phase 2: every function in public/private pins its search_path (definer or not).
select is_empty(
  $$
    select p.oid::regprocedure::text
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private')
      and p.prolang <> (select l.oid from pg_catalog.pg_language l where l.lanname = 'internal')
      and not exists (
        select 1 from pg_catalog.pg_depend d
        where d.classid = 'pg_catalog.pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e'
      )
      and not coalesce('search_path=""' = any (p.proconfig), false)
  $$,
  'DB-SCH-02 every function in public/private sets search_path = '''''
);

-- ---------------------------------------------------------------------------------------------
-- service_role (Edge Functions, test setup): EXECUTE on every public RPC (Supabase default
-- privileges) and on nothing in private; the outbox RPCs are service-role only.
-- ---------------------------------------------------------------------------------------------
select set_eq(
  $$
    select p.oid::regprocedure::text
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private')
      and not exists (
        select 1 from pg_catalog.pg_depend d
        where d.classid = 'pg_catalog.pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e'
      )
      and not (
        p.prolang = (select l.oid from pg_catalog.pg_language l where l.lanname = 'internal')
        and exists (
          select 1 from pg_catalog.pg_range rg where p.prorettype in (rg.rngtypid, rg.rngmultitypid)
        )
      )
      and has_function_privilege('service_role', p.oid, 'EXECUTE')
  $$,
  $$
    values
      ('public.create_salon(text, public.salon_audience, uuid, uuid[], uuid)'::regprocedure::text),
      ('public.get_available_slots(uuid, uuid[], date, uuid)'::regprocedure::text),
      ('public.create_booking(uuid, uuid[], timestamptz, uuid, text, uuid, public.booking_source)'::regprocedure::text),
      ('public.create_salon_booking(uuid, uuid[], timestamptz, uuid, text, text, text, uuid)'::regprocedure::text),
      ('public.transition_booking(uuid, public.booking_status, text)'::regprocedure::text),
      ('public.publish_salon(uuid)'::regprocedure::text),
      ('public.unpublish_salon(uuid)'::regprocedure::text),
      ('public.claim_notification_deliveries(integer)'::regprocedure::text),
      ('public.complete_notification_delivery(bigint, public.delivery_status, text, text)'::regprocedure::text),
      -- Phase 3
      ('public.search_salons(uuid, uuid, text, text, public.salon_audience, text, integer, integer)'::regprocedure::text),
      ('public.get_salon_page(text)'::regprocedure::text),
      ('public.get_available_dates(uuid, uuid[], date, integer, uuid)'::regprocedure::text),
      ('public.my_bookings(text, integer, integer)'::regprocedure::text),
      ('public.my_favorites()'::regprocedure::text),
      ('public.submit_review(uuid, smallint, text)'::regprocedure::text),
      ('public.reply_to_review(uuid, text)'::regprocedure::text),
      ('public.invite_salon_member(uuid, text, public.salon_member_role)'::regprocedure::text),
      ('public.accept_salon_invitation(uuid)'::regprocedure::text),
      ('public.revoke_salon_invitation(uuid)'::regprocedure::text),
      ('public.grant_portfolio_consent(uuid)'::regprocedure::text),
      ('public.revoke_portfolio_consent(uuid)'::regprocedure::text),
      ('public.get_salon_calendar(uuid, timestamptz, timestamptz, integer, integer)'::regprocedure::text),
      ('public.get_salon_clients(uuid, text, integer, integer)'::regprocedure::text),
      ('public.get_salon_stats(uuid, date, date)'::regprocedure::text),
      ('public.claim_portfolio_media_cleanup(integer)'::regprocedure::text),
      ('public.complete_portfolio_media_cleanup(bigint, boolean)'::regprocedure::text),
      -- Phase 6
      ('public.report_content(public.report_target, uuid, text, text)'::regprocedure::text),
      ('public.resolve_report(uuid, public.report_status, text)'::regprocedure::text),
      ('public.moderate_review(uuid, public.review_status, text)'::regprocedure::text),
      ('public.admin_set_salon_suspended(uuid, boolean, text)'::regprocedure::text),
      ('public.admin_set_salon_verified(uuid, boolean)'::regprocedure::text),
      ('public.admin_set_platform_role(uuid, public.platform_role)'::regprocedure::text),
      ('public.admin_list_users(text, integer, integer)'::regprocedure::text),
      ('public.admin_platform_stats()'::regprocedure::text)
  $$,
  'DB-SCH-02 service_role can execute exactly the public RPCs (nothing in private)'
);

-- Phase 3: the marketplace RPCs run as security definer (they read tables the caller cannot, and
-- return public fields only); their private helpers are not executable by any API role.
select is_empty(
  $$
    select p.oid::regprocedure::text
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where p.oid in (
      'public.search_salons(uuid, uuid, text, text, public.salon_audience, text, integer, integer)'::regprocedure,
      'public.get_salon_page(text)'::regprocedure,
      'public.get_available_dates(uuid, uuid[], date, integer, uuid)'::regprocedure,
      'public.my_bookings(text, integer, integer)'::regprocedure,
      'public.my_favorites()'::regprocedure,
      'public.submit_review(uuid, smallint, text)'::regprocedure,
      'public.reply_to_review(uuid, text)'::regprocedure
    )
      and not p.prosecdef
  $$,
  'DB-SCH-02 the Phase 3 RPCs are security definer'
);

select is_empty(
  $$
    select p.oid::regprocedure::text, r.rolname
    from pg_catalog.pg_proc p
    cross join (values ('anon'::name), ('authenticated'::name), ('service_role'::name)) as r (rolname)
    where p.oid in (
      'private.search_normalize(text)'::regprocedure,
      'private.salons_set_search_name()'::regprocedure,
      'private.salon_cards(uuid[])'::regprocedure,
      'private.refresh_salon_rating(uuid)'::regprocedure,
      'private.reviews_refresh_salon_rating()'::regprocedure,
      'private.reviewer_name(text)'::regprocedure
    )
      and has_function_privilege(r.rolname, p.oid, 'EXECUTE')
  $$,
  'DB-SCH-02 the Phase 3 private helpers are not executable by anon, authenticated or service_role'
);

select ok(
  has_function_privilege('service_role', 'public.claim_notification_deliveries(integer)', 'EXECUTE')
  and has_function_privilege('service_role', 'public.complete_notification_delivery(bigint, public.delivery_status, text, text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.claim_notification_deliveries(integer)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.claim_notification_deliveries(integer)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.complete_notification_delivery(bigint, public.delivery_status, text, text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.complete_notification_delivery(bigint, public.delivery_status, text, text)', 'EXECUTE'),
  'DB-SCH-02 the outbox RPCs are executable by service_role only (routine grant check)'
);

select is_empty(
  $$
    select c.relname::text, p.privilege
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) as p (privilege)
    where n.nspname = 'public'
      and c.relkind in ('r', 'p')
      and not has_table_privilege('service_role', c.oid, p.privilege)
  $$,
  'DB-SCH-02 service_role keeps select/insert/update/delete on every public table (trusted jobs)'
);

-- ---------------------------------------------------------------------------------------------
-- Sequences and schemas
-- ---------------------------------------------------------------------------------------------
select is_empty(
  $$
    select c.oid::regclass::text, r.rolname
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    cross join (values ('anon'::name), ('authenticated'::name)) as r (rolname)
    where n.nspname in ('public', 'private')
      and c.relkind = 'S'
      and has_sequence_privilege(r.rolname, c.oid, 'USAGE, SELECT, UPDATE')
  $$,
  'DB-SCH-02 anon/authenticated have no sequence privileges'
);

select ok(
  has_schema_privilege('anon', 'private', 'USAGE')
  and has_schema_privilege('authenticated', 'private', 'USAGE'),
  'DB-SCH-02 anon/authenticated can use schema private (RLS helpers)'
);

select ok(
  not has_schema_privilege('anon', 'private', 'CREATE')
  and not has_schema_privilege('authenticated', 'private', 'CREATE')
  and not has_schema_privilege('anon', 'public', 'CREATE')
  and not has_schema_privilege('authenticated', 'public', 'CREATE'),
  'DB-SCH-02 anon/authenticated cannot create objects in public or private'
);

select is_empty(
  $$
    select d.defaclobjtype::text, a.privilege_type, a.grantee::regrole::text
    from pg_catalog.pg_default_acl d
    cross join lateral aclexplode(d.defaclacl) a
    where d.defaclrole = 'postgres'::regrole
      and d.defaclnamespace = 'public'::regnamespace
      and a.grantee in ('anon'::regrole, 'authenticated'::regrole)
  $$,
  'DB-SCH-02 default privileges for new objects in public grant nothing to anon/authenticated'
);

-- ---------------------------------------------------------------------------------------------
-- Effective access: anon reads only public staff columns and public rows
-- ---------------------------------------------------------------------------------------------
insert into public.salons (id, slug, name, audience, city_id, status, published_at) values
  ('02000000-0000-4000-8000-0000000000a1', 'db-sch-02-published', 'DB-SCH-02 Published', 'unisex',
    (select id from public.cities where slug = 'rabat'), 'published', now()),
  ('02000000-0000-4000-8000-0000000000a2', 'db-sch-02-draft', 'DB-SCH-02 Draft', 'unisex',
    (select id from public.cities where slug = 'rabat'), 'draft', null);

insert into public.staff (id, salon_id, display_name, is_active, deleted_at) values
  ('02000000-0000-4000-8000-0000000000b1', '02000000-0000-4000-8000-0000000000a1', 'Visible', true, null),
  ('02000000-0000-4000-8000-0000000000b2', '02000000-0000-4000-8000-0000000000a1', 'Inactive', false, null),
  ('02000000-0000-4000-8000-0000000000b3', '02000000-0000-4000-8000-0000000000a1', 'Deleted', true, now()),
  ('02000000-0000-4000-8000-0000000000b4', '02000000-0000-4000-8000-0000000000a2', 'Draft salon', true, null);

insert into public.services (id, salon_id, name, price_minor, duration_minutes, is_active) values
  ('02000000-0000-4000-8000-0000000000c1', '02000000-0000-4000-8000-0000000000a1', 'Coupe', 8000, 30, true),
  ('02000000-0000-4000-8000-0000000000c2', '02000000-0000-4000-8000-0000000000a1', 'Ancien', 5000, 30, false);

insert into public.staff_services (salon_id, staff_id, service_id) values
  ('02000000-0000-4000-8000-0000000000a1', '02000000-0000-4000-8000-0000000000b1', '02000000-0000-4000-8000-0000000000c1'),
  ('02000000-0000-4000-8000-0000000000a1', '02000000-0000-4000-8000-0000000000b2', '02000000-0000-4000-8000-0000000000c1'),
  ('02000000-0000-4000-8000-0000000000a1', '02000000-0000-4000-8000-0000000000b1', '02000000-0000-4000-8000-0000000000c2');

set local role anon;

select set_eq(
  $$
    select display_name from public.staff
    where salon_id in ('02000000-0000-4000-8000-0000000000a1', '02000000-0000-4000-8000-0000000000a2')
  $$,
  array['Visible'],
  'DB-SCH-02 anon reads only active, bookable, non-deleted staff of published salons'
);

select throws_ok(
  $$ select user_id from public.staff where salon_id = '02000000-0000-4000-8000-0000000000a1' $$,
  '42501',
  null,
  'DB-SCH-02 anon cannot read non-public staff columns (user_id)'
);

select set_eq(
  $$
    select staff_id::text || ':' || service_id::text from public.staff_services
    where salon_id in ('02000000-0000-4000-8000-0000000000a1', '02000000-0000-4000-8000-0000000000a2')
  $$,
  array['02000000-0000-4000-8000-0000000000b1:02000000-0000-4000-8000-0000000000c1'],
  'DB-SCH-02 anon sees only staff_services links whose staff and service are public'
);

select set_eq(
  $$
    select slug from public.salons
    where id in ('02000000-0000-4000-8000-0000000000a1', '02000000-0000-4000-8000-0000000000a2')
  $$,
  array['db-sch-02-published'],
  'DB-SCH-02 anon reads published salons only'
);

select throws_ok(
  $$ select id from public.profiles limit 1 $$,
  '42501',
  null,
  'DB-SCH-02 anon has no access to profiles'
);

select throws_ok(
  $$ select id from public.availability_exceptions limit 1 $$,
  '42501',
  null,
  'DB-SCH-02 anon has no access to availability_exceptions'
);

-- Phase 2 tables
select throws_ok(
  $$ select id from public.bookings limit 1 $$,
  '42501', null, 'DB-SCH-02 anon has no access to bookings'
);

select throws_ok(
  $$ select id from public.client_salon_profiles limit 1 $$,
  '42501', null, 'DB-SCH-02 anon has no access to client_salon_profiles'
);

select throws_ok(
  $$ select id from public.notifications limit 1 $$,
  '42501', null, 'DB-SCH-02 anon has no access to notifications'
);

select is(
  (select count(*)::integer from public.booking_status_transitions),
  10,
  'DB-SCH-02 anon reads the booking state machine (reference data)'
);

-- Phase 3 tables
select throws_ok(
  $$ select customer_id from public.reviews limit 1 $$,
  '42501', null, 'DB-SCH-02 anon cannot read reviews.customer_id'
);

select throws_ok(
  $$ select booking_id from public.reviews limit 1 $$,
  '42501', null, 'DB-SCH-02 anon cannot read reviews.booking_id'
);

select throws_ok(
  $$ select salon_id from public.favorites limit 1 $$,
  '42501', null, 'DB-SCH-02 anon has no access to favorites'
);

reset role;

-- authenticated never writes bookings or the outbox directly (booking-engine.md §3 #3).
set local role authenticated;

select throws_ok(
  $$ insert into public.bookings (salon_id, staff_id, client_profile_id, start_at, end_at, blocked_until,
       status, booking_mode, source, total_duration_minutes)
     values ('02000000-0000-4000-8000-0000000000a1', '02000000-0000-4000-8000-0000000000b1', gen_random_uuid(),
       now(), now() + interval '30 minutes', now() + interval '30 minutes', 'confirmed', 'automatic',
       'marketplace_web', 30) $$,
  '42501', null, 'DB-SCH-02 authenticated cannot insert bookings directly'
);

select throws_ok(
  $$ select id from public.notification_deliveries limit 1 $$,
  '42501', null, 'DB-SCH-02 authenticated has no access to notification_deliveries'
);

select throws_ok(
  $$ insert into public.reviews (booking_id, salon_id, rating) values (gen_random_uuid(),
       '02000000-0000-4000-8000-0000000000a1', 5) $$,
  '42501', null, 'DB-SCH-02 authenticated cannot insert reviews directly'
);

select throws_ok(
  $$ select customer_id from public.reviews limit 1 $$,
  '42501', null, 'DB-SCH-02 authenticated cannot read reviews.customer_id'
);

reset role;

select * from finish();
rollback;
