-- DB-NTF-03: e-mail outbox state machine — claim_notification_deliveries (due e-mail rows only,
-- skip locked, pending → sending, attempts + 1, recipient e-mail and locale; stale sending rows
-- reclaimed after 10 minutes, never beyond 5 attempts) and complete_notification_delivery
-- (sent / skipped final; failed retries after 2^attempts minutes up to 5 attempts, then stays
-- failed); service role only. docs/database/phase-2-contracts.md §4.7.
begin;
select plan(36);

insert into auth.users (id, email, raw_user_meta_data) values
  ('21000000-0000-4000-8000-000000000001', 'db-ntf-03-c@salonix.test', '{"locale": "ar"}'),
  ('21000000-0000-4000-8000-000000000002', 'db-ntf-03-o@salonix.test', '{}');

insert into public.notifications (id, user_id, type, payload) values
  ('21000000-0000-4000-8000-0000000000e1', '21000000-0000-4000-8000-000000000001', 'booking_requested', '{"k": 1}'),
  ('21000000-0000-4000-8000-0000000000e2', '21000000-0000-4000-8000-000000000002', 'booking_requested', '{"k": 2}'),
  ('21000000-0000-4000-8000-0000000000e3', '21000000-0000-4000-8000-000000000001', 'booking_confirmed', '{"k": 3}'),
  ('21000000-0000-4000-8000-0000000000e4', '21000000-0000-4000-8000-000000000001', 'booking_confirmed', '{"k": 4}'),
  ('21000000-0000-4000-8000-0000000000e5', '21000000-0000-4000-8000-000000000001', 'booking_rejected', '{"k": 5}'),
  ('21000000-0000-4000-8000-0000000000e6', '21000000-0000-4000-8000-000000000001', 'booking_cancelled', '{"k": 6}'),
  ('21000000-0000-4000-8000-0000000000e7', '21000000-0000-4000-8000-000000000001', 'booking_reminder', '{"k": 7}');

-- 9001 due · 9002 due · 9003 push (not e-mail) · 9004 not yet due · 9005 failed with attempts left,
-- due · 9006 failed for good · 9007 sent.
insert into public.notification_deliveries (id, notification_id, channel, status, attempts, next_attempt_at)
overriding system value values
  (9001, '21000000-0000-4000-8000-0000000000e1', 'email', 'pending', 0, now() - interval '1 minute'),
  (9002, '21000000-0000-4000-8000-0000000000e2', 'email', 'pending', 0, now()),
  (9003, '21000000-0000-4000-8000-0000000000e3', 'push', 'pending', 0, now() - interval '1 minute'),
  (9004, '21000000-0000-4000-8000-0000000000e4', 'email', 'pending', 0, now() + interval '10 minutes'),
  (9005, '21000000-0000-4000-8000-0000000000e5', 'email', 'failed', 2, now() - interval '1 minute'),
  (9006, '21000000-0000-4000-8000-0000000000e6', 'email', 'failed', 5, null),
  (9007, '21000000-0000-4000-8000-0000000000e7', 'email', 'sent', 1, null);

create function pg_temp.state(p_id bigint)
returns text
language sql
as $$
  select d.status || '/' || d.attempts || '/' ||
    coalesce(extract(epoch from (d.next_attempt_at - now()))::integer::text, 'null')
  from public.notification_deliveries d where d.id = p_id;
$$;

set local role service_role;

select results_eq(
  $$ select delivery_id, channel::text, attempts::integer, notification_id::text, type::text, payload,
       recipient_email, recipient_locale::text
     from public.claim_notification_deliveries(2) $$,
  $$ values (9001::bigint, 'email'::text, 1, '21000000-0000-4000-8000-0000000000e1'::text, 'booking_requested'::text,
             '{"k": 1}'::jsonb, 'db-ntf-03-c@salonix.test'::text, 'ar'::text),
            (9005::bigint, 'email', 3, '21000000-0000-4000-8000-0000000000e5', 'booking_rejected',
             '{"k": 5}'::jsonb, 'db-ntf-03-c@salonix.test', 'ar') $$,
  'DB-NTF-03 claim returns the oldest due e-mail deliveries (pending or failed with attempts left), up to p_limit');

select is(pg_temp.state(9001), 'sending/1/-60', 'DB-NTF-03 claimed rows move to sending with attempts + 1');

select results_eq(
  $$ select delivery_id, attempts::integer, recipient_email, recipient_locale::text
     from public.claim_notification_deliveries() $$,
  $$ values (9002::bigint, 1, 'db-ntf-03-o@salonix.test'::text, 'fr'::text) $$,
  'DB-NTF-03 the next claim returns the remaining due row (locale defaults to the profile locale, fr)');

select is_empty($$ select * from public.claim_notification_deliveries() $$,
  'DB-NTF-03 nothing else is due: sending, not-yet-due, push, final and exhausted rows are never claimed');

select is(pg_temp.state(9003), 'pending/0/-60', 'DB-NTF-03 push deliveries are not claimed (e-mail only)');

-- Completion
select lives_ok($$ select public.complete_notification_delivery(9001, 'sent', null, 'msg-9001') $$,
  'DB-NTF-03 complete: sent');
select results_eq(
  $$ select status::text, next_attempt_at, provider_message_id, last_error from public.notification_deliveries where id = 9001 $$,
  $$ values ('sent'::text, null::timestamptz, 'msg-9001'::text, null::text) $$,
  'DB-NTF-03 sent is final (no next attempt) and records the provider message id');

select throws_ok($$ select public.complete_notification_delivery(9001, 'sent') $$,
  'PT409', 'INVALID_TRANSITION', 'DB-NTF-03 a final delivery cannot be completed again');

select lives_ok($$ select public.complete_notification_delivery(9005, 'failed', 'SMTP 451') $$,
  'DB-NTF-03 complete: failed (3rd attempt)');
select is(pg_temp.state(9005), 'failed/3/480', 'DB-NTF-03 failed after 3 attempts → retry in 2^3 = 8 minutes');
select is((select last_error from public.notification_deliveries where id = 9005), 'SMTP 451',
  'DB-NTF-03 the error is recorded');
select is_empty($$ select * from public.claim_notification_deliveries() $$,
  'DB-NTF-03 a failed delivery is not claimed before its next attempt');

-- Let time pass: 4th attempt.
reset role;
update public.notification_deliveries set next_attempt_at = now() - interval '1 second' where id = 9005;
set local role service_role;
select is((select attempts::integer from public.claim_notification_deliveries()), 4,
  'DB-NTF-03 once due, a failed delivery is claimed again (4th attempt)');
select lives_ok($$ select public.complete_notification_delivery(9005, 'failed', repeat('e', 3000)) $$,
  'DB-NTF-03 complete: failed (4th attempt, long error)');
select is(pg_temp.state(9005), 'failed/4/960', 'DB-NTF-03 failed after 4 attempts → retry in 2^4 = 16 minutes');
select is((select char_length(last_error) from public.notification_deliveries where id = 9005), 2000,
  'DB-NTF-03 errors are truncated to 2000 characters');

-- 5th and last attempt.
reset role;
update public.notification_deliveries set next_attempt_at = now() where id = 9005;
set local role service_role;
select is((select attempts::integer from public.claim_notification_deliveries()), 5,
  'DB-NTF-03 5th attempt claimed');
select lives_ok($$ select public.complete_notification_delivery(9005, 'failed', 'SMTP 550') $$,
  'DB-NTF-03 complete: failed (5th attempt)');
select is(pg_temp.state(9005), 'failed/5/null', 'DB-NTF-03 after 5 attempts the delivery stays failed for good');

reset role;
update public.notification_deliveries set next_attempt_at = now() - interval '1 hour' where id = 9006;
set local role service_role;
select is_empty($$ select * from public.claim_notification_deliveries() $$,
  'DB-NTF-03 a delivery that failed 5 times is never claimed again, even with a past next_attempt_at');

-- First failure → 2 minutes; invalid targets.
reset role;
update public.notification_deliveries set next_attempt_at = now() where id = 9004;
set local role service_role;
select is((select delivery_id from public.claim_notification_deliveries()), 9004::bigint, 'DB-NTF-03 claim 9004');
select throws_ok($$ select public.complete_notification_delivery(9004, 'pending') $$,
  'PT409', 'INVALID_TRANSITION', 'DB-NTF-03 pending is not a completion status');
select throws_ok($$ select public.complete_notification_delivery(9004, 'sending') $$,
  'PT409', 'INVALID_TRANSITION', 'DB-NTF-03 sending is not a completion status');
select lives_ok($$ select public.complete_notification_delivery(9004, 'failed', 'timeout') $$,
  'DB-NTF-03 complete: failed (1st attempt)');
select is(pg_temp.state(9004), 'failed/1/120', 'DB-NTF-03 failed after 1 attempt → retry in 2^1 = 2 minutes');

select lives_ok($$ select public.complete_notification_delivery(9002, 'skipped', 'no e-mail address') $$,
  'DB-NTF-03 complete: skipped');
select is(pg_temp.state(9002), 'skipped/1/null', 'DB-NTF-03 skipped is final');

select throws_ok($$ select public.complete_notification_delivery(9003, 'sent') $$,
  'PT409', 'INVALID_TRANSITION', 'DB-NTF-03 a delivery that was not claimed cannot be completed');
select throws_ok($$ select public.complete_notification_delivery(999999, 'sent') $$,
  'PT404', 'NOT_FOUND', 'DB-NTF-03 unknown delivery → NOT_FOUND');

-- ---------------------------------------------------------------------------------------------
-- Stale 'sending' rows (the worker crashed after claiming): reclaimed once updated_at is more than
-- 10 minutes old, counting as an attempt, never beyond 5 attempts; a stale row that already used
-- its 5 attempts ends as failed. The rows are inserted with a backdated updated_at (an update
-- would be re-stamped by the updated_at trigger).
-- ---------------------------------------------------------------------------------------------
reset role;
insert into public.notifications (id, user_id, type, payload) values
  ('21000000-0000-4000-8000-0000000000e8', '21000000-0000-4000-8000-000000000001', 'booking_requested', '{"k": 8}'),
  ('21000000-0000-4000-8000-0000000000e9', '21000000-0000-4000-8000-000000000001', 'booking_requested', '{"k": 9}'),
  ('21000000-0000-4000-8000-0000000000ea', '21000000-0000-4000-8000-000000000001', 'booking_requested', '{"k": 10}'),
  ('21000000-0000-4000-8000-0000000000eb', '21000000-0000-4000-8000-000000000001', 'booking_requested', '{"k": 11}');
insert into public.notification_deliveries (id, notification_id, channel, status, attempts, next_attempt_at, updated_at)
overriding system value values
  (9008, '21000000-0000-4000-8000-0000000000e8', 'email', 'sending', 2, now() - interval '30 minutes', now() - interval '11 minutes'),
  (9009, '21000000-0000-4000-8000-0000000000e9', 'email', 'sending', 1, now() - interval '30 minutes', now() - interval '5 minutes'),
  (9010, '21000000-0000-4000-8000-0000000000ea', 'email', 'sending', 5, now() - interval '30 minutes', now() - interval '11 minutes'),
  (9011, '21000000-0000-4000-8000-0000000000eb', 'email', 'sending', 5, now() - interval '30 minutes', now() - interval '5 minutes');
set local role service_role;

select results_eq(
  $$ select delivery_id, attempts::integer, payload from public.claim_notification_deliveries() $$,
  $$ values (9008::bigint, 3, '{"k": 8}'::jsonb) $$,
  'DB-NTF-03 a sending row untouched for more than 10 minutes is reclaimed (attempt 3); recent and exhausted ones are not returned');

select results_eq(
  $$ select status::text, attempts::integer, updated_at = now() from public.notification_deliveries where id = 9008 $$,
  $$ values ('sending'::text, 3, true) $$,
  'DB-NTF-03 the reclaim counts as an attempt and starts a new 10-minute lease (updated_at refreshed)');

select results_eq(
  $$ select status::text, attempts::integer, last_error, next_attempt_at from public.notification_deliveries where id = 9010 $$,
  $$ values ('failed'::text, 5, 'worker did not complete'::text, null::timestamptz) $$,
  'DB-NTF-03 a stale sending row that used its 5 attempts becomes failed for good (worker did not complete), never a 6th attempt');

select results_eq(
  $$ select id, status::text, attempts::integer from public.notification_deliveries where id in (9009, 9011) order by id $$,
  $$ values (9009::bigint, 'sending'::text, 1), (9011::bigint, 'sending'::text, 5) $$,
  'DB-NTF-03 sending rows updated less than 10 minutes ago are left alone (the worker may still be sending)');

select lives_ok($$ select public.complete_notification_delivery(9008, 'sent', null, 'msg-9008') $$,
  'DB-NTF-03 a reclaimed delivery is completed normally');

select is_empty($$ select * from public.claim_notification_deliveries() $$,
  'DB-NTF-03 nothing left to claim');

reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "21000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
select throws_ok($$ select * from public.claim_notification_deliveries() $$,
  '42501', null, 'DB-NTF-03 authenticated cannot claim deliveries');
reset role;

select * from finish();
rollback;
