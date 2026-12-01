-- DB-MOB-01: push_tokens RLS and constraints (docs/testing/test-plan.md §3.7, docs/security/rls-matrix.md row 52).
begin;
select plan(9);

-- Test users
insert into auth.users (id, email) values
  ('30000000-0000-4000-8000-000000000001', 'db-mob-01-u1@salonix.test'),
  ('30000000-0000-4000-8000-000000000002', 'db-mob-01-u2@salonix.test');

-- 1. Anonymous has no access
set local role anon;
select throws_matching(
  $$ select * from public.push_tokens $$,
  'permission denied',
  'DB-MOB-01 anon cannot read push_tokens'
);

-- 2. User 1 inserts token
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "30000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);

insert into public.push_tokens (user_id, token, platform)
values ('30000000-0000-4000-8000-000000000001', 'ExponentPushToken[user1-token-12345]', 'android');

select results_eq(
  $$ select token, platform from public.push_tokens where user_id = '30000000-0000-4000-8000-000000000001' $$,
  $$ values ('ExponentPushToken[user1-token-12345]'::text, 'android'::text) $$,
  'DB-MOB-01 user 1 can insert and select their own push token'
);

-- 3. User 2 cannot see User 1's token
select set_config('request.jwt.claims', '{"sub": "30000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);

select is_empty(
  $$ select * from public.push_tokens where user_id = '30000000-0000-4000-8000-000000000001' $$,
  'DB-MOB-01 user 2 cannot see user 1 push token'
);

-- 4. User 2 cannot insert token with user 1's user_id
select throws_matching(
  $$
    insert into public.push_tokens (user_id, token, platform)
    values ('30000000-0000-4000-8000-000000000001', 'ExponentPushToken[user2-token-12345]', 'ios')
  $$,
  'new row violates row-level security policy',
  'DB-MOB-01 user 2 cannot insert push token for user 1'
);

-- 5. User 2 cannot update User 1's token
update public.push_tokens set platform = 'ios' where token = 'ExponentPushToken[user1-token-12345]';

select results_eq(
  $$ select platform from public.push_tokens where token = 'ExponentPushToken[user1-token-12345]' $$,
  $$ select null::text where false $$,
  'DB-MOB-01 user 2 update on user 1 token touches zero rows'
);

-- 6. User 2 cannot delete User 1's token
delete from public.push_tokens where token = 'ExponentPushToken[user1-token-12345]';

select set_config('request.jwt.claims', '{"sub": "30000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
select results_eq(
  $$ select token from public.push_tokens where token = 'ExponentPushToken[user1-token-12345]' $$,
  $$ values ('ExponentPushToken[user1-token-12345]'::text) $$,
  'DB-MOB-01 user 1 token was not deleted by user 2'
);

-- 7. Platform check constraint
select throws_matching(
  $$
    insert into public.push_tokens (user_id, token, platform)
    values ('30000000-0000-4000-8000-000000000001', 'ExponentPushToken[invalid-plat-12345]', 'windows')
  $$,
  'push_tokens_platform_check',
  'DB-MOB-01 invalid platform violates check constraint'
);

-- 8. Token length check constraint
select throws_matching(
  $$
    insert into public.push_tokens (user_id, token, platform)
    values ('30000000-0000-4000-8000-000000000001', 'short', 'ios')
  $$,
  'push_tokens_token_length',
  'DB-MOB-01 token too short violates check constraint'
);

-- 9. User 1 can delete their own token
delete from public.push_tokens where token = 'ExponentPushToken[user1-token-12345]';
select is_empty(
  $$ select * from public.push_tokens where token = 'ExponentPushToken[user1-token-12345]' $$,
  'DB-MOB-01 user 1 can delete their own push token'
);

select * from finish();
rollback;
