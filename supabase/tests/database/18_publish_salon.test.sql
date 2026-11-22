-- DB-PUB-01: publish_salon / unpublish_salon — owner or manager only, SALON_SUSPENDED,
-- completeness (SALON_INCOMPLETE with the missing items hours, services, staff in the error
-- detail), idempotency, published_at kept, audit logs. docs/database/phase-2-contracts.md §4.1.
begin;
select plan(25);

insert into auth.users (id, email) values
  ('18000000-0000-4000-8000-000000000001', 'db-pub-01-owner@salonix.test'),
  ('18000000-0000-4000-8000-000000000002', 'db-pub-01-manager@salonix.test'),
  ('18000000-0000-4000-8000-000000000003', 'db-pub-01-staff@salonix.test'),
  ('18000000-0000-4000-8000-000000000004', 'db-pub-01-customer@salonix.test');

insert into public.salons (id, slug, name, audience, city_id, status, suspended_at) values
  ('18000000-0000-4000-8000-0000000000a1', 'db-pub-01', 'DB-PUB-01', 'unisex',
    (select id from public.cities where slug = 'rabat'), 'draft', null),
  ('18000000-0000-4000-8000-0000000000a2', 'db-pub-01-susp', 'DB-PUB-01 Suspended', 'unisex',
    (select id from public.cities where slug = 'rabat'), 'suspended', now());

insert into public.salon_members (salon_id, user_id, role) values
  ('18000000-0000-4000-8000-0000000000a1', '18000000-0000-4000-8000-000000000001', 'owner'),
  ('18000000-0000-4000-8000-0000000000a1', '18000000-0000-4000-8000-000000000002', 'manager'),
  ('18000000-0000-4000-8000-0000000000a1', '18000000-0000-4000-8000-000000000003', 'staff'),
  ('18000000-0000-4000-8000-0000000000a2', '18000000-0000-4000-8000-000000000001', 'owner');

-- Error as 'SQLSTATE MESSAGE [DETAIL]' (pgTAP's throws_ok does not check the detail).
create function pg_temp.err(p_sql text)
returns text
language plpgsql
as $$
declare
  v_state text;
  v_message text;
  v_detail text;
begin
  execute p_sql;
  return 'no error';
exception
  when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
    return v_state || ' ' || v_message || coalesce(' [' || nullif(v_detail, '') || ']', '');
end;
$$;

create function pg_temp.as_user(p_user text)
returns void
language sql
as $$
  select set_config('request.jwt.claims',
    pg_catalog.json_build_object('sub', '18000000-0000-4000-8000-0000000000' || p_user, 'role', 'authenticated')::text, true);
$$;

set local role authenticated;

-- ---------------------------------------------------------------------------------------------
-- Authorization
-- ---------------------------------------------------------------------------------------------
select set_config('request.jwt.claims', '', true);
select throws_ok($$ select public.publish_salon('18000000-0000-4000-8000-0000000000a1') $$,
  'PT403', 'NOT_AUTHORIZED', 'DB-PUB-01 no session → NOT_AUTHORIZED');

select pg_temp.as_user('03');
select throws_ok($$ select public.publish_salon('18000000-0000-4000-8000-0000000000a1') $$,
  'PT403', 'NOT_AUTHORIZED', 'DB-PUB-01 a staff member cannot publish → NOT_AUTHORIZED');
select throws_ok($$ select public.unpublish_salon('18000000-0000-4000-8000-0000000000a1') $$,
  'PT403', 'NOT_AUTHORIZED', 'DB-PUB-01 a staff member cannot unpublish → NOT_AUTHORIZED');

select pg_temp.as_user('04');
select throws_ok($$ select public.publish_salon('18000000-0000-4000-8000-0000000000a1') $$,
  'PT403', 'NOT_AUTHORIZED', 'DB-PUB-01 a non-member cannot publish → NOT_AUTHORIZED');

select pg_temp.as_user('01');
select throws_ok($$ select public.publish_salon(gen_random_uuid()) $$,
  'PT403', 'NOT_AUTHORIZED', 'DB-PUB-01 unknown salon → NOT_AUTHORIZED');

select throws_ok($$ select public.publish_salon('18000000-0000-4000-8000-0000000000a2') $$,
  'PT409', 'SALON_SUSPENDED', 'DB-PUB-01 a suspended salon cannot be published → SALON_SUSPENDED');
select throws_ok($$ select public.unpublish_salon('18000000-0000-4000-8000-0000000000a2') $$,
  'PT409', 'SALON_SUSPENDED', 'DB-PUB-01 a suspended salon cannot be unpublished → SALON_SUSPENDED');

-- ---------------------------------------------------------------------------------------------
-- Completeness
-- ---------------------------------------------------------------------------------------------
select is(pg_temp.err($$ select public.publish_salon('18000000-0000-4000-8000-0000000000a1') $$),
  'PT422 SALON_INCOMPLETE [hours,services,staff]',
  'DB-PUB-01 a new salon misses hours, services and staff (detail lists them)');

reset role;
insert into public.salon_hours (salon_id, weekday, opens_at, closes_at)
values ('18000000-0000-4000-8000-0000000000a1', 2, '09:00', '18:00');
set local role authenticated;
select pg_temp.as_user('01');

select is(pg_temp.err($$ select public.publish_salon('18000000-0000-4000-8000-0000000000a1') $$),
  'PT422 SALON_INCOMPLETE [services,staff]',
  'DB-PUB-01 with opening hours: services and staff still missing');

reset role;
insert into public.staff (id, salon_id, display_name, is_active, is_bookable, deleted_at) values
  ('18000000-0000-4000-8000-0000000000b1', '18000000-0000-4000-8000-0000000000a1', 'Bookable', true, true, null),
  ('18000000-0000-4000-8000-0000000000b2', '18000000-0000-4000-8000-0000000000a1', 'Not bookable', true, false, null),
  ('18000000-0000-4000-8000-0000000000b3', '18000000-0000-4000-8000-0000000000a1', 'Deleted', true, true, now());
set local role authenticated;
select pg_temp.as_user('01');

select is(pg_temp.err($$ select public.publish_salon('18000000-0000-4000-8000-0000000000a1') $$),
  'PT422 SALON_INCOMPLETE [services]',
  'DB-PUB-01 with a bookable staff member: an active service is still missing');

reset role;
insert into public.services (id, salon_id, name, price_minor, duration_minutes, is_active, deleted_at) values
  ('18000000-0000-4000-8000-0000000000f1', '18000000-0000-4000-8000-0000000000a1', 'Active', 5000, 30, true, null),
  ('18000000-0000-4000-8000-0000000000f2', '18000000-0000-4000-8000-0000000000a1', 'Inactive', 5000, 30, false, null);
-- Assigned only to unusable staff, or an inactive service to the bookable one.
insert into public.staff_services (salon_id, staff_id, service_id) values
  ('18000000-0000-4000-8000-0000000000a1', '18000000-0000-4000-8000-0000000000b2', '18000000-0000-4000-8000-0000000000f1'),
  ('18000000-0000-4000-8000-0000000000a1', '18000000-0000-4000-8000-0000000000b3', '18000000-0000-4000-8000-0000000000f1'),
  ('18000000-0000-4000-8000-0000000000a1', '18000000-0000-4000-8000-0000000000b1', '18000000-0000-4000-8000-0000000000f2');
set local role authenticated;
select pg_temp.as_user('01');

select is(pg_temp.err($$ select public.publish_salon('18000000-0000-4000-8000-0000000000a1') $$),
  'PT422 SALON_INCOMPLETE [staff]',
  'DB-PUB-01 an active service must be assigned to an active, bookable, non-deleted staff member');

select is(
  (select status::text from public.salons where id = '18000000-0000-4000-8000-0000000000a1'),
  'draft',
  'DB-PUB-01 a refused publication leaves the salon in draft');

reset role;
insert into public.staff_services (salon_id, staff_id, service_id) values
  ('18000000-0000-4000-8000-0000000000a1', '18000000-0000-4000-8000-0000000000b1', '18000000-0000-4000-8000-0000000000f1');
set local role authenticated;

-- A manager publishes.
select pg_temp.as_user('02');
select results_eq(
  $$ select status::text, published_at = now() from public.publish_salon('18000000-0000-4000-8000-0000000000a1') $$,
  $$ values ('published'::text, true) $$,
  'DB-PUB-01 a complete salon is published by a manager (published_at = now())');

select results_eq(
  $$ select status::text, published_at = now() from public.publish_salon('18000000-0000-4000-8000-0000000000a1') $$,
  $$ values ('published'::text, true) $$,
  'DB-PUB-01 publishing again is idempotent');

reset role;
-- Make the first publication look older, then unpublish / republish.
update public.salons set published_at = now() - interval '10 days' where id = '18000000-0000-4000-8000-0000000000a1';
set local role authenticated;
select pg_temp.as_user('01');

select results_eq(
  $$ select status::text, published_at = now() - interval '10 days' from public.unpublish_salon('18000000-0000-4000-8000-0000000000a1') $$,
  $$ values ('draft'::text, true) $$,
  'DB-PUB-01 the owner unpublishes: back to draft, published_at kept');

select results_eq(
  $$ select status::text from public.unpublish_salon('18000000-0000-4000-8000-0000000000a1') $$,
  $$ values ('draft'::text) $$,
  'DB-PUB-01 unpublishing again is idempotent');

select results_eq(
  $$ select status::text, published_at = now() - interval '10 days' from public.publish_salon('18000000-0000-4000-8000-0000000000a1') $$,
  $$ values ('published'::text, true) $$,
  'DB-PUB-01 republishing keeps the first published_at');

-- The salon is now visible to anon (published), and bookable.
reset role;
set local role anon;
select is(
  (select count(*)::integer from public.salons where id = '18000000-0000-4000-8000-0000000000a1'),
  1,
  'DB-PUB-01 a published salon is visible to anon');
reset role;

select results_eq(
  $$ select action, right(actor_id::text, 2), entity_type, entity_id::text, salon_id::text, metadata ->> 'slug'
     from public.audit_logs where entity_id = '18000000-0000-4000-8000-0000000000a1' order by id $$,
  $$ values ('salon.published'::text, '02'::text, 'salon'::text, '18000000-0000-4000-8000-0000000000a1'::text,
             '18000000-0000-4000-8000-0000000000a1'::text, 'db-pub-01'::text),
            ('salon.unpublished', '01', 'salon', '18000000-0000-4000-8000-0000000000a1',
             '18000000-0000-4000-8000-0000000000a1', 'db-pub-01'),
            ('salon.published', '01', 'salon', '18000000-0000-4000-8000-0000000000a1',
             '18000000-0000-4000-8000-0000000000a1', 'db-pub-01') $$,
  'DB-PUB-01 every effective change writes one audit row; idempotent calls write none');

-- Deactivating the only bookable staff member does not unpublish, but a new publication would
-- be refused (completeness is checked when publishing).
update public.staff set is_active = false where id = '18000000-0000-4000-8000-0000000000b1';
set local role authenticated;
select pg_temp.as_user('01');
select results_eq(
  $$ select status::text from public.publish_salon('18000000-0000-4000-8000-0000000000a1') $$,
  $$ values ('published'::text) $$,
  'DB-PUB-01 publish on an already published salon returns it unchanged');
select results_eq(
  $$ select status::text from public.unpublish_salon('18000000-0000-4000-8000-0000000000a1') $$,
  $$ values ('draft'::text) $$,
  'DB-PUB-01 unpublish');
select is(pg_temp.err($$ select public.publish_salon('18000000-0000-4000-8000-0000000000a1') $$),
  'PT422 SALON_INCOMPLETE [staff]',
  'DB-PUB-01 completeness is re-checked on the next publication');
reset role;

-- Direct status changes stay impossible for owners (column grants, DB-SCH-08).
set local role authenticated;
select pg_temp.as_user('01');
select throws_ok(
  $$ update public.salons set status = 'published' where id = '18000000-0000-4000-8000-0000000000a1' $$,
  '42501', null, 'DB-PUB-01 owners cannot bypass publish_salon with a direct update');
reset role;

set local role anon;
select throws_ok($$ select public.publish_salon('18000000-0000-4000-8000-0000000000a1') $$,
  '42501', null, 'DB-PUB-01 anon cannot execute publish_salon');
select throws_ok($$ select public.unpublish_salon('18000000-0000-4000-8000-0000000000a1') $$,
  '42501', null, 'DB-PUB-01 anon cannot execute unpublish_salon');
reset role;

select * from finish();
rollback;
