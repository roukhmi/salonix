-- DB-REV-01: reviews — submit_review errors in the documented order (NOT_FOUND → INVALID_RATING →
-- INVALID_COMMENT → REVIEW_NOT_ALLOWED → ALREADY_REVIEWED), the 90-day window, reviewer_name and
-- comment normalisation, the salon rating aggregate (published reviews only, maintained by
-- trigger, not writable by owners), reviews RLS per role, and reply_to_review (NOT_FOUND →
-- NOT_AUTHORIZED → INVALID_COMMENT, replacement). docs/database/phase-3-contracts.md §2.
begin;
select plan(56);

-- O owner of A · M manager of A · S staff of A · C, D, E, F customers · OB owner of B ·
-- N anonymous sign-in.
insert into auth.users (id, email, raw_user_meta_data, is_anonymous) values
  ('24000000-0000-4000-8000-000000000001', 'db-rev-01-o@salonix.test', '{"full_name": "Owner A"}', false),
  ('24000000-0000-4000-8000-000000000002', 'db-rev-01-m@salonix.test', '{"full_name": "Manager A"}', false),
  ('24000000-0000-4000-8000-000000000003', 'db-rev-01-s@salonix.test', '{"full_name": "Staff A"}', false),
  ('24000000-0000-4000-8000-000000000004', 'db-rev-01-c@salonix.test', '{"full_name": "  Salma   Ben  Ali "}', false),
  ('24000000-0000-4000-8000-000000000005', 'db-rev-01-d@salonix.test', '{"full_name": "yasmine"}', false),
  ('24000000-0000-4000-8000-000000000006', 'db-rev-01-e@salonix.test', '{}', false),
  ('24000000-0000-4000-8000-000000000007', 'db-rev-01-ob@salonix.test', '{"full_name": "Owner B"}', false),
  ('24000000-0000-4000-8000-000000000008', null, '{}', true),
  ('24000000-0000-4000-8000-000000000009', 'db-rev-01-f@salonix.test', '{"full_name": "karim el idrissi"}', false);

insert into public.salons (id, slug, name, audience, city_id, status, published_at) values
  ('24000000-0000-4000-8000-0000000000a1', 'db-rev-01-a', 'DB-REV-01 A', 'unisex',
    (select id from public.cities where slug = 'rabat'), 'published', now()),
  ('24000000-0000-4000-8000-0000000000a2', 'db-rev-01-b', 'DB-REV-01 B', 'unisex',
    (select id from public.cities where slug = 'rabat'), 'published', now());

insert into public.salon_members (salon_id, user_id, role) values
  ('24000000-0000-4000-8000-0000000000a1', '24000000-0000-4000-8000-000000000001', 'owner'),
  ('24000000-0000-4000-8000-0000000000a1', '24000000-0000-4000-8000-000000000002', 'manager'),
  ('24000000-0000-4000-8000-0000000000a1', '24000000-0000-4000-8000-000000000003', 'staff'),
  ('24000000-0000-4000-8000-0000000000a2', '24000000-0000-4000-8000-000000000007', 'owner');

insert into public.staff (id, salon_id, user_id, display_name) values
  ('24000000-0000-4000-8000-0000000000b1', '24000000-0000-4000-8000-0000000000a1', '24000000-0000-4000-8000-000000000003', 'S'),
  ('24000000-0000-4000-8000-0000000000b2', '24000000-0000-4000-8000-0000000000a2', null, 'B1');

insert into public.client_salon_profiles (id, salon_id, customer_id, display_name) values
  ('24000000-0000-4000-8000-0000000000d1', '24000000-0000-4000-8000-0000000000a1', '24000000-0000-4000-8000-000000000004', 'C'),
  ('24000000-0000-4000-8000-0000000000d2', '24000000-0000-4000-8000-0000000000a1', '24000000-0000-4000-8000-000000000005', 'D'),
  ('24000000-0000-4000-8000-0000000000d3', '24000000-0000-4000-8000-0000000000a1', '24000000-0000-4000-8000-000000000006', 'E'),
  ('24000000-0000-4000-8000-0000000000d4', '24000000-0000-4000-8000-0000000000a1', '24000000-0000-4000-8000-000000000009', 'F'),
  ('24000000-0000-4000-8000-0000000000d5', '24000000-0000-4000-8000-0000000000a2', '24000000-0000-4000-8000-000000000004', 'C');

-- c1 C completed yesterday · c2 C completed 91 days ago · c3 C confirmed (future) · c4 C cancelled ·
-- c5 D completed · c6 E completed · c7 F completed 89 days ago · c8 C completed at salon B.
insert into public.bookings (id, salon_id, staff_id, client_profile_id, customer_id, start_at, end_at,
  blocked_until, status, booking_mode, source, total_duration_minutes, status_changed_at)
select v.id::uuid, v.salon::uuid, v.staff::uuid, v.profile::uuid, v.customer::uuid, v.start_at,
  v.start_at + interval '30 minutes', v.start_at + interval '30 minutes', v.status::public.booking_status,
  'automatic', 'marketplace_web', 30, v.changed
from (values
  ('24000000-0000-4000-8000-0000000000c1', '24000000-0000-4000-8000-0000000000a1', '24000000-0000-4000-8000-0000000000b1',
    '24000000-0000-4000-8000-0000000000d1', '24000000-0000-4000-8000-000000000004', now() - interval '2 days', 'completed', now() - interval '1 day'),
  ('24000000-0000-4000-8000-0000000000c2', '24000000-0000-4000-8000-0000000000a1', '24000000-0000-4000-8000-0000000000b1',
    '24000000-0000-4000-8000-0000000000d1', '24000000-0000-4000-8000-000000000004', now() - interval '92 days', 'completed', now() - interval '91 days'),
  ('24000000-0000-4000-8000-0000000000c3', '24000000-0000-4000-8000-0000000000a1', '24000000-0000-4000-8000-0000000000b1',
    '24000000-0000-4000-8000-0000000000d1', '24000000-0000-4000-8000-000000000004', now() + interval '2 days', 'confirmed', now()),
  ('24000000-0000-4000-8000-0000000000c4', '24000000-0000-4000-8000-0000000000a1', '24000000-0000-4000-8000-0000000000b1',
    '24000000-0000-4000-8000-0000000000d1', '24000000-0000-4000-8000-000000000004', now() - interval '3 days', 'cancelled', now() - interval '4 days'),
  ('24000000-0000-4000-8000-0000000000c5', '24000000-0000-4000-8000-0000000000a1', '24000000-0000-4000-8000-0000000000b1',
    '24000000-0000-4000-8000-0000000000d2', '24000000-0000-4000-8000-000000000005', now() - interval '5 days', 'completed', now() - interval '5 days'),
  ('24000000-0000-4000-8000-0000000000c6', '24000000-0000-4000-8000-0000000000a1', '24000000-0000-4000-8000-0000000000b1',
    '24000000-0000-4000-8000-0000000000d3', '24000000-0000-4000-8000-000000000006', now() - interval '6 days', 'completed', now() - interval '6 days'),
  ('24000000-0000-4000-8000-0000000000c7', '24000000-0000-4000-8000-0000000000a1', '24000000-0000-4000-8000-0000000000b1',
    '24000000-0000-4000-8000-0000000000d4', '24000000-0000-4000-8000-000000000009', now() - interval '90 days', 'completed', now() - interval '89 days'),
  ('24000000-0000-4000-8000-0000000000c8', '24000000-0000-4000-8000-0000000000a2', '24000000-0000-4000-8000-0000000000b2',
    '24000000-0000-4000-8000-0000000000d5', '24000000-0000-4000-8000-000000000004', now() - interval '2 days', 'completed', now() - interval '2 days')
) as v (id, salon, staff, profile, customer, start_at, status, changed);

create function pg_temp.as_user(p_user text, p_anonymous boolean default false)
returns void
language sql
as $$
  select set_config('request.jwt.claims',
    pg_catalog.json_build_object('sub', '24000000-0000-4000-8000-0000000000' || p_user, 'role', 'authenticated',
      'is_anonymous', p_anonymous)::text, true);
$$;

create function pg_temp.rating(p_salon text)
returns text
language sql
as $$
  select coalesce(s.rating_avg::text, 'null') || '/' || s.rating_count
  from public.salons s
  where s.id = ('24000000-0000-4000-8000-0000000000' || p_salon)::uuid
$$;

create temp table out_reviews as select * from public.reviews limit 0;
grant all on table out_reviews to public;

-- ---------------------------------------------------------------------------------------------
-- reviewer_name
-- ---------------------------------------------------------------------------------------------
select is(private.reviewer_name('  Salma   Ben  Ali '), 'Salma A.',
  'DB-REV-01 reviewer_name: first word + initial of the last word');
select is(private.reviewer_name('سلمى بناني'), 'سلمى ب.',
  'DB-REV-01 reviewer_name works for Arabic names');
select is(private.reviewer_name('   '), null, 'DB-REV-01 reviewer_name of an empty name is null');

-- ---------------------------------------------------------------------------------------------
-- submit_review errors, in the documented order
-- ---------------------------------------------------------------------------------------------
set local role authenticated;

select set_config('request.jwt.claims', '', true);
select throws_ok(
  $$ select public.submit_review('24000000-0000-4000-8000-0000000000c1', 5::smallint) $$,
  'PT403', 'NOT_AUTHORIZED', 'DB-REV-01 no session → NOT_AUTHORIZED');

select pg_temp.as_user('08', true);
select throws_ok(
  $$ select public.submit_review('24000000-0000-4000-8000-0000000000c1', 5::smallint) $$,
  'PT403', 'NOT_AUTHORIZED', 'DB-REV-01 anonymous sign-in token → NOT_AUTHORIZED');

select pg_temp.as_user('04');
select throws_ok(
  $$ select public.submit_review('24000000-0000-4000-8000-0000000000c5', 5::smallint) $$,
  'PT404', 'NOT_FOUND', 'DB-REV-01 another customer''s booking → NOT_FOUND');
select throws_ok(
  $$ select public.submit_review(gen_random_uuid(), 5::smallint) $$,
  'PT404', 'NOT_FOUND', 'DB-REV-01 unknown booking → NOT_FOUND');
select throws_ok(
  $$ select public.submit_review('24000000-0000-4000-8000-0000000000c5', 9::smallint) $$,
  'PT404', 'NOT_FOUND', 'DB-REV-01 NOT_FOUND comes before INVALID_RATING');
select throws_ok(
  $$ select public.submit_review('24000000-0000-4000-8000-0000000000c1', 0::smallint) $$,
  'PT422', 'INVALID_RATING', 'DB-REV-01 rating 0 → INVALID_RATING');
select throws_ok(
  $$ select public.submit_review('24000000-0000-4000-8000-0000000000c1', 6::smallint) $$,
  'PT422', 'INVALID_RATING', 'DB-REV-01 rating 6 → INVALID_RATING');
select throws_ok(
  $$ select public.submit_review('24000000-0000-4000-8000-0000000000c1', null) $$,
  'PT422', 'INVALID_RATING', 'DB-REV-01 null rating → INVALID_RATING');
select throws_ok(
  format($$ select public.submit_review('24000000-0000-4000-8000-0000000000c3', 7::smallint, %L) $$, repeat('x', 1001)),
  'PT422', 'INVALID_RATING', 'DB-REV-01 INVALID_RATING comes before INVALID_COMMENT and REVIEW_NOT_ALLOWED');
select throws_ok(
  format($$ select public.submit_review('24000000-0000-4000-8000-0000000000c3', 5::smallint, %L) $$, '  ' || repeat('x', 1001) || '  '),
  'PT422', 'INVALID_COMMENT', 'DB-REV-01 comment over 1000 characters (after trim) → INVALID_COMMENT, before REVIEW_NOT_ALLOWED');
select throws_ok(
  $$ select public.submit_review('24000000-0000-4000-8000-0000000000c3', 5::smallint) $$,
  'PT409', 'REVIEW_NOT_ALLOWED', 'DB-REV-01 confirmed (not completed) booking → REVIEW_NOT_ALLOWED');
select throws_ok(
  $$ select public.submit_review('24000000-0000-4000-8000-0000000000c4', 5::smallint) $$,
  'PT409', 'REVIEW_NOT_ALLOWED', 'DB-REV-01 cancelled booking → REVIEW_NOT_ALLOWED');
select throws_ok(
  $$ select public.submit_review('24000000-0000-4000-8000-0000000000c2', 5::smallint) $$,
  'PT409', 'REVIEW_NOT_ALLOWED', 'DB-REV-01 completed more than 90 days ago → REVIEW_NOT_ALLOWED');

-- ---------------------------------------------------------------------------------------------
-- Successful reviews and the aggregate
-- ---------------------------------------------------------------------------------------------
select is(pg_temp.rating('a1'), 'null/0', 'DB-REV-01 a salon without reviews has rating_avg null, rating_count 0');

insert into out_reviews
select * from public.submit_review('24000000-0000-4000-8000-0000000000c1', 4::smallint, '  Très bon accueil  ');

select is(
  (select row(r.booking_id, r.salon_id, r.customer_id, r.rating, r.comment, r.reviewer_name, r.status,
      r.salon_reply, r.salon_replied_at)::text
   from out_reviews r where r.booking_id = '24000000-0000-4000-8000-0000000000c1'),
  row('24000000-0000-4000-8000-0000000000c1'::uuid, '24000000-0000-4000-8000-0000000000a1'::uuid,
    '24000000-0000-4000-8000-000000000004'::uuid, 4::smallint, 'Très bon accueil', 'Salma A.',
    'published'::public.review_status, null::text, null::timestamptz)::text,
  'DB-REV-01 submit_review stores a published review: trimmed comment, reviewer_name snapshot, caller and salon from the booking');

select is(pg_temp.rating('a1'), '4.00/1', 'DB-REV-01 the first review sets the aggregate (4.00, 1)');

select throws_ok(
  $$ select public.submit_review('24000000-0000-4000-8000-0000000000c1', 5::smallint) $$,
  'PT409', 'ALREADY_REVIEWED', 'DB-REV-01 a second review of the same booking → ALREADY_REVIEWED');
select throws_ok(
  $$ select public.submit_review('24000000-0000-4000-8000-0000000000c1', 0::smallint) $$,
  'PT422', 'INVALID_RATING', 'DB-REV-01 INVALID_RATING comes before ALREADY_REVIEWED');
select throws_ok(
  format($$ select public.submit_review('24000000-0000-4000-8000-0000000000c1', 5::smallint, %L) $$, repeat('x', 1001)),
  'PT422', 'INVALID_COMMENT', 'DB-REV-01 INVALID_COMMENT comes before ALREADY_REVIEWED');

select pg_temp.as_user('05');
insert into out_reviews
select * from public.submit_review('24000000-0000-4000-8000-0000000000c5', 5::smallint, '   ');
select is(
  (select r.comment is null and r.reviewer_name = 'yasmine' from out_reviews r
   where r.booking_id = '24000000-0000-4000-8000-0000000000c5'),
  true,
  'DB-REV-01 a blank comment is stored as null; a one-word name is used as is');

select pg_temp.as_user('06');
insert into out_reviews
select * from public.submit_review('24000000-0000-4000-8000-0000000000c6', 3::smallint, repeat('é', 1000));
select is(
  (select r.reviewer_name is null and char_length(r.comment) = 1000 from out_reviews r
   where r.booking_id = '24000000-0000-4000-8000-0000000000c6'),
  true,
  'DB-REV-01 a 1000-character comment is accepted; no profile name → reviewer_name null');

select pg_temp.as_user('09');
insert into out_reviews
select * from public.submit_review('24000000-0000-4000-8000-0000000000c7', 2::smallint);
select is(
  (select r.reviewer_name from out_reviews r where r.booking_id = '24000000-0000-4000-8000-0000000000c7'),
  'karim I.',
  'DB-REV-01 a booking completed 89 days ago can still be reviewed (initial upper-cased)');

select is(pg_temp.rating('a1'), '3.50/4', 'DB-REV-01 aggregate over 4 published reviews (4, 5, 3, 2) = 3.50');

select pg_temp.as_user('04');
insert into out_reviews
select * from public.submit_review('24000000-0000-4000-8000-0000000000c8', 1::smallint);
select is(pg_temp.rating('a2') || ' ' || pg_temp.rating('a1'), '1.00/1 3.50/4',
  'DB-REV-01 each salon has its own aggregate');

-- ---------------------------------------------------------------------------------------------
-- No direct writes; protected aggregate columns
-- ---------------------------------------------------------------------------------------------
select throws_ok(
  $$ update public.reviews set rating = 5 where booking_id = '24000000-0000-4000-8000-0000000000c1' $$,
  '42501', null, 'DB-REV-01 a customer cannot update a review directly');
select throws_ok(
  $$ delete from public.reviews where booking_id = '24000000-0000-4000-8000-0000000000c1' $$,
  '42501', null, 'DB-REV-01 a customer cannot delete a review directly');

select pg_temp.as_user('01');
select throws_ok(
  $$ update public.salons set rating_avg = 5 where id = '24000000-0000-4000-8000-0000000000a1' $$,
  '42501', null, 'DB-REV-01 the owner cannot set rating_avg');
select throws_ok(
  $$ update public.salons set rating_count = 100 where id = '24000000-0000-4000-8000-0000000000a1' $$,
  '42501', null, 'DB-REV-01 the owner cannot set rating_count');
select throws_ok(
  $$ update public.reviews set salon_reply = 'x', salon_replied_at = now()
     where booking_id = '24000000-0000-4000-8000-0000000000c1' $$,
  '42501', null, 'DB-REV-01 the owner cannot write a reply directly (reply_to_review only)');

-- ---------------------------------------------------------------------------------------------
-- Moderation (Phase 6 writes status; simulated here as the table owner): only published reviews
-- count, deletes refresh the aggregate.
-- ---------------------------------------------------------------------------------------------
reset role;
update public.reviews set status = 'hidden' where booking_id = '24000000-0000-4000-8000-0000000000c5';
select is(pg_temp.rating('a1'), '3.00/3', 'DB-REV-01 a hidden review leaves the aggregate (4, 3, 2 → 3.00)');

update public.reviews set status = 'flagged' where booking_id = '24000000-0000-4000-8000-0000000000c7';
select is(pg_temp.rating('a1'), '3.50/2', 'DB-REV-01 a flagged review leaves the aggregate (4, 3 → 3.50)');

update public.reviews set status = 'published' where booking_id = '24000000-0000-4000-8000-0000000000c7';
delete from public.reviews where booking_id = '24000000-0000-4000-8000-0000000000c7';
select is(pg_temp.rating('a1'), '3.50/2', 'DB-REV-01 republishing then deleting a review refreshes the aggregate');

delete from public.reviews where booking_id = '24000000-0000-4000-8000-0000000000c8';
select is(pg_temp.rating('a2'), 'null/0', 'DB-REV-01 no published review left → rating_avg null, rating_count 0');

update public.reviews set rating = 1 where booking_id = '24000000-0000-4000-8000-0000000000c6';
select is(pg_temp.rating('a1'), '2.50/2', 'DB-REV-01 a rating change refreshes the aggregate (4, 1 → 2.50)');
update public.reviews set rating = 3 where booking_id = '24000000-0000-4000-8000-0000000000c6';

-- ---------------------------------------------------------------------------------------------
-- RLS: anon published; customers published + own; members their salon's; others not hidden ones
-- ---------------------------------------------------------------------------------------------
set local role anon;
select set_eq(
  $$ select rating::integer from public.reviews where salon_id = '24000000-0000-4000-8000-0000000000a1' $$,
  array[4, 3],
  'DB-REV-01 anon reads the published reviews only (not the hidden one)');

set local role authenticated;
select pg_temp.as_user('05');
select is(
  (select count(*)::integer from public.reviews r
   join out_reviews o on o.id = r.id
   where o.booking_id = '24000000-0000-4000-8000-0000000000c5'),
  1,
  'DB-REV-01 the reviewer still reads their own hidden review');

select pg_temp.as_user('04');
select is(
  (select count(*)::integer from public.reviews r
   join out_reviews o on o.id = r.id
   where o.booking_id = '24000000-0000-4000-8000-0000000000c5'),
  0,
  'DB-REV-01 another customer does not read a hidden review');

select pg_temp.as_user('03');
select is(
  (select count(*)::integer from public.reviews r where r.salon_id = '24000000-0000-4000-8000-0000000000a1'),
  3,
  'DB-REV-01 a staff member of the salon reads all its reviews, hidden ones included');

select pg_temp.as_user('07');
select is(
  (select count(*)::integer from public.reviews r where r.salon_id = '24000000-0000-4000-8000-0000000000a1'),
  2,
  'DB-REV-01 the owner of another salon reads only the published reviews of salon A');

-- ---------------------------------------------------------------------------------------------
-- reply_to_review
-- ---------------------------------------------------------------------------------------------
select set_config('request.jwt.claims', '', true);
select throws_ok(
  format($$ select public.reply_to_review(%L, 'Merci') $$,
    (select id from out_reviews where booking_id = '24000000-0000-4000-8000-0000000000c1')),
  'PT403', 'NOT_AUTHORIZED', 'DB-REV-01 reply without a session → NOT_AUTHORIZED');

select pg_temp.as_user('01');
select throws_ok(
  $$ select public.reply_to_review(gen_random_uuid(), 'Merci') $$,
  'PT404', 'NOT_FOUND', 'DB-REV-01 reply to an unknown review → NOT_FOUND');

select pg_temp.as_user('07');
select throws_ok(
  format($$ select public.reply_to_review(%L, 'Merci') $$,
    (select id from out_reviews where booking_id = '24000000-0000-4000-8000-0000000000c5')),
  'PT404', 'NOT_FOUND', 'DB-REV-01 reply to a hidden review the caller cannot see → NOT_FOUND');
select throws_ok(
  format($$ select public.reply_to_review(%L, 'Merci') $$,
    (select id from out_reviews where booking_id = '24000000-0000-4000-8000-0000000000c1')),
  'PT403', 'NOT_AUTHORIZED', 'DB-REV-01 the owner of another salon → NOT_AUTHORIZED');

select pg_temp.as_user('04');
select throws_ok(
  format($$ select public.reply_to_review(%L, 'Merci') $$,
    (select id from out_reviews where booking_id = '24000000-0000-4000-8000-0000000000c1')),
  'PT403', 'NOT_AUTHORIZED', 'DB-REV-01 the reviewer cannot reply → NOT_AUTHORIZED');

select pg_temp.as_user('03');
select throws_ok(
  format($$ select public.reply_to_review(%L, 'Merci') $$,
    (select id from out_reviews where booking_id = '24000000-0000-4000-8000-0000000000c1')),
  'PT403', 'NOT_AUTHORIZED', 'DB-REV-01 a staff member cannot reply → NOT_AUTHORIZED');

select pg_temp.as_user('01');
select throws_ok(
  format($$ select public.reply_to_review(%L, '   ') $$,
    (select id from out_reviews where booking_id = '24000000-0000-4000-8000-0000000000c1')),
  'PT422', 'INVALID_COMMENT', 'DB-REV-01 a blank reply → INVALID_COMMENT');
select throws_ok(
  format($$ select public.reply_to_review(%L, %L) $$,
    (select id from out_reviews where booking_id = '24000000-0000-4000-8000-0000000000c1'), repeat('x', 1001)),
  'PT422', 'INVALID_COMMENT', 'DB-REV-01 a reply over 1000 characters → INVALID_COMMENT');

select is(
  (select r.salon_reply || ' @ ' || (r.salon_replied_at = now())::text
   from public.reply_to_review(
     (select id from out_reviews where booking_id = '24000000-0000-4000-8000-0000000000c1'),
     '  Merci Salma !  ') r),
  'Merci Salma ! @ true',
  'DB-REV-01 the owner replies: trimmed text, salon_replied_at = now()');

select is(
  (select r.salon_reply from public.reply_to_review(
     (select id from out_reviews where booking_id = '24000000-0000-4000-8000-0000000000c5'), 'Désolé') r),
  'Désolé',
  'DB-REV-01 the owner can reply to a hidden review of their salon');

reset role;
update public.reviews set salon_replied_at = now() - interval '1 day'
where booking_id = '24000000-0000-4000-8000-0000000000c1';
set local role authenticated;

select pg_temp.as_user('02');
select is(
  (select r.salon_reply || ' @ ' || (r.salon_replied_at = now())::text
   from public.reply_to_review(
     (select id from out_reviews where booking_id = '24000000-0000-4000-8000-0000000000c1'),
     'Au plaisir') r),
  'Au plaisir @ true',
  'DB-REV-01 a manager''s reply replaces the previous reply and salon_replied_at');

select is(
  (select char_length(r.salon_reply) from public.reply_to_review(
     (select id from out_reviews where booking_id = '24000000-0000-4000-8000-0000000000c6'), repeat('م', 1000)) r),
  1000,
  'DB-REV-01 a 1000-character reply is accepted');

select is(pg_temp.rating('a1'), '3.50/2', 'DB-REV-01 replies do not change the aggregate');

select is(
  (select count(*)::integer from public.reviews r where r.salon_id = '24000000-0000-4000-8000-0000000000a1'
     and r.salon_reply is not null),
  3,
  'DB-REV-01 replies are visible through the table to salon members');

select * from finish();
rollback;
