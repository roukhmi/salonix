-- DB-SCH-01: RLS is enabled on every table in the public schema (docs/testing/test-plan.md §3.2).
begin;
select plan(3);

select is_empty(
  $$
    select c.relname::text
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p')
      and not c.relrowsecurity
  $$,
  'DB-SCH-01 every table in public has row level security enabled'
);

select tables_are(
  'public',
  array[
    'regions', 'cities', 'neighborhoods', 'salon_categories', 'service_categories',
    'profiles', 'platform_roles',
    'salons', 'salon_category_links', 'salon_members',
    'staff', 'services', 'staff_services', 'salon_hours', 'staff_hours', 'availability_exceptions',
    'audit_logs',
    -- Phase 2
    'client_salon_profiles', 'bookings', 'booking_services', 'booking_events',
    'booking_status_transitions', 'client_service_history',
    'notifications', 'notification_deliveries', 'notification_preferences',
    'media', 'portfolio_consents',
    -- Phase 3
    'reviews', 'favorites',
    -- Phase 5
    'push_tokens',
    -- Phase 6
    'content_reports'
  ],
  'DB-SCH-01 public contains exactly the tables with their RLS, grants and tests'
);

select is_empty(
  $$
    select c.relname::text
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p')
      and not exists (select 1 from pg_catalog.pg_policy p where p.polrelid = c.oid)
  $$,
  'DB-SCH-01 every table in public has at least one policy'
);

select * from finish();
rollback;
