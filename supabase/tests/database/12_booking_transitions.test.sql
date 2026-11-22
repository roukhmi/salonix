-- DB-BKG-03: booking_status_transitions equals the documented state machine (booking-engine.md
-- §1.1 = @salonix/domain BOOKING_TRANSITIONS) and transition_booking enforces it: actor kinds,
-- forbidden transitions (INVALID_TRANSITION), guards, idempotency, events, notifications, audit.
-- Contract: docs/database/phase-2-contracts.md §4.5.
begin;
select plan(46);

-- O owner, M manager, S assigned staff member, S2 other staff member, C customer, X other
-- customer, A platform admin.
insert into auth.users (id, email, raw_user_meta_data) values
  ('12000000-0000-4000-8000-000000000001', 'db-bkg-03-owner@salonix.test', '{"full_name": "Owner"}'),
  ('12000000-0000-4000-8000-000000000002', 'db-bkg-03-manager@salonix.test', '{"full_name": "Manager"}'),
  ('12000000-0000-4000-8000-000000000003', 'db-bkg-03-staff@salonix.test', '{"full_name": "Staff"}'),
  ('12000000-0000-4000-8000-000000000004', 'db-bkg-03-staff2@salonix.test', '{"full_name": "Staff Two"}'),
  ('12000000-0000-4000-8000-000000000005', 'db-bkg-03-customer@salonix.test', '{"full_name": "Customer"}'),
  ('12000000-0000-4000-8000-000000000006', 'db-bkg-03-other@salonix.test', '{"full_name": "Other"}'),
  ('12000000-0000-4000-8000-000000000007', 'db-bkg-03-admin@salonix.test', '{"full_name": "Admin"}');

insert into public.platform_roles (user_id, role) values ('12000000-0000-4000-8000-000000000007', 'admin');

insert into public.salons (id, slug, name, audience, city_id, status, published_at, cancellation_cutoff_minutes) values
  ('12000000-0000-4000-8000-0000000000a1', 'db-bkg-03', 'DB-BKG-03', 'unisex',
    (select id from public.cities where slug = 'rabat'), 'published', now(), 120);

insert into public.salon_members (salon_id, user_id, role) values
  ('12000000-0000-4000-8000-0000000000a1', '12000000-0000-4000-8000-000000000001', 'owner'),
  ('12000000-0000-4000-8000-0000000000a1', '12000000-0000-4000-8000-000000000002', 'manager'),
  ('12000000-0000-4000-8000-0000000000a1', '12000000-0000-4000-8000-000000000003', 'staff'),
  ('12000000-0000-4000-8000-0000000000a1', '12000000-0000-4000-8000-000000000004', 'staff');

insert into public.staff (id, salon_id, user_id, display_name) values
  ('12000000-0000-4000-8000-0000000000b1', '12000000-0000-4000-8000-0000000000a1', '12000000-0000-4000-8000-000000000003', 'Staff'),
  ('12000000-0000-4000-8000-0000000000b2', '12000000-0000-4000-8000-0000000000a1', '12000000-0000-4000-8000-000000000004', 'Staff Two');

insert into public.client_salon_profiles (id, salon_id, customer_id, display_name) values
  ('12000000-0000-4000-8000-0000000000d1', '12000000-0000-4000-8000-0000000000a1', '12000000-0000-4000-8000-000000000005', 'Customer');

-- k<n>: bookings of C on staff b1 (b2 for k12), relative to now().
create function pg_temp.bk(p_id text, p_staff text, p_start timestamptz, p_status public.booking_status, p_expires timestamptz default null)
returns void
language sql
as $$
  insert into public.bookings (
    id, salon_id, staff_id, client_profile_id, customer_id, start_at, end_at, blocked_until, status,
    booking_mode, source, total_duration_minutes, expires_at, created_by
  )
  values (
    ('12000000-0000-4000-8000-0000000001' || p_id)::uuid,
    '12000000-0000-4000-8000-0000000000a1',
    ('12000000-0000-4000-8000-0000000000' || p_staff)::uuid,
    '12000000-0000-4000-8000-0000000000d1',
    '12000000-0000-4000-8000-000000000005',
    p_start, p_start + interval '30 minutes', p_start + interval '30 minutes', p_status,
    'manual', 'marketplace_web', 30, p_expires, '12000000-0000-4000-8000-000000000005'
  );
$$;

select pg_temp.bk('01', 'b1', date_trunc('hour', now()) + interval '2 days', 'pending', now() + interval '10 minutes');
select pg_temp.bk('02', 'b1', date_trunc('hour', now()) + interval '2 days 1 hour', 'pending', now() - interval '1 minute');
select pg_temp.bk('03', 'b1', date_trunc('hour', now()) + interval '2 days 2 hours', 'pending', now() + interval '10 minutes');
select pg_temp.bk('04', 'b1', date_trunc('hour', now()) + interval '2 days 3 hours', 'pending', now() + interval '10 minutes');
select pg_temp.bk('05', 'b1', date_trunc('hour', now()) + interval '2 days 4 hours', 'confirmed');
select pg_temp.bk('06', 'b1', now() + interval '60 minutes', 'confirmed');
select pg_temp.bk('07', 'b1', date_trunc('hour', now()) + interval '2 days 5 hours', 'confirmed');
select pg_temp.bk('08', 'b1', date_trunc('hour', now()) + interval '2 days 6 hours', 'confirmed');
select pg_temp.bk('09', 'b1', now() - interval '10 minutes', 'confirmed');
select pg_temp.bk('10', 'b1', now() - interval '2 hours', 'confirmed');
select pg_temp.bk('11', 'b1', now() - interval '60 minutes', 'confirmed');
select pg_temp.bk('12', 'b2', now() - interval '10 minutes', 'confirmed');
select pg_temp.bk('13', 'b1', date_trunc('hour', now()) + interval '2 days 7 hours', 'confirmed');
select pg_temp.bk('14', 'b1', date_trunc('hour', now()) + interval '2 days 8 hours', 'pending', now() + interval '10 minutes');

create function pg_temp.as_user(p_user text)
returns void
language sql
as $$
  select set_config('request.jwt.claims',
    pg_catalog.json_build_object('sub', '12000000-0000-4000-8000-0000000000' || p_user, 'role', 'authenticated')::text,
    true);
$$;

-- ---------------------------------------------------------------------------------------------
-- The table
-- ---------------------------------------------------------------------------------------------
select set_eq(
  $$ select from_status::text, to_status::text, actor_kind::text from public.booking_status_transitions $$,
  $$ values
       ('pending', 'confirmed', 'salon'),
       ('pending', 'rejected', 'salon'),
       ('pending', 'cancelled', 'customer'),
       ('pending', 'cancelled', 'admin'),
       ('pending', 'expired', 'system'),
       ('confirmed', 'cancelled', 'customer'),
       ('confirmed', 'cancelled', 'salon'),
       ('confirmed', 'cancelled', 'admin'),
       ('confirmed', 'completed', 'salon'),
       ('confirmed', 'no_show', 'salon') $$,
  'DB-BKG-03 booking_status_transitions equals the documented state machine (10 rows)'
);

select is_empty(
  $$ select 1 from public.booking_status_transitions
     where from_status in ('rejected', 'cancelled', 'completed', 'no_show', 'expired') $$,
  'DB-BKG-03 terminal statuses have no outgoing transition'
);

set local role authenticated;

-- ---------------------------------------------------------------------------------------------
-- Identity and visibility
-- ---------------------------------------------------------------------------------------------
select set_config('request.jwt.claims', '', true);
select throws_ok(
  $$ select public.transition_booking('12000000-0000-4000-8000-000000000105', 'cancelled') $$,
  'PT403', 'NOT_AUTHORIZED', 'DB-BKG-03 no session → NOT_AUTHORIZED'
);

select pg_temp.as_user('06');
select throws_ok(
  $$ select public.transition_booking('12000000-0000-4000-8000-000000000105', 'cancelled') $$,
  'PT404', 'NOT_FOUND', 'DB-BKG-03 another customer''s booking → NOT_FOUND'
);

select pg_temp.as_user('01');
select throws_ok(
  $$ select public.transition_booking(gen_random_uuid(), 'confirmed') $$,
  'PT404', 'NOT_FOUND', 'DB-BKG-03 unknown booking → NOT_FOUND'
);

-- ---------------------------------------------------------------------------------------------
-- Salon (owner / manager)
-- ---------------------------------------------------------------------------------------------
select is(
  (public.transition_booking('12000000-0000-4000-8000-000000000101', 'confirmed')).status::text,
  'confirmed',
  'DB-BKG-03 owner approves a pending request (pending → confirmed, salon)'
);

select is(
  (public.transition_booking('12000000-0000-4000-8000-000000000101', 'confirmed')).status::text,
  'confirmed',
  'DB-BKG-03 approving again returns the booking unchanged (idempotent)'
);

select throws_ok(
  $$ select public.transition_booking('12000000-0000-4000-8000-000000000102', 'confirmed') $$,
  'PT409', 'BOOKING_EXPIRED', 'DB-BKG-03 approving a pending request past expires_at → BOOKING_EXPIRED'
);

select pg_temp.as_user('02');
select is(
  (public.transition_booking('12000000-0000-4000-8000-000000000103', 'rejected')).status::text,
  'rejected',
  'DB-BKG-03 manager rejects a pending request without a reason (optional)'
);

select throws_ok(
  $$ select public.transition_booking('12000000-0000-4000-8000-000000000103', 'confirmed') $$,
  'PT409', 'INVALID_TRANSITION', 'DB-BKG-03 a rejected booking cannot be confirmed (terminal)'
);

select throws_ok(
  $$ select public.transition_booking('12000000-0000-4000-8000-000000000114', 'expired') $$,
  'PT409', 'INVALID_TRANSITION', 'DB-BKG-03 the salon cannot expire a request (system only)'
);

select pg_temp.as_user('01');
select throws_ok(
  $$ select public.transition_booking('12000000-0000-4000-8000-000000000107', 'cancelled') $$,
  'PT422', 'REASON_REQUIRED', 'DB-BKG-03 salon cancellation without a reason → REASON_REQUIRED'
);

select throws_ok(
  $$ select public.transition_booking('12000000-0000-4000-8000-000000000107', 'cancelled', '   ') $$,
  'PT422', 'REASON_REQUIRED', 'DB-BKG-03 a blank reason counts as missing'
);

select throws_ok(
  format($$ select public.transition_booking('12000000-0000-4000-8000-000000000107', 'cancelled', %L) $$, repeat('r', 301)),
  'PT422', 'INVALID_REASON', 'DB-BKG-03 a reason over 300 characters → INVALID_REASON'
);

select results_eq(
  $$ select status::text, cancellation_reason
     from public.transition_booking('12000000-0000-4000-8000-000000000107', 'cancelled', '  Fermeture exceptionnelle  ') $$,
  $$ values ('cancelled'::text, 'Fermeture exceptionnelle'::text) $$,
  'DB-BKG-03 salon cancels a confirmed booking with a (trimmed) reason'
);

select throws_ok(
  $$ select public.transition_booking('12000000-0000-4000-8000-000000000110', 'cancelled', 'Trop tard') $$,
  'PT409', 'INVALID_TRANSITION', 'DB-BKG-03 salon cancellation after end_at → INVALID_TRANSITION'
);

select is(
  (public.transition_booking('12000000-0000-4000-8000-000000000112', 'cancelled', 'Urgence')).status::text,
  'cancelled',
  'DB-BKG-03 salon may cancel an appointment in progress (before end_at)'
);

-- ---------------------------------------------------------------------------------------------
-- Assigned staff member and other staff
-- ---------------------------------------------------------------------------------------------
select pg_temp.as_user('03');
select throws_ok(
  $$ select public.transition_booking('12000000-0000-4000-8000-000000000108', 'completed') $$,
  'PT409', 'APPOINTMENT_NOT_STARTED', 'DB-BKG-03 completing before start_at → APPOINTMENT_NOT_STARTED'
);

select throws_ok(
  $$ select public.transition_booking('12000000-0000-4000-8000-000000000108', 'cancelled', 'Non') $$,
  'PT403', 'NOT_AUTHORIZED', 'DB-BKG-03 a plain staff member cannot cancel → NOT_AUTHORIZED'
);

select throws_ok(
  $$ select public.transition_booking('12000000-0000-4000-8000-000000000114', 'confirmed') $$,
  'PT403', 'NOT_AUTHORIZED', 'DB-BKG-03 a plain staff member cannot approve → NOT_AUTHORIZED'
);

select is(
  (public.transition_booking('12000000-0000-4000-8000-000000000109', 'completed')).status::text,
  'completed',
  'DB-BKG-03 the assigned staff member completes a started appointment (salon actor)'
);

select pg_temp.as_user('04');
select throws_ok(
  $$ select public.transition_booking('12000000-0000-4000-8000-000000000111', 'no_show') $$,
  'PT403', 'NOT_AUTHORIZED', 'DB-BKG-03 a staff member not assigned to the booking cannot mark a no-show'
);

select pg_temp.as_user('02');
select is(
  (public.transition_booking('12000000-0000-4000-8000-000000000111', 'no_show')).status::text,
  'no_show',
  'DB-BKG-03 manager marks a started appointment as no-show'
);

select throws_ok(
  $$ select public.transition_booking('12000000-0000-4000-8000-000000000111', 'completed') $$,
  'PT409', 'INVALID_TRANSITION', 'DB-BKG-03 no-show cannot become completed (terminal, no correction in v1)'
);

-- ---------------------------------------------------------------------------------------------
-- Customer
-- ---------------------------------------------------------------------------------------------
select pg_temp.as_user('05');
select throws_ok(
  $$ select public.transition_booking('12000000-0000-4000-8000-000000000114', 'confirmed') $$,
  'PT409', 'INVALID_TRANSITION', 'DB-BKG-03 a customer cannot confirm their own request'
);

select throws_ok(
  $$ select public.transition_booking('12000000-0000-4000-8000-000000000108', 'completed') $$,
  'PT409', 'INVALID_TRANSITION', 'DB-BKG-03 a customer cannot complete a booking'
);

select is(
  (public.transition_booking('12000000-0000-4000-8000-000000000104', 'cancelled')).status::text,
  'cancelled',
  'DB-BKG-03 customer withdraws a pending request (no reason needed)'
);

select is(
  (public.transition_booking('12000000-0000-4000-8000-000000000105', 'cancelled')).status::text,
  'cancelled',
  'DB-BKG-03 customer cancels a confirmed booking before the cutoff'
);

select is(
  (public.transition_booking('12000000-0000-4000-8000-000000000105', 'cancelled')).status::text,
  'cancelled',
  'DB-BKG-03 cancelling again returns the booking unchanged (idempotent)'
);

select throws_ok(
  $$ select public.transition_booking('12000000-0000-4000-8000-000000000106', 'cancelled') $$,
  'PT409', 'CANCELLATION_WINDOW_CLOSED', 'DB-BKG-03 customer cancellation inside the cutoff → CANCELLATION_WINDOW_CLOSED'
);

-- ---------------------------------------------------------------------------------------------
-- Admin
-- ---------------------------------------------------------------------------------------------
select pg_temp.as_user('07');
select throws_ok(
  $$ select public.transition_booking('12000000-0000-4000-8000-000000000114', 'confirmed') $$,
  'PT409', 'INVALID_TRANSITION', 'DB-BKG-03 an admin cannot approve (admins only cancel)'
);

select throws_ok(
  $$ select public.transition_booking('12000000-0000-4000-8000-000000000113', 'cancelled') $$,
  'PT422', 'REASON_REQUIRED', 'DB-BKG-03 admin cancellation without a reason → REASON_REQUIRED'
);

select is(
  (public.transition_booking('12000000-0000-4000-8000-000000000113', 'cancelled', 'Signalement')).status::text,
  'cancelled',
  'DB-BKG-03 an admin cancels a confirmed booking with a reason'
);

reset role;
select set_config('request.jwt.claims', '', true);

-- ---------------------------------------------------------------------------------------------
-- Events, notifications, audit, CRM visit dates
-- ---------------------------------------------------------------------------------------------
select results_eq(
  $$ select right(booking_id::text, 2) as b, from_status::text, to_status::text, actor_kind::text, right(actor_id::text, 2) as a, reason
     from public.booking_events
     where booking_id in (select id from public.bookings where salon_id = '12000000-0000-4000-8000-0000000000a1')
     order by id $$,
  $$ values
       ('01', 'pending', 'confirmed', 'salon', '01', null::text),
       ('03', 'pending', 'rejected', 'salon', '02', null),
       ('07', 'confirmed', 'cancelled', 'salon', '01', 'Fermeture exceptionnelle'),
       ('12', 'confirmed', 'cancelled', 'salon', '01', 'Urgence'),
       ('09', 'confirmed', 'completed', 'salon', '03', null),
       ('11', 'confirmed', 'no_show', 'salon', '02', null),
       ('04', 'pending', 'cancelled', 'customer', '05', null),
       ('05', 'confirmed', 'cancelled', 'customer', '05', null),
       ('13', 'confirmed', 'cancelled', 'admin', '07', 'Signalement') $$,
  'DB-BKG-03 one event per effective change (actor, kind, reason); idempotent calls and failures write none'
);

select is(
  (select status::text from public.bookings where id = '12000000-0000-4000-8000-000000000102'),
  'pending',
  'DB-BKG-03 a refused approval leaves the stale request pending (expiry is the cron/cleanup path)'
);

select results_eq(
  $$ select status_changed_at = now() as changed_now, cancellation_reason from public.bookings
     where id = '12000000-0000-4000-8000-000000000101' $$,
  $$ values (true, null::text) $$,
  'DB-BKG-03 status_changed_at is set; approval stores no cancellation reason'
);

select set_eq(
  $$ select type::text, right(user_id::text, 2) as u, payload ->> 'audience' as audience from public.notifications
     where booking_id = '12000000-0000-4000-8000-000000000101' $$,
  $$ values ('booking_confirmed', '05', 'customer') $$,
  'DB-BKG-03 approval notifies the customer only, once (idempotent retry adds nothing)'
);

select set_eq(
  $$ select type::text, right(user_id::text, 2) as u, payload ->> 'audience' as audience, payload ->> 'reason' as reason from public.notifications
     where booking_id = '12000000-0000-4000-8000-000000000103' $$,
  $$ values ('booking_rejected', '05', 'customer', null::text) $$,
  'DB-BKG-03 rejection notifies the customer (reason key present)'
);

select set_eq(
  $$ select type::text, right(user_id::text, 2) as u, payload ->> 'audience' as audience from public.notifications
     where booking_id = '12000000-0000-4000-8000-000000000104' $$,
  $$ values ('booking_cancelled', '01', 'salon'), ('booking_cancelled', '02', 'salon'),
            ('booking_cancelled', '03', 'salon') $$,
  'DB-BKG-03 customer cancellation notifies the salon: owner, manager and the assigned staff member'
);

select set_eq(
  $$ select type::text, right(user_id::text, 2) as u, payload ->> 'audience' as audience, payload ->> 'reason' as reason from public.notifications
     where booking_id = '12000000-0000-4000-8000-000000000107' $$,
  $$ values ('booking_cancelled', '05', 'customer', 'Fermeture exceptionnelle') $$,
  'DB-BKG-03 salon cancellation notifies the customer with the reason'
);

select set_eq(
  $$ select right(user_id::text, 2) as u, payload ->> 'audience' as audience from public.notifications
     where booking_id = '12000000-0000-4000-8000-000000000113' $$,
  $$ values ('05', 'customer'), ('01', 'salon'), ('02', 'salon'), ('03', 'salon') $$,
  'DB-BKG-03 admin cancellation notifies both the customer and the salon'
);

select set_eq(
  $$ select type::text, right(user_id::text, 2) as u from public.notifications
     where booking_id in ('12000000-0000-4000-8000-000000000109', '12000000-0000-4000-8000-000000000111') $$,
  $$ values ('booking_completed', '05') $$,
  'DB-BKG-03 completion notifies the customer; a no-show notifies nobody'
);

select results_eq(
  $$ select actor_id::text, entity_type, entity_id::text, salon_id::text, metadata
     from public.audit_logs where action = 'booking.status_changed' $$,
  $$ values ('12000000-0000-4000-8000-000000000007'::text, 'booking'::text,
             '12000000-0000-4000-8000-000000000113'::text, '12000000-0000-4000-8000-0000000000a1'::text,
             '{"from": "confirmed", "to": "cancelled", "reason": "Signalement"}'::jsonb) $$,
  'DB-BKG-03 only the admin action writes an audit row (booking.status_changed)'
);

select results_eq(
  $$ select first_visit_at = b.start_at as first_ok, last_visit_at = b.start_at as last_ok
     from public.client_salon_profiles p, public.bookings b
     where p.id = '12000000-0000-4000-8000-0000000000d1' and b.id = '12000000-0000-4000-8000-000000000109' $$,
  $$ values (true, true) $$,
  'DB-BKG-03 completion sets the client''s first and last visit to the appointment start'
);

select is_empty(
  $$ select 1 from public.notification_deliveries d join public.notifications n on n.id = d.notification_id
     where n.type = 'booking_completed' and n.booking_id = '12000000-0000-4000-8000-000000000109' $$,
  'DB-BKG-03 completion notifications are in-app only (no e-mail outbox row)'
);

set local role anon;
select throws_ok(
  $$ select public.transition_booking('12000000-0000-4000-8000-000000000108', 'cancelled') $$,
  '42501', null, 'DB-BKG-03 anon cannot execute transition_booking'
);
reset role;

select * from finish();
rollback;
