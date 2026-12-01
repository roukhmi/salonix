-- SEC-06 / DB-ADM-01: platform administration and moderation (docs/database/phase-6-contracts.md).
-- A admin · M moderator · U ordinary user (customer) · O salon owner.
begin;
select plan(35);

insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
  ('31000000-0000-4000-8000-000000000001', 'db-adm-01-a@salonix.test', '{"full_name": "Admin A"}', now()),
  ('31000000-0000-4000-8000-000000000002', 'db-adm-01-m@salonix.test', '{"full_name": "Moderator M"}', now()),
  ('31000000-0000-4000-8000-000000000003', 'db-adm-01-u@salonix.test', '{"full_name": "User U"}', now()),
  ('31000000-0000-4000-8000-000000000004', 'db-adm-01-o@salonix.test', '{"full_name": "Owner O"}', now());

insert into public.platform_roles (user_id, role) values
  ('31000000-0000-4000-8000-000000000001', 'admin'),
  ('31000000-0000-4000-8000-000000000002', 'moderator');

insert into public.salons (id, slug, name, audience, city_id, status, published_at, booking_mode)
values (
  '31000000-0000-4000-8000-0000000000a1', 'db-adm-01-salon', 'DB-ADM-01 Salon', 'unisex',
  (select id from public.cities where slug = 'rabat'), 'published', now() - interval '10 days', 'manual'
);
insert into public.salon_members (salon_id, user_id, role)
values ('31000000-0000-4000-8000-0000000000a1', '31000000-0000-4000-8000-000000000004', 'owner');
insert into public.staff (id, salon_id, display_name, is_active, is_bookable)
values ('31000000-0000-4000-8000-0000000000b1', '31000000-0000-4000-8000-0000000000a1', 'Chair', true, true);
insert into public.client_salon_profiles (id, salon_id, customer_id, display_name)
values ('31000000-0000-4000-8000-0000000000c1', '31000000-0000-4000-8000-0000000000a1',
  '31000000-0000-4000-8000-000000000003', 'U');
insert into public.bookings (id, salon_id, staff_id, client_profile_id, customer_id, start_at, end_at,
  blocked_until, status, booking_mode, source, total_duration_minutes, status_changed_at)
values ('31000000-0000-4000-8000-0000000000d1', '31000000-0000-4000-8000-0000000000a1',
  '31000000-0000-4000-8000-0000000000b1', '31000000-0000-4000-8000-0000000000c1',
  '31000000-0000-4000-8000-000000000003', now() - interval '2 days',
  now() - interval '2 days' + interval '30 minutes', now() - interval '2 days' + interval '30 minutes',
  'completed', 'manual', 'marketplace_web', 30, now() - interval '1 day');
insert into public.reviews (id, booking_id, salon_id, customer_id, rating, comment, reviewer_name)
values ('31000000-0000-4000-8000-0000000000e1', '31000000-0000-4000-8000-0000000000d1',
  '31000000-0000-4000-8000-0000000000a1', '31000000-0000-4000-8000-000000000003', 2, 'Spam text', 'User U.');

create function pg_temp.as_user(p_id text)
returns void
language sql
as $$
  select set_config('request.jwt.claims',
    pg_catalog.json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
$$;

-- ---------------------------------------------------------------------------------------------
-- Anonymous callers have no access at all.
-- ---------------------------------------------------------------------------------------------
set local role anon;
select throws_ok(
  $$ select public.admin_platform_stats() $$,
  '42501', null, 'SEC-06 anon cannot execute admin_platform_stats'
);
select throws_ok(
  $$ select * from public.content_reports $$,
  '42501', null, 'SEC-06 anon cannot read content_reports'
);

-- ---------------------------------------------------------------------------------------------
-- Ordinary user U: every admin and moderation RPC is refused; reporting works.
-- ---------------------------------------------------------------------------------------------
set local role authenticated;
select pg_temp.as_user('31000000-0000-4000-8000-000000000003');

select throws_ok($$ select public.admin_platform_stats() $$,
  'PT403', 'NOT_AUTHORIZED', 'SEC-06 a user cannot read platform stats');
select throws_ok($$ select * from public.admin_list_users() $$,
  'PT403', 'NOT_AUTHORIZED', 'SEC-06 a user cannot list users');
select throws_ok(
  $$ select public.admin_set_salon_suspended('31000000-0000-4000-8000-0000000000a1', true, 'x') $$,
  'PT403', 'NOT_AUTHORIZED', 'SEC-06 a user cannot suspend a salon');
select throws_ok(
  $$ select public.admin_set_salon_verified('31000000-0000-4000-8000-0000000000a1', true) $$,
  'PT403', 'NOT_AUTHORIZED', 'SEC-06 a user cannot verify a salon');
select throws_ok(
  $$ select public.admin_set_platform_role('31000000-0000-4000-8000-000000000003', 'admin') $$,
  'PT403', 'NOT_AUTHORIZED', 'SEC-06 a user cannot grant themselves a platform role');
select throws_ok(
  $$ select public.moderate_review('31000000-0000-4000-8000-0000000000e1', 'hidden') $$,
  'PT403', 'NOT_AUTHORIZED', 'SEC-06 a user cannot moderate a review');
select throws_ok(
  $$ select public.resolve_report(gen_random_uuid(), 'resolved') $$,
  'PT403', 'NOT_AUTHORIZED', 'SEC-06 a user cannot resolve a report');
select throws_ok(
  $$ insert into public.content_reports (reporter_id, target_type, target_id, reason)
     values ('31000000-0000-4000-8000-000000000003', 'salon', gen_random_uuid(), 'spam') $$,
  '42501', null, 'SEC-06 content_reports is not directly writable');

select lives_ok(
  $$ select public.report_content('review', '31000000-0000-4000-8000-0000000000e1', 'spam', '  Advertising  ') $$,
  'DB-ADM-01 a user reports a published review'
);
select throws_ok(
  $$ select public.report_content('review', '31000000-0000-4000-8000-0000000000e1', 'spam') $$,
  'PT409', 'ALREADY_REPORTED', 'DB-ADM-01 one open report per user and target');
select throws_ok(
  $$ select public.report_content('salon', '31000000-0000-4000-8000-0000000000a1', 'bogus') $$,
  'PT422', 'INVALID_REASON', 'DB-ADM-01 the reason must be one of the allowed values');
select throws_ok(
  $$ select public.report_content('salon', gen_random_uuid(), 'fake') $$,
  'PT404', 'NOT_FOUND', 'DB-ADM-01 an unknown target is NOT_FOUND');
select results_eq(
  $$ select reason, details, status::text from public.content_reports $$,
  $$ values ('spam'::text, 'Advertising'::text, 'open'::text) $$,
  'DB-ADM-01 the reporter sees their own report (details trimmed)'
);

-- ---------------------------------------------------------------------------------------------
-- Moderator M: moderates content, cannot administer salons or users.
-- ---------------------------------------------------------------------------------------------
select pg_temp.as_user('31000000-0000-4000-8000-000000000002');

select is(
  (select count(*)::integer from public.content_reports), 1,
  'DB-ADM-01 a moderator sees every report'
);
select lives_ok(
  $$ select public.resolve_report((select id from public.content_reports), 'reviewing') $$,
  'DB-ADM-01 a moderator takes a report into review'
);
select lives_ok(
  $$ select public.moderate_review('31000000-0000-4000-8000-0000000000e1', 'hidden', 'Spam') $$,
  'DB-ADM-01 a moderator hides a review'
);
select throws_ok(
  $$ select public.moderate_review('31000000-0000-4000-8000-0000000000e1', 'hidden') $$,
  'PT409', 'INVALID_TRANSITION', 'DB-ADM-01 moderating to the current status is refused');
select is(
  (select rating_count from public.salons where id = '31000000-0000-4000-8000-0000000000a1'), 0,
  'DB-ADM-01 a hidden review leaves the salon rating'
);
select ok(
  (public.admin_platform_stats() ->> 'reports_open')::integer >= 1,
  'DB-ADM-01 a moderator reads platform stats'
);
select throws_ok(
  $$ select public.admin_set_salon_suspended('31000000-0000-4000-8000-0000000000a1', true, 'x') $$,
  'PT403', 'NOT_AUTHORIZED', 'SEC-06 a moderator cannot suspend a salon');
select throws_ok($$ select * from public.admin_list_users() $$,
  'PT403', 'NOT_AUTHORIZED', 'SEC-06 a moderator cannot list users');

-- ---------------------------------------------------------------------------------------------
-- Admin A.
-- ---------------------------------------------------------------------------------------------
select pg_temp.as_user('31000000-0000-4000-8000-000000000001');

select throws_ok(
  $$ select public.admin_set_salon_suspended('31000000-0000-4000-8000-0000000000a1', true, '   ') $$,
  'PT422', 'INVALID_REASON', 'DB-ADM-01 suspending requires a reason');
select lives_ok(
  $$ select public.admin_set_salon_suspended('31000000-0000-4000-8000-0000000000a1', true, 'Fraud') $$,
  'DB-ADM-01 an admin suspends a salon'
);
select results_eq(
  $$ select status::text, suspension_reason, suspended_at is not null
     from public.salons where id = '31000000-0000-4000-8000-0000000000a1' $$,
  $$ values ('suspended'::text, 'Fraud'::text, true) $$,
  'DB-ADM-01 the suspended salon records the reason'
);
select lives_ok(
  $$ select public.admin_set_salon_suspended('31000000-0000-4000-8000-0000000000a1', false) $$,
  'DB-ADM-01 an admin lifts a suspension'
);
select results_eq(
  $$ select status::text, suspension_reason is null
     from public.salons where id = '31000000-0000-4000-8000-0000000000a1' $$,
  $$ values ('published'::text, true) $$,
  'DB-ADM-01 a previously published salon is published again'
);
select lives_ok(
  $$ select public.admin_set_salon_verified('31000000-0000-4000-8000-0000000000a1', true) $$,
  'DB-ADM-01 an admin verifies a salon'
);
select throws_ok(
  $$ select public.admin_set_platform_role('31000000-0000-4000-8000-000000000001', null) $$,
  'PT409', 'CANNOT_CHANGE_OWN_ROLE', 'DB-ADM-01 an admin cannot change their own role');
select lives_ok(
  $$ select public.admin_set_platform_role('31000000-0000-4000-8000-000000000003', 'moderator') $$,
  'DB-ADM-01 an admin grants the moderator role'
);
select results_eq(
  $$ select email, full_name, platform_role::text from public.admin_list_users('db-adm-01-u') $$,
  $$ values ('db-adm-01-u@salonix.test'::text, 'User U'::text, 'moderator'::text) $$,
  'DB-ADM-01 admin_list_users searches by e-mail and shows the role'
);
select lives_ok(
  $$ select public.resolve_report((select id from public.content_reports), 'resolved', 'Hidden') $$,
  'DB-ADM-01 an admin resolves a report'
);
select throws_ok(
  $$ select public.resolve_report((select id from public.content_reports), 'dismissed') $$,
  'PT409', 'INVALID_TRANSITION', 'DB-ADM-01 a closed report cannot change again');
select set_eq(
  $$ select action from public.audit_logs
     where actor_id in ('31000000-0000-4000-8000-000000000001', '31000000-0000-4000-8000-000000000002') $$,
  $$ values ('content_report.reviewing'), ('review.hidden'), ('salon.suspended'),
       ('salon.unsuspended'), ('salon.verified'), ('platform_role.granted'),
       ('content_report.resolved') $$,
  'DB-ADM-01 every admin and moderator action is audited'
);

select * from finish();
rollback;
