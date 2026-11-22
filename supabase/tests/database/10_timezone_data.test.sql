-- DB-TZ-01: the database's time zone data includes IANA release 2026c. Morocco moved to permanent
-- UTC+0 on 2026-09-20 (decree 2.26.530); before that it was UTC+1 outside Ramadan. With older
-- tz data the second assertion fails: that is a real defect (appointments one hour off), never a
-- reason to change the expectation. See docs/decisions.md R-03.
begin;
select plan(3);

select is(
  (select count(*)::integer from pg_catalog.pg_timezone_names where name = 'Africa/Casablanca'),
  1,
  'DB-TZ-01 Africa/Casablanca is a known time zone'
);

select is(
  '2026-06-01 12:00'::timestamp at time zone 'Africa/Casablanca',
  '2026-06-01 11:00+00'::timestamptz,
  'DB-TZ-01 Africa/Casablanca is UTC+1 on 2026-06-01 (12:00 local = 11:00 UTC)'
);

select is(
  '2026-11-21 12:00'::timestamp at time zone 'Africa/Casablanca',
  '2026-11-21 12:00+00'::timestamptz,
  'DB-TZ-01 Africa/Casablanca is UTC+0 on 2026-11-21 (tzdata 2026c: permanent UTC+0 since 2026-09-20)'
);

select * from finish();
rollback;
