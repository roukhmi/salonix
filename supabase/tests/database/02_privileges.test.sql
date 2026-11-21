-- DB-SCH-02: privilege audit. The table, column, function, sequence and schema privileges of anon
-- and authenticated equal docs/security/rls-matrix.md exactly: nothing missing, nothing extra.
begin;
select plan(17);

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
      'salons', 'salon_category_links', 'services', 'staff_services', 'salon_hours', 'staff_hours'
    ]) as t
    union all
    select t, 'authenticated', p
    from unnest(array['regions', 'cities', 'neighborhoods', 'salon_categories', 'service_categories']) as t,
      unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) as p
    union all
    select t, 'authenticated', 'SELECT'
    from unnest(array['profiles', 'platform_roles', 'salons', 'audit_logs']) as t
    union all
    select t, 'authenticated', p
    from unnest(array['salon_category_links', 'staff_services']) as t,
      unnest(array['SELECT', 'INSERT', 'DELETE']) as p
    union all
    select t, 'authenticated', p
    from unnest(array[
      'salon_members', 'staff', 'services', 'salon_hours', 'staff_hours', 'availability_exceptions'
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
    select 'salon_members', c, 'authenticated', 'INSERT'
    from unnest(array['salon_id', 'user_id', 'role']) as c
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
      ('public.create_salon(text, public.salon_audience, uuid, uuid[], uuid)'::regprocedure::text, 'authenticated')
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

reset role;

select * from finish();
rollback;
