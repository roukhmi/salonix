-- DB-SCH-09: audit_logs is append-only, even for the table owner; API roles cannot write it and
-- only platform admins read it (docs/database/erd.md §3.8).
begin;
select plan(11);

insert into auth.users (id, email) values
  ('09000000-0000-4000-8000-000000000001', 'db-sch-09-user@salonix.test'),
  ('09000000-0000-4000-8000-000000000002', 'db-sch-09-admin@salonix.test');

insert into public.platform_roles (user_id, role) values
  ('09000000-0000-4000-8000-000000000002', 'admin');

-- Written as the owner (postgres) on behalf of a signed-in user: actor comes from auth.uid().
select set_config('request.jwt.claims', '{"sub": "09000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);

select lives_ok(
  $$ select private.write_audit_log('test.recorded', 'salon', '09000000-0000-4000-8000-0000000000a1', null, '{"k": 1}') $$,
  'DB-SCH-09 private.write_audit_log appends a row'
);

select set_config('request.jwt.claims', '', true);

select results_eq(
  $$ select actor_id::text, entity_type, metadata from public.audit_logs where action = 'test.recorded' $$,
  $$ values ('09000000-0000-4000-8000-000000000001'::text, 'salon'::text, '{"k": 1}'::jsonb) $$,
  'DB-SCH-09 the row records the actor from auth.uid() and the metadata'
);

select throws_ok(
  $$ update public.audit_logs set action = 'test.changed' where action = 'test.recorded' $$,
  'P0001', 'AUDIT_LOGS_APPEND_ONLY', 'DB-SCH-09 update raises, even for the table owner'
);

select throws_ok(
  $$ delete from public.audit_logs where action = 'test.recorded' $$,
  'P0001', 'AUDIT_LOGS_APPEND_ONLY', 'DB-SCH-09 delete raises, even for the table owner'
);

select throws_ok(
  $$ truncate public.audit_logs $$,
  'P0001', 'AUDIT_LOGS_APPEND_ONLY', 'DB-SCH-09 truncate raises, even for the table owner'
);

select is(
  (select count(*)::integer from public.audit_logs where action = 'test.recorded'),
  1,
  'DB-SCH-09 the row is still there'
);

-- API roles
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "09000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);

select throws_ok(
  $$ insert into public.audit_logs (action, entity_type) values ('test.forged', 'salon') $$,
  '42501', null, 'DB-SCH-09 authenticated cannot insert audit rows directly'
);

select throws_ok(
  $$ select private.write_audit_log('test.forged', 'salon', null, null, '{}') $$,
  '42501', null, 'DB-SCH-09 authenticated cannot call private.write_audit_log'
);

select is_empty(
  $$ select id from public.audit_logs where action = 'test.recorded' $$,
  'DB-SCH-09 a non-admin user reads no audit rows'
);

select set_config('request.jwt.claims', '{"sub": "09000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);

select is(
  (select count(*)::integer from public.audit_logs where action = 'test.recorded'),
  1,
  'DB-SCH-09 a platform admin reads audit rows'
);

reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;

select throws_ok(
  $$ select id from public.audit_logs limit 1 $$,
  '42501', null, 'DB-SCH-09 anon cannot read audit_logs'
);

reset role;

select * from finish();
rollback;
