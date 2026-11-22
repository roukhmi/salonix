-- DB-BKG-01: the exclusion constraint bookings_no_overlap rejects overlapping active (pending or
-- confirmed) bookings of the same staff member, buffer included, and allows back-to-back ones.
-- DB-BKG-02: rejected, cancelled, expired (and completed / no-show) bookings do not block.
-- docs/database/booking-engine.md §3 #2, docs/database/erd.md §3.5.
begin;
select plan(22);

insert into public.salons (id, slug, name, audience, city_id) values
  ('11000000-0000-4000-8000-0000000000a1', 'db-bkg-01', 'DB-BKG-01', 'unisex',
    (select id from public.cities where slug = 'rabat'));

insert into public.staff (id, salon_id, display_name) values
  ('11000000-0000-4000-8000-0000000000b1', '11000000-0000-4000-8000-0000000000a1', 'Staff A'),
  ('11000000-0000-4000-8000-0000000000b2', '11000000-0000-4000-8000-0000000000a1', 'Staff B');

insert into public.client_salon_profiles (id, salon_id, display_name) values
  ('11000000-0000-4000-8000-0000000000d1', '11000000-0000-4000-8000-0000000000a1', 'Client');

-- Direct insert as the table owner (the RPCs are tested elsewhere): staff, local times on
-- 2027-01-18 (UTC+0), buffer minutes, status.
create function pg_temp.book(
  p_staff uuid, p_start time, p_end time, p_buffer integer, p_status public.booking_status
)
returns uuid
language sql
as $$
  insert into public.bookings (
    salon_id, staff_id, client_profile_id, start_at, end_at, blocked_until, status, booking_mode,
    source, total_duration_minutes, expires_at
  )
  values (
    '11000000-0000-4000-8000-0000000000a1', p_staff, '11000000-0000-4000-8000-0000000000d1',
    ('2027-01-18'::date + p_start) at time zone 'UTC',
    ('2027-01-18'::date + p_end) at time zone 'UTC',
    ('2027-01-18'::date + p_end) at time zone 'UTC' + make_interval(mins => p_buffer),
    p_status, 'manual', 'salon_dashboard',
    (extract(epoch from p_end - p_start) / 60)::integer,
    case when p_status = 'pending' then now() + interval '1 hour' end
  )
  returning id;
$$;

-- ---------------------------------------------------------------------------------------------
-- DB-BKG-01
-- ---------------------------------------------------------------------------------------------
select matches(
  (select pg_get_constraintdef(c.oid) from pg_constraint c
   where c.conrelid = 'public.bookings'::regclass and c.conname = 'bookings_no_overlap'
     and c.contype = 'x'),
  '^EXCLUDE USING gist \(staff_id WITH =, tstzrange\(start_at, blocked_until, ''\[\)''::text\) WITH &&\) WHERE \(\(status = ANY \(ARRAY\[''pending''::(public\.)?booking_status, ''confirmed''::(public\.)?booking_status\]\)\)\)$',
  'DB-BKG-01 bookings_no_overlap is the documented exclusion constraint'
);

select lives_ok(
  $$ select pg_temp.book('11000000-0000-4000-8000-0000000000b1', '10:00', '10:30', 0, 'confirmed') $$,
  'DB-BKG-01 a confirmed booking 10:00–10:30 is accepted'
);

select throws_ok(
  $$ select pg_temp.book('11000000-0000-4000-8000-0000000000b1', '10:15', '10:45', 0, 'confirmed') $$,
  '23P01', null, 'DB-BKG-01 a partially overlapping confirmed booking is rejected (23P01)'
);

select throws_ok(
  $$ select pg_temp.book('11000000-0000-4000-8000-0000000000b1', '10:00', '10:30', 0, 'pending') $$,
  '23P01', null, 'DB-BKG-01 a pending booking on the same slot is rejected'
);

select throws_ok(
  $$ select pg_temp.book('11000000-0000-4000-8000-0000000000b1', '09:00', '12:00', 0, 'pending') $$,
  '23P01', null, 'DB-BKG-01 an enclosing booking is rejected'
);

select lives_ok(
  $$ select pg_temp.book('11000000-0000-4000-8000-0000000000b1', '10:30', '11:00', 0, 'confirmed') $$,
  'DB-BKG-01 back-to-back after (10:30–11:00) is accepted (half-open ranges)'
);

select lives_ok(
  $$ select pg_temp.book('11000000-0000-4000-8000-0000000000b1', '09:30', '10:00', 0, 'pending') $$,
  'DB-BKG-01 back-to-back before (09:30–10:00, pending) is accepted'
);

select lives_ok(
  $$ select pg_temp.book('11000000-0000-4000-8000-0000000000b1', '12:00', '12:30', 15, 'confirmed') $$,
  'DB-BKG-01 a booking with a 15-minute buffer (blocked until 12:45) is accepted'
);

select throws_ok(
  $$ select pg_temp.book('11000000-0000-4000-8000-0000000000b1', '12:30', '13:00', 0, 'pending') $$,
  '23P01', null, 'DB-BKG-01 a booking starting inside the buffer is rejected'
);

select lives_ok(
  $$ select pg_temp.book('11000000-0000-4000-8000-0000000000b1', '12:45', '13:15', 0, 'pending') $$,
  'DB-BKG-01 a booking starting when the buffer ends is accepted'
);

select lives_ok(
  $$ select pg_temp.book('11000000-0000-4000-8000-0000000000b2', '10:00', '10:30', 0, 'confirmed') $$,
  'DB-BKG-01 another staff member can take the same time'
);

select throws_ok(
  $$ select pg_temp.book('11000000-0000-4000-8000-0000000000b2', '10:10', '10:20', 0, 'pending') $$,
  '23P01', null, 'DB-BKG-01 pending versus confirmed conflicts too'
);

-- ---------------------------------------------------------------------------------------------
-- DB-BKG-02
-- ---------------------------------------------------------------------------------------------
select lives_ok(
  $$ select pg_temp.book('11000000-0000-4000-8000-0000000000b1', '10:00', '10:30', 0, 'cancelled') $$,
  'DB-BKG-02 a cancelled booking may overlap an active one'
);

select lives_ok(
  $$ select pg_temp.book('11000000-0000-4000-8000-0000000000b1', '10:00', '10:30', 0, 'rejected') $$,
  'DB-BKG-02 a rejected booking may overlap an active one'
);

select lives_ok(
  $$ select pg_temp.book('11000000-0000-4000-8000-0000000000b1', '10:00', '10:30', 0, 'expired') $$,
  'DB-BKG-02 an expired booking may overlap an active one'
);

select lives_ok(
  $$ select pg_temp.book('11000000-0000-4000-8000-0000000000b1', '10:00', '10:30', 0, 'completed'),
            pg_temp.book('11000000-0000-4000-8000-0000000000b1', '10:00', '10:30', 0, 'no_show') $$,
  'DB-BKG-02 completed and no-show bookings may overlap an active one'
);

-- Freeing a slot: once the confirmed 10:00 booking is cancelled, the slot can be booked again.
update public.bookings
set status = 'cancelled'
where staff_id = '11000000-0000-4000-8000-0000000000b1'
  and status = 'confirmed'
  and start_at = '2027-01-18 10:00+00';

select lives_ok(
  $$ select pg_temp.book('11000000-0000-4000-8000-0000000000b1', '10:00', '10:30', 0, 'pending') $$,
  'DB-BKG-02 a cancelled booking releases its slot'
);

-- The rejected/expired rows of that slot do not block a new confirmed booking on staff B either.
select lives_ok(
  $$ select pg_temp.book('11000000-0000-4000-8000-0000000000b2', '11:00', '11:30', 0, 'expired'),
            pg_temp.book('11000000-0000-4000-8000-0000000000b2', '11:00', '11:30', 0, 'confirmed') $$,
  'DB-BKG-02 an expired booking does not block a new confirmed one'
);

-- The constraint also applies to updates: reviving a terminal booking into a taken slot fails.
select throws_ok(
  $$ update public.bookings set status = 'confirmed', expires_at = null
     where staff_id = '11000000-0000-4000-8000-0000000000b1' and status = 'rejected'
       and start_at = '2027-01-18 10:00+00' $$,
  '23P01', null, 'DB-BKG-02 a terminal booking cannot be revived into a taken slot (update checked)'
);

select throws_ok(
  $$ update public.bookings set start_at = '2027-01-18 10:15+00'
     where staff_id = '11000000-0000-4000-8000-0000000000b1' and status = 'confirmed'
       and start_at = '2027-01-18 10:30+00' $$,
  '23P01', null, 'DB-BKG-01 moving an active booking onto another active one fails (update checked)'
);

select is(
  (
    select count(*)::integer
    from public.bookings a
    join public.bookings b on a.staff_id = b.staff_id and a.id < b.id
    where a.status in ('pending', 'confirmed')
      and b.status in ('pending', 'confirmed')
      and tstzrange(a.start_at, a.blocked_until, '[)') && tstzrange(b.start_at, b.blocked_until, '[)')
  ),
  0,
  'DB-BKG-01 no two active bookings of a staff member overlap'
);

select is(
  (select count(*)::integer from public.bookings where salon_id = '11000000-0000-4000-8000-0000000000a1'
     and status in ('pending', 'confirmed')),
  7,
  'DB-BKG-02 exactly the expected active bookings exist'
);

select * from finish();
rollback;
