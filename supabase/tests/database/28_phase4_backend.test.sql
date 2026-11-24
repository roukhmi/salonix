-- DB-SCH-11 / DB-MEDIA-01: membership invitations, consent controls and bounded salon calendar.
begin;
select plan(12);

insert into auth.users (id, email, email_confirmed_at) values
  ('28000000-0000-4000-8000-000000000001', 'db-phase4-owner@salonix.test', now()),
  ('28000000-0000-4000-8000-000000000002', 'db-phase4-invitee@salonix.test', now()),
  ('28000000-0000-4000-8000-000000000003', 'db-phase4-outsider@salonix.test', now());

insert into public.salons (id, slug, name, audience, city_id)
values (
  '28000000-0000-4000-8000-0000000000a1',
  'db-phase4-backend',
  'DB Phase 4 Backend',
  'unisex',
  (select id from public.cities where slug = 'rabat')
);
insert into public.salon_members (salon_id, user_id, role)
values ('28000000-0000-4000-8000-0000000000a1', '28000000-0000-4000-8000-000000000001', 'owner');

create function pg_temp.as_user(p_id text)
returns void
language sql
as $$
  select set_config('request.jwt.claims',
    pg_catalog.json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
$$;

create temporary table phase4_invite (id uuid);
create temporary table phase4_revoked (id uuid);
grant all on table phase4_invite, phase4_revoked to public;

set local role authenticated;
select pg_temp.as_user('28000000-0000-4000-8000-000000000001');
select throws_ok(
  $$ insert into public.salon_members (salon_id, user_id, role)
     values ('28000000-0000-4000-8000-0000000000a1', '28000000-0000-4000-8000-000000000002', 'manager') $$,
  '42501', null, 'DB-SCH-11 direct member insertion is no longer granted'
);

insert into phase4_invite
select invitation_id
from public.invite_salon_member(
  '28000000-0000-4000-8000-0000000000a1',
  ' DB-PHASE4-INVITEE@SALONIX.TEST ',
  'manager'
);
select is((select count(*)::integer from phase4_invite), 1,
  'DB-SCH-11 owner creates one normalized-email invitation');

select pg_temp.as_user('28000000-0000-4000-8000-000000000003');
select throws_ok(
  $$ select public.accept_salon_invitation((select id from phase4_invite)) $$,
  'PT404', 'INVITATION_UNAVAILABLE', 'DB-SCH-11 a different verified email cannot accept'
);

select pg_temp.as_user('28000000-0000-4000-8000-000000000002');
select is(
  (select (public.accept_salon_invitation((select id from phase4_invite))).role::text),
  'manager',
  'DB-SCH-11 the verified invitee explicitly accepts with the invited role'
);
select is(
  (select count(*)::integer from public.salon_members
   where salon_id = '28000000-0000-4000-8000-0000000000a1'
     and user_id = '28000000-0000-4000-8000-000000000002'),
  1,
  'DB-SCH-11 acceptance creates exactly one membership'
);
select throws_ok(
  $$ select public.accept_salon_invitation((select id from phase4_invite)) $$,
  'PT404', 'INVITATION_UNAVAILABLE', 'DB-SCH-11 an accepted invitation cannot be replayed'
);
select throws_ok(
  $$ select * from public.invite_salon_member(
    '28000000-0000-4000-8000-0000000000a1', 'another@salonix.test', 'staff'
  ) $$,
  'PT403', 'NOT_AUTHORIZED', 'DB-SCH-11 a manager cannot issue invitations'
);

select pg_temp.as_user('28000000-0000-4000-8000-000000000001');
insert into phase4_revoked
select invitation_id
from public.invite_salon_member(
  '28000000-0000-4000-8000-0000000000a1',
  'db-phase4-outsider@salonix.test',
  'staff'
);
select is(
  public.revoke_salon_invitation((select id from phase4_revoked)),
  true,
  'DB-SCH-11 owner revokes a pending invitation'
);

select pg_temp.as_user('28000000-0000-4000-8000-000000000003');
select throws_ok(
  $$ select public.accept_salon_invitation((select id from phase4_revoked)) $$,
  'PT404', 'INVITATION_UNAVAILABLE', 'DB-SCH-11 a revoked invitation cannot be accepted'
);
select throws_ok(
  $$ select * from public.get_salon_calendar(
    '28000000-0000-4000-8000-0000000000a1', now(), now() + interval '1 day', 10, 0
  ) $$,
  'PT403', 'NOT_AUTHORIZED', 'DB-SCH-11 calendar is restricted to salon members'
);

select pg_temp.as_user('28000000-0000-4000-8000-000000000001');
select throws_ok(
  $$ select * from public.get_salon_calendar(
    '28000000-0000-4000-8000-0000000000a1', now(), now() + interval '32 days', 10, 0
  ) $$,
  'PT422', 'INVALID_CALENDAR_RANGE', 'DB-SCH-11 calendar range is capped at 31 days'
);
select is(
  (select count(*)::integer from public.get_salon_calendar(
    '28000000-0000-4000-8000-0000000000a1', now(), now() + interval '1 day', 10, 0
  )),
  0,
  'DB-SCH-11 a salon member receives a bounded empty calendar'
);

select * from finish();
rollback;
