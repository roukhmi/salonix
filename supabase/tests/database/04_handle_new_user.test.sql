-- DB-SCH-04: the sign-up trigger creates a profile from raw_user_meta_data; invalid metadata falls
-- back to defaults and never blocks the sign-up (docs/database/erd.md §3.2).
begin;
select plan(11);

insert into auth.users (id, email, raw_user_meta_data) values
  ('04000000-0000-4000-8000-000000000001', 'db-sch-04-1@salonix.test',
    '{"full_name": "  Amina El Idrissi  ", "locale": "ar", "account_type": "business", "phone": "+212612345678", "role": "admin"}'),
  ('04000000-0000-4000-8000-000000000002', 'db-sch-04-2@salonix.test',
    '{"full_name": "John Smith", "locale": "en"}'),
  ('04000000-0000-4000-8000-000000000003', 'db-sch-04-3@salonix.test',
    '{"full_name": 123, "locale": "de", "account_type": "admin"}'),
  ('04000000-0000-4000-8000-000000000004', 'db-sch-04-4@salonix.test', null),
  ('04000000-0000-4000-8000-000000000005', 'db-sch-04-5@salonix.test', '[1, 2]'),
  ('04000000-0000-4000-8000-000000000006', 'db-sch-04-6@salonix.test',
    jsonb_build_object('full_name', ' ' || repeat('a', 119) || '   bbbbbbbbbb')),
  ('04000000-0000-4000-8000-000000000007', 'db-sch-04-7@salonix.test',
    '{"full_name": "Youssef", "locale": "AR", "account_type": ["business"]}');

select results_eq(
  $$
    select full_name, locale::text, account_type::text, phone, avatar_path
    from public.profiles where id = '04000000-0000-4000-8000-000000000001'
  $$,
  $$ values ('Amina El Idrissi'::text, 'ar'::text, 'business'::text, null::text, null::text) $$,
  'DB-SCH-04 valid metadata: trimmed full_name, locale and account_type copied; other keys ignored'
);

select results_eq(
  $$
    select full_name, locale::text, account_type::text
    from public.profiles where id = '04000000-0000-4000-8000-000000000002'
  $$,
  $$ values ('John Smith'::text, 'en'::text, 'customer'::text) $$,
  'DB-SCH-04 missing account_type defaults to customer'
);

select results_eq(
  $$
    select full_name, locale::text, account_type::text
    from public.profiles where id = '04000000-0000-4000-8000-000000000003'
  $$,
  $$ values (''::text, 'fr'::text, 'customer'::text) $$,
  'DB-SCH-04 invalid types and values fall back to defaults'
);

select results_eq(
  $$
    select full_name, locale::text, account_type::text
    from public.profiles where id = '04000000-0000-4000-8000-000000000004'
  $$,
  $$ values (''::text, 'fr'::text, 'customer'::text) $$,
  'DB-SCH-04 null metadata gives a default profile'
);

select results_eq(
  $$
    select full_name, locale::text, account_type::text
    from public.profiles where id = '04000000-0000-4000-8000-000000000005'
  $$,
  $$ values (''::text, 'fr'::text, 'customer'::text) $$,
  'DB-SCH-04 non-object metadata gives a default profile'
);

select is(
  (select full_name from public.profiles where id = '04000000-0000-4000-8000-000000000006'),
  repeat('a', 119),
  'DB-SCH-04 full_name is capped at 120 characters and re-trimmed after the cut'
);

select results_eq(
  $$
    select full_name, locale::text, account_type::text
    from public.profiles where id = '04000000-0000-4000-8000-000000000007'
  $$,
  $$ values ('Youssef'::text, 'fr'::text, 'customer'::text) $$,
  'DB-SCH-04 locale is case-sensitive and a non-string account_type is ignored'
);

select is(
  (select count(*)::integer from public.profiles where id::text like '04000000-0000-4000-8000-%'),
  7,
  'DB-SCH-04 exactly one profile per new auth user'
);

select ok(
  (select created_at is not null and updated_at is not null
   from public.profiles where id = '04000000-0000-4000-8000-000000000002'),
  'DB-SCH-04 profile timestamps are set'
);

delete from auth.users where id = '04000000-0000-4000-8000-000000000002';

select is_empty(
  $$ select id from public.profiles where id = '04000000-0000-4000-8000-000000000002' $$,
  'DB-SCH-04 deleting the auth user deletes the profile (cascade)'
);

select throws_ok(
  $$ update public.profiles set phone = '0612345678' where id = '04000000-0000-4000-8000-000000000001' $$,
  '23514',
  null,
  'DB-SCH-04 profile phone must be Moroccan E.164'
);

select * from finish();
rollback;
