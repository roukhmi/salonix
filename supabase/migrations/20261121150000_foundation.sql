-- Phase 1 foundation: extensions, the private schema, default-deny privileges, enums and shared
-- helpers. Contract: docs/database/erd.md §2 and §4, docs/security/rls-matrix.md §1.

-- ---------------------------------------------------------------------------------------------
-- Extensions
-- ---------------------------------------------------------------------------------------------
-- btree_gist: equality on uuid/smallint inside GiST exclusion constraints (hours, later bookings).
create extension if not exists btree_gist with schema extensions;

-- ---------------------------------------------------------------------------------------------
-- Private schema: helper functions and internal objects. Not listed in [api] schemas, so
-- PostgREST never exposes it. API roles need USAGE because RLS policies call its helpers.
-- ---------------------------------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Default deny. Supabase grants every new table, sequence and function created by `postgres` in
-- `public` to anon and authenticated (default ACLs defined `for role postgres`). Remove those
-- defaults so each object is granted explicitly, as listed in docs/security/rls-matrix.md.
-- service_role keeps its defaults (trusted jobs only). PUBLIC's built-in EXECUTE on functions
-- cannot be revoked per schema, so every function revokes it explicitly; the privilege audit test
-- (DB-SCH-02) fails if one is missed.
-- ---------------------------------------------------------------------------------------------
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on functions from anon, authenticated;

revoke create on schema public from anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Enums used by Phase 1 tables (docs/database/erd.md §4)
-- ---------------------------------------------------------------------------------------------
create type public.app_locale as enum ('ar', 'fr', 'en');
create type public.account_type as enum ('customer', 'business');
create type public.platform_role as enum ('admin', 'moderator');
create type public.salon_audience as enum ('men', 'women', 'unisex');
create type public.salon_status as enum ('draft', 'published', 'suspended');
create type public.salon_member_role as enum ('owner', 'manager', 'staff');
create type public.booking_mode as enum ('automatic', 'manual');
create type public.price_type as enum ('fixed', 'starting_at', 'on_request');
create type public.availability_exception_kind as enum ('closure', 'time_off', 'break', 'extra_hours');

-- ---------------------------------------------------------------------------------------------
-- Range of local wall-clock times, used by the opening/working hours exclusion constraints.
-- Bounds are '[)' so 09:00–12:00 and 12:00–14:00 do not overlap.
-- ---------------------------------------------------------------------------------------------
create type private.timerange as range (subtype = time);

-- The constructors get PUBLIC EXECUTE by default. Only roles that write hours need the
-- two-argument constructor: it is evaluated by the exclusion constraint's index expression with
-- the privileges of the writing role.
revoke all on function private.timerange(time, time) from public;
revoke all on function private.timerange(time, time, text) from public;
revoke all on function private.timemultirange() from public;
revoke all on function private.timemultirange(private.timerange) from public;
revoke all on function private.timemultirange(private.timerange[]) from public;
grant execute on function private.timerange(time, time) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------------------------------
create function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

revoke all on function private.set_updated_at() from public;
