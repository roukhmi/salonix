-- DB-CRM-01: member-only CRM and statistics RPCs have fixed, bounded query shapes.
begin;
select plan(7);

insert into auth.users (id, email, email_confirmed_at) values
  ('29000000-0000-4000-8000-000000000001', 'db-crm-owner@salonix.test', now()),
  ('29000000-0000-4000-8000-000000000002', 'db-crm-outsider@salonix.test', now());

insert into public.salons (id, slug, name, audience, city_id)
values (
  '29000000-0000-4000-8000-0000000000a1',
  'db-phase4-crm',
  'DB Phase 4 CRM',
  'unisex',
  (select id from public.cities where slug = 'rabat')
);
insert into public.salon_members (salon_id, user_id, role)
values ('29000000-0000-4000-8000-0000000000a1', '29000000-0000-4000-8000-000000000001', 'owner');

create function pg_temp.as_user(p_id text)
returns void
language sql
as $$
  select set_config('request.jwt.claims',
    pg_catalog.json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
$$;

set local role authenticated;
select set_config('request.jwt.claims', '', true);
select throws_ok(
  $$ select * from public.get_salon_clients('29000000-0000-4000-8000-0000000000a1') $$,
  'PT403', 'NOT_AUTHORIZED', 'DB-CRM-01 CRM requires a signed-in salon member'
);

select pg_temp.as_user('29000000-0000-4000-8000-000000000002');
select throws_ok(
  $$ select * from public.get_salon_stats(
    '29000000-0000-4000-8000-0000000000a1', current_date, current_date
  ) $$,
  'PT403', 'NOT_AUTHORIZED', 'DB-CRM-01 another salon cannot read dashboard statistics'
);

select pg_temp.as_user('29000000-0000-4000-8000-000000000001');
select throws_ok(
  $$ select * from public.get_salon_clients(
    '29000000-0000-4000-8000-0000000000a1', 'x'
  ) $$,
  'PT422', 'INVALID_CLIENT_QUERY', 'DB-CRM-01 CRM search rejects overly short queries'
);
select throws_ok(
  $$ select * from public.get_salon_clients(
    '29000000-0000-4000-8000-0000000000a1', null, 101, 0
  ) $$,
  'PT422', 'INVALID_CLIENT_QUERY', 'DB-CRM-01 CRM result pages have a hard maximum'
);
select is(
  (select count(*)::integer from public.get_salon_clients(
    '29000000-0000-4000-8000-0000000000a1'
  )),
  0,
  'DB-CRM-01 an authorized empty CRM query returns no client rows'
);
select throws_ok(
  $$ select * from public.get_salon_stats(
    '29000000-0000-4000-8000-0000000000a1',
    current_date,
    current_date + 90
  ) $$,
  'PT422', 'INVALID_STATS_RANGE', 'DB-CRM-01 statistics are limited to 90 days'
);
select is(
  (select appointment_count from public.get_salon_stats(
    '29000000-0000-4000-8000-0000000000a1',
    current_date,
    current_date
  )),
  0::bigint,
  'DB-CRM-01 authorized statistics return one bounded aggregate row'
);

select * from finish();
rollback;
