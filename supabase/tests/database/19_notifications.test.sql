-- DB-NTF-01: private.notify_booking — recipients per event (booking-engine.md §6), payload
-- (phase-2-contracts.md §5, incl. start_local computed by Postgres in the salon time zone),
-- e-mail outbox rows gated by preferences (in-app rows always), channels (expired/completed are
-- in-app only); notifications and notification_preferences RLS.
begin;
select plan(32);

insert into auth.users (id, email, raw_user_meta_data) values
  ('19000000-0000-4000-8000-000000000001', 'db-ntf-01-owner@salonix.test', '{"full_name": "Owner"}'),
  ('19000000-0000-4000-8000-000000000002', 'db-ntf-01-manager@salonix.test', '{"full_name": "Manager"}'),
  ('19000000-0000-4000-8000-000000000003', 'db-ntf-01-staff@salonix.test', '{"full_name": "Staff"}'),
  ('19000000-0000-4000-8000-000000000004', 'db-ntf-01-staff2@salonix.test', '{"full_name": "Staff Two"}'),
  ('19000000-0000-4000-8000-000000000005', 'db-ntf-01-customer@salonix.test', '{"full_name": "Customer", "locale": "ar"}'),
  ('19000000-0000-4000-8000-000000000006', 'db-ntf-01-paris@salonix.test', '{"full_name": "Paris Owner"}');

insert into public.salons (id, slug, name, audience, city_id, status, published_at, timezone) values
  ('19000000-0000-4000-8000-0000000000a1', 'db-ntf-01', 'Salon Atlas', 'unisex',
    (select id from public.cities where slug = 'casablanca'), 'published', now(), 'Africa/Casablanca'),
  ('19000000-0000-4000-8000-0000000000a2', 'db-ntf-01-paris', 'Salon Paris', 'unisex',
    (select id from public.cities where slug = 'casablanca'), 'published', now(), 'Europe/Paris');

insert into public.salon_members (salon_id, user_id, role) values
  ('19000000-0000-4000-8000-0000000000a1', '19000000-0000-4000-8000-000000000001', 'owner'),
  ('19000000-0000-4000-8000-0000000000a1', '19000000-0000-4000-8000-000000000002', 'manager'),
  ('19000000-0000-4000-8000-0000000000a1', '19000000-0000-4000-8000-000000000003', 'staff'),
  ('19000000-0000-4000-8000-0000000000a1', '19000000-0000-4000-8000-000000000004', 'staff'),
  ('19000000-0000-4000-8000-0000000000a2', '19000000-0000-4000-8000-000000000006', 'owner');

-- b1 = S, b2 = S2, b3 = Paris (no account), b4 = the owner as a staff member.
insert into public.staff (id, salon_id, user_id, display_name) values
  ('19000000-0000-4000-8000-0000000000b1', '19000000-0000-4000-8000-0000000000a1', '19000000-0000-4000-8000-000000000003', 'S'),
  ('19000000-0000-4000-8000-0000000000b2', '19000000-0000-4000-8000-0000000000a1', '19000000-0000-4000-8000-000000000004', 'S2'),
  ('19000000-0000-4000-8000-0000000000b3', '19000000-0000-4000-8000-0000000000a2', null, 'P'),
  ('19000000-0000-4000-8000-0000000000b4', '19000000-0000-4000-8000-0000000000a1', '19000000-0000-4000-8000-000000000001', 'O');

insert into public.client_salon_profiles (id, salon_id, customer_id, display_name) values
  ('19000000-0000-4000-8000-0000000000d1', '19000000-0000-4000-8000-0000000000a1', '19000000-0000-4000-8000-000000000005', 'Client Arabe'),
  ('19000000-0000-4000-8000-0000000000d2', '19000000-0000-4000-8000-0000000000a2', '19000000-0000-4000-8000-000000000005', 'Client Paris'),
  ('19000000-0000-4000-8000-0000000000d3', '19000000-0000-4000-8000-0000000000a1', null, 'Walk-in');

create function pg_temp.bk(p_id text, p_salon text, p_staff text, p_profile text, p_customer uuid,
  p_start timestamptz, p_minutes integer, p_status public.booking_status)
returns void
language sql
as $$
  insert into public.bookings (id, salon_id, staff_id, client_profile_id, customer_id, start_at, end_at, blocked_until,
    status, booking_mode, source, total_duration_minutes, expires_at, cancellation_reason)
  values (('19000000-0000-4000-8000-0000000001' || p_id)::uuid, ('19000000-0000-4000-8000-0000000000' || p_salon)::uuid,
    ('19000000-0000-4000-8000-0000000000' || p_staff)::uuid, ('19000000-0000-4000-8000-0000000000' || p_profile)::uuid,
    p_customer, p_start, p_start + make_interval(mins => p_minutes), p_start + make_interval(mins => p_minutes),
    p_status, 'manual', 'marketplace_web', p_minutes,
    case when p_status = 'pending' then p_start - interval '1 hour' end, null);
$$;

create function pg_temp.ev(p_id text, p_from public.booking_status, p_to public.booking_status, p_actor public.booking_actor)
returns void
language sql
as $$
  insert into public.booking_events (booking_id, from_status, to_status, actor_kind)
  values (('19000000-0000-4000-8000-0000000001' || p_id)::uuid, p_from, p_to, p_actor);
$$;

-- k1: pending request at Salon Atlas, 2027-01-15 10:00–10:45 (Casablanca = UTC+0), two services.
select pg_temp.bk('01', 'a1', 'b1', 'd1', '19000000-0000-4000-8000-000000000005', '2027-01-15 10:00+00', 45, 'pending');
insert into public.booking_services (booking_id, position, service_name, price_type, price_minor, duration_minutes, buffer_minutes) values
  ('19000000-0000-4000-8000-000000000101', 1, 'Coupe homme', 'fixed', 8000, 30, 0),
  ('19000000-0000-4000-8000-000000000101', 2, 'Barbe', 'fixed', 3000, 15, 0);
select pg_temp.ev('01', null, 'pending', 'customer');

-- ---------------------------------------------------------------------------------------------
-- booking_requested: recipients and payload
-- ---------------------------------------------------------------------------------------------
select is(private.notify_booking('19000000-0000-4000-8000-000000000101', 'booking_requested'), 4,
  'DB-NTF-01 booking_requested inserts one notification per recipient');

select set_eq(
  $$ select right(user_id::text, 2) as u, payload ->> 'audience' as audience from public.notifications
     where booking_id = '19000000-0000-4000-8000-000000000101' $$,
  $$ values ('05', 'customer'), ('01', 'salon'), ('02', 'salon'), ('03', 'salon') $$,
  'DB-NTF-01 recipients: the customer, the owner, the manager and the assigned staff member (not other staff)');

select is(
  (select payload from public.notifications where booking_id = '19000000-0000-4000-8000-000000000101'
     and user_id = '19000000-0000-4000-8000-000000000005'),
  '{"booking_id": "19000000-0000-4000-8000-000000000101", "status": "pending", "salon_name": "Salon Atlas",
    "salon_slug": "db-ntf-01", "start_at": "2027-01-15T10:00:00Z", "end_at": "2027-01-15T10:45:00Z",
    "timezone": "Africa/Casablanca", "start_local": "2027-01-15T10:00", "services": ["Coupe homme", "Barbe"],
    "audience": "customer"}'::jsonb,
  'DB-NTF-01 the customer payload has exactly the documented keys (no client_name)');

select is(
  (select payload from public.notifications where booking_id = '19000000-0000-4000-8000-000000000101'
     and user_id = '19000000-0000-4000-8000-000000000002'),
  '{"booking_id": "19000000-0000-4000-8000-000000000101", "status": "pending", "salon_name": "Salon Atlas",
    "salon_slug": "db-ntf-01", "start_at": "2027-01-15T10:00:00Z", "end_at": "2027-01-15T10:45:00Z",
    "timezone": "Africa/Casablanca", "start_local": "2027-01-15T10:00", "services": ["Coupe homme", "Barbe"],
    "audience": "salon", "client_name": "Client Arabe"}'::jsonb,
  'DB-NTF-01 salon payloads add client_name (the contact snapshot)');

select results_eq(
  $$ select count(*)::integer, bool_and(d.status = 'pending' and d.attempts = 0 and d.next_attempt_at <= now()
       and d.channel = 'email')
     from public.notification_deliveries d join public.notifications n on n.id = d.notification_id
     where n.booking_id = '19000000-0000-4000-8000-000000000101' $$,
  $$ values (4, true) $$,
  'DB-NTF-01 one pending e-mail outbox row per recipient');

-- ---------------------------------------------------------------------------------------------
-- start_local in another time zone
-- ---------------------------------------------------------------------------------------------
select pg_temp.bk('02', 'a2', 'b3', 'd2', '19000000-0000-4000-8000-000000000005', '2027-01-15 10:00+00', 30, 'confirmed');
select pg_temp.ev('02', null, 'confirmed', 'customer');

select is(private.notify_booking('19000000-0000-4000-8000-000000000102', 'booking_confirmed'), 2,
  'DB-NTF-01 automatic confirmation: customer + salon owner (staff without account skipped)');

select results_eq(
  $$ select payload ->> 'start_at', payload ->> 'start_local', payload ->> 'timezone', payload ->> 'status'
     from public.notifications where booking_id = '19000000-0000-4000-8000-000000000102'
       and user_id = '19000000-0000-4000-8000-000000000005' $$,
  $$ values ('2027-01-15T10:00:00Z'::text, '2027-01-15T11:00'::text, 'Europe/Paris'::text, 'confirmed'::text) $$,
  'DB-NTF-01 start_local is the salon wall-clock time computed by Postgres (Paris = UTC+1 in January)');

-- ---------------------------------------------------------------------------------------------
-- Audience by actor, reasons, channels
-- ---------------------------------------------------------------------------------------------
-- k3: approved by the salon → customer only.
select pg_temp.bk('03', 'a1', 'b1', 'd1', '19000000-0000-4000-8000-000000000005', '2027-01-15 12:00+00', 30, 'confirmed');
select pg_temp.ev('03', null, 'pending', 'customer');
select pg_temp.ev('03', 'pending', 'confirmed', 'salon');
select is(private.notify_booking('19000000-0000-4000-8000-000000000103', 'booking_confirmed'), 1,
  'DB-NTF-01 confirmation by the salon (approval) notifies the customer only');

-- k4: cancelled by the customer → salon; preferences: the manager disabled cancellation e-mails.
select pg_temp.bk('04', 'a1', 'b1', 'd1', '19000000-0000-4000-8000-000000000005', '2027-01-15 13:00+00', 30, 'cancelled');
select pg_temp.ev('04', 'confirmed', 'cancelled', 'customer');
insert into public.notification_preferences (user_id, channel, event_type, enabled) values
  ('19000000-0000-4000-8000-000000000002', 'email', 'booking_cancelled', false),
  ('19000000-0000-4000-8000-000000000001', 'email', 'booking_cancelled', true),
  ('19000000-0000-4000-8000-000000000003', 'email', 'booking_requested', false);

select is(private.notify_booking('19000000-0000-4000-8000-000000000104', 'booking_cancelled'), 3,
  'DB-NTF-01 cancellation by the customer notifies the salon (owner, manager, assigned staff)');

select set_eq(
  $$ select right(n.user_id::text, 2) as u, (d.id is not null) as has_email
     from public.notifications n left join public.notification_deliveries d on d.notification_id = n.id
     where n.booking_id = '19000000-0000-4000-8000-000000000104' $$,
  $$ values ('01', true), ('02', false), ('03', true) $$,
  'DB-NTF-01 a disabled e-mail preference skips the outbox row; the in-app notification is still written');

-- k5: cancelled by the salon with a reason → customer only, reason in the payload.
select pg_temp.bk('05', 'a1', 'b1', 'd1', '19000000-0000-4000-8000-000000000005', '2027-01-15 14:00+00', 30, 'cancelled');
update public.bookings set cancellation_reason = 'Empêchement' where id = '19000000-0000-4000-8000-000000000105';
select pg_temp.ev('05', 'confirmed', 'cancelled', 'salon');
select is(private.notify_booking('19000000-0000-4000-8000-000000000105', 'booking_cancelled'), 1,
  'DB-NTF-01 cancellation by the salon notifies the customer only');
select results_eq(
  $$ select payload ->> 'reason', payload ->> 'audience' from public.notifications
     where booking_id = '19000000-0000-4000-8000-000000000105' $$,
  $$ values ('Empêchement'::text, 'customer'::text) $$,
  'DB-NTF-01 cancellation payloads carry the reason');

-- k6: cancelled by an admin → both sides.
select pg_temp.bk('06', 'a1', 'b1', 'd1', '19000000-0000-4000-8000-000000000005', '2027-01-15 15:00+00', 30, 'cancelled');
select pg_temp.ev('06', 'confirmed', 'cancelled', 'admin');
select is(private.notify_booking('19000000-0000-4000-8000-000000000106', 'booking_cancelled'), 4,
  'DB-NTF-01 cancellation by an admin notifies the customer and the salon');

-- k7: rejection → customer, reason key present (null when none given).
select pg_temp.bk('07', 'a1', 'b1', 'd1', '19000000-0000-4000-8000-000000000005', '2027-01-15 16:00+00', 30, 'rejected');
select pg_temp.ev('07', 'pending', 'rejected', 'salon');
select is(private.notify_booking('19000000-0000-4000-8000-000000000107', 'booking_rejected'), 1,
  'DB-NTF-01 rejection notifies the customer only');
select ok(
  (select payload ? 'reason' and payload -> 'reason' = 'null'::jsonb from public.notifications
   where booking_id = '19000000-0000-4000-8000-000000000107'),
  'DB-NTF-01 rejection payloads have a reason key (null when no reason was given)');

-- In-app preferences never suppress the notification row.
insert into public.notification_preferences (user_id, channel, event_type, enabled) values
  ('19000000-0000-4000-8000-000000000005', 'in_app', 'booking_completed', false);

-- k8: expiry → both sides, in-app only; completion → customer, in-app only; no-show-free path.
select pg_temp.bk('08', 'a1', 'b1', 'd1', '19000000-0000-4000-8000-000000000005', '2027-01-15 17:00+00', 30, 'expired');
select pg_temp.ev('08', 'pending', 'expired', 'system');
select is(private.notify_booking('19000000-0000-4000-8000-000000000108', 'booking_expired'), 4,
  'DB-NTF-01 expiry notifies the customer and the salon');

select pg_temp.bk('09', 'a1', 'b1', 'd1', '19000000-0000-4000-8000-000000000005', '2027-01-14 09:00+00', 30, 'completed');
select pg_temp.ev('09', 'confirmed', 'completed', 'salon');
select is(private.notify_booking('19000000-0000-4000-8000-000000000109', 'booking_completed'), 1,
  'DB-NTF-01 completion notifies the customer (even with in-app disabled: preferences only gate e-mail)');

select is_empty(
  $$ select 1 from public.notification_deliveries d join public.notifications n on n.id = d.notification_id
     where n.booking_id in ('19000000-0000-4000-8000-000000000108', '19000000-0000-4000-8000-000000000109') $$,
  'DB-NTF-01 expiry and completion are in-app only (no e-mail outbox rows)');

-- k10: reminder → customer, reminder key, e-mail.
select pg_temp.bk('10', 'a1', 'b1', 'd1', '19000000-0000-4000-8000-000000000005', '2027-01-15 18:00+00', 30, 'confirmed');
select pg_temp.ev('10', null, 'confirmed', 'customer');
select is(private.notify_booking('19000000-0000-4000-8000-000000000110', 'booking_reminder', '2h'), 1,
  'DB-NTF-01 a reminder notifies the customer only');
select results_eq(
  $$ select n.payload ->> 'reminder', n.payload ->> 'audience', count(d.id)::integer
     from public.notifications n left join public.notification_deliveries d on d.notification_id = n.id
     where n.booking_id = '19000000-0000-4000-8000-000000000110' group by 1, 2 $$,
  $$ values ('2h'::text, 'customer'::text, 1) $$,
  'DB-NTF-01 reminder payloads carry the kind and get an e-mail outbox row');

-- k11: walk-in (no customer account) on S2's chair: expiry notifies the salon side only, and the
-- assigned staff member is S2.
select pg_temp.bk('11', 'a1', 'b2', 'd3', null, '2027-01-15 10:00+00', 30, 'expired');
select pg_temp.ev('11', 'pending', 'expired', 'system');
select is(private.notify_booking('19000000-0000-4000-8000-000000000111', 'booking_expired'), 3,
  'DB-NTF-01 a booking without a customer account notifies no customer');
select set_eq(
  $$ select right(user_id::text, 2) as u from public.notifications where booking_id = '19000000-0000-4000-8000-000000000111' $$,
  $$ values ('01'), ('02'), ('04') $$,
  'DB-NTF-01 the assigned staff member is the booking''s staff (S2 here)');

-- k12: the owner is also the assigned staff member → notified once as salon.
select pg_temp.bk('12', 'a1', 'b4', 'd1', '19000000-0000-4000-8000-000000000005', '2027-01-15 10:00+00', 30, 'expired');
select pg_temp.ev('12', 'pending', 'expired', 'system');
select is(private.notify_booking('19000000-0000-4000-8000-000000000112', 'booking_expired'), 3,
  'DB-NTF-01 salon recipients are de-duplicated (owner who is also the assigned staff member)');

select is(private.notify_booking(gen_random_uuid(), 'booking_requested'), 0,
  'DB-NTF-01 an unknown booking notifies nobody');

-- ---------------------------------------------------------------------------------------------
-- RLS: notifications
-- ---------------------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "19000000-0000-4000-8000-000000000005", "role": "authenticated"}', true);

select is(
  (select count(*)::integer from public.notifications where user_id <> '19000000-0000-4000-8000-000000000005'),
  0,
  'DB-NTF-01 a user sees only their own notifications');

select is(
  (select count(*)::integer from public.notifications),
  (select count(*)::integer from public.notifications where user_id = '19000000-0000-4000-8000-000000000005'),
  'DB-NTF-01 (own rows are visible)');

select lives_ok(
  $$ update public.notifications set read_at = now() where booking_id = '19000000-0000-4000-8000-000000000101' $$,
  'DB-NTF-01 a user marks their notification as read');

select throws_ok(
  $$ update public.notifications set payload = '{}' where booking_id = '19000000-0000-4000-8000-000000000101' $$,
  '42501', null, 'DB-NTF-01 only read_at is updatable');

-- notification_preferences: own rows only.
select lives_ok(
  $$ insert into public.notification_preferences (channel, event_type, enabled) values ('email', 'booking_reminder', false) $$,
  'DB-NTF-01 a user stores a preference (user_id defaults to auth.uid())');

select throws_ok(
  $$ insert into public.notification_preferences (user_id, channel, event_type, enabled)
     values ('19000000-0000-4000-8000-000000000001', 'email', 'booking_reminder', false) $$,
  '42501', null, 'DB-NTF-01 a user cannot store a preference for someone else');

select results_eq(
  $$ select right(user_id::text, 2), channel::text, event_type::text, enabled from public.notification_preferences
     order by channel, event_type $$,
  $$ values ('05'::text, 'email'::text, 'booking_reminder'::text, false),
            ('05', 'in_app', 'booking_completed', false) $$,
  'DB-NTF-01 a user sees only their own preferences');

reset role;

select is(
  (select count(*)::integer from public.notifications where read_at is not null),
  1,
  'DB-NTF-01 the read marker touched only the caller''s notification');

select * from finish();
rollback;
