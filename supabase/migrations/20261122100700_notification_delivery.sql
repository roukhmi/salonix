-- Phase 2 reminders and e-mail outbox processing.
-- Contract: docs/database/phase-2-contracts.md §4.6 and §4.7, docs/database/booking-engine.md §6.

-- ---------------------------------------------------------------------------------------------
-- Reminders (pg_cron, every 5 minutes): confirmed bookings of a signed-up customer starting within
-- 24 h ('24h', only when the booking was created more than 24 h before its start) and within
-- 2 h ('2h'). One reminder per booking, customer and kind: the unique index
-- notifications_booking_reminder_key makes reruns harmless. Returns the reminders queued.
-- ---------------------------------------------------------------------------------------------
create function private.enqueue_due_reminders()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_due record;
  v_count integer := 0;
begin
  for v_due in
    select d.booking_id, d.kind
    from (
      select b.id as booking_id, b.customer_id, '24h'::text as kind, b.start_at
      from public.bookings b
      where b.status = 'confirmed'
        and b.customer_id is not null
        and b.start_at > pg_catalog.now()
        and b.start_at <= pg_catalog.now() + interval '24 hours'
        and b.created_at < b.start_at - interval '24 hours'
      union all
      select b.id, b.customer_id, '2h'::text, b.start_at
      from public.bookings b
      where b.status = 'confirmed'
        and b.customer_id is not null
        and b.start_at > pg_catalog.now()
        and b.start_at <= pg_catalog.now() + interval '2 hours'
    ) d
    where not exists (
      select 1
      from public.notifications n
      where n.booking_id = d.booking_id
        and n.user_id = d.customer_id
        and n.type = 'booking_reminder'
        and n.payload ->> 'reminder' = d.kind
    )
    order by d.start_at, d.booking_id, d.kind
  loop
    v_count := v_count + private.notify_booking(v_due.booking_id, 'booking_reminder', v_due.kind);
  end loop;

  return v_count;
end;
$$;

revoke all on function private.enqueue_due_reminders() from public;

-- ---------------------------------------------------------------------------------------------
-- claim_notification_deliveries (service role): due e-mail deliveries — pending, or failed with
-- attempts left, once next_attempt_at is reached — plus stale 'sending' rows whose worker crashed
-- (updated_at more than 10 minutes old; the reclaim counts as an attempt and never goes beyond
-- 5 attempts). Locked with skip locked, moved to 'sending' with attempts + 1 (updated_at is
-- refreshed by trigger, which starts a new 10-minute lease). A stale 'sending' row that already
-- used its 5 attempts is not reclaimed: it is marked failed for good ('worker did not complete')
-- in the same transaction, so nothing stays 'sending' forever.
-- ---------------------------------------------------------------------------------------------
create function public.claim_notification_deliveries(p_limit integer default 50)
returns table (
  delivery_id bigint,
  channel public.notification_channel,
  attempts smallint,
  notification_id uuid,
  type public.notification_type,
  payload jsonb,
  recipient_email text,
  recipient_locale public.app_locale
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  with exhausted as (
    select d.id
    from public.notification_deliveries d
    where d.channel = 'email'
      and d.status = 'sending'
      and d.attempts >= 5
      and d.updated_at < pg_catalog.now() - interval '10 minutes'
    for update skip locked
  )
  update public.notification_deliveries d
  set status = 'failed',
      last_error = 'worker did not complete',
      next_attempt_at = null
  from exhausted
  where d.id = exhausted.id;

  return query
  with due as (
    select d.id
    from public.notification_deliveries d
    where d.channel = 'email'
      and (
        (d.status = 'pending' and d.next_attempt_at <= pg_catalog.now())
        or (d.status = 'failed' and d.attempts < 5 and d.next_attempt_at <= pg_catalog.now())
        or (d.status = 'sending' and d.attempts < 5
            and d.updated_at < pg_catalog.now() - interval '10 minutes')
      )
    order by coalesce(d.next_attempt_at, d.updated_at), d.id
    limit least(greatest(coalesce(p_limit, 50), 0), 500)
    for update skip locked
  ),
  claimed as (
    update public.notification_deliveries d
    set status = 'sending',
        attempts = d.attempts + 1
    from due
    where d.id = due.id
    returning d.id, d.channel, d.attempts, d.notification_id
  )
  select
    c.id,
    c.channel,
    c.attempts,
    n.id,
    n.type,
    n.payload,
    u.email::text,
    coalesce(p.locale, 'fr'::public.app_locale)
  from claimed c
  join public.notifications n on n.id = c.notification_id
  left join auth.users u on u.id = n.user_id
  left join public.profiles p on p.id = n.user_id
  order by c.id;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- complete_notification_delivery (service role): 'sent' and 'skipped' are final; 'failed'
-- schedules a retry after 2^attempts minutes while fewer than 5 attempts were made, then stays
-- failed for good (next_attempt_at = null).
-- Errors: NOT_FOUND (PT404), INVALID_TRANSITION (PT409: target is not sent/skipped/failed, or
-- the delivery is not being sent).
-- ---------------------------------------------------------------------------------------------
create function public.complete_notification_delivery(
  p_delivery_id bigint,
  p_status public.delivery_status,
  p_error text default null,
  p_provider_message_id text default null
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_delivery public.notification_deliveries;
begin
  select * into v_delivery
  from public.notification_deliveries d
  where d.id = p_delivery_id
  for update;

  if not found then
    raise sqlstate 'PT404' using message = 'NOT_FOUND';
  end if;

  if p_status is null
    or p_status not in ('sent', 'skipped', 'failed')
    or v_delivery.status <> 'sending'
  then
    raise sqlstate 'PT409' using message = 'INVALID_TRANSITION';
  end if;

  update public.notification_deliveries d
  set status = p_status,
      last_error = case
        when p_status = 'sent' then null
        else pg_catalog.left(p_error, 2000)
      end,
      provider_message_id = coalesce(pg_catalog.left(p_provider_message_id, 500), d.provider_message_id),
      next_attempt_at = case
        when p_status = 'failed' and d.attempts < 5
          then pg_catalog.now() + make_interval(mins => (2 ^ d.attempts)::integer)
        else null
      end
  where d.id = p_delivery_id;
end;
$$;

comment on function public.claim_notification_deliveries(integer) is
  'Service role only: claims due e-mail deliveries and stale sending rows (worker gone for more than 10 minutes, at most 5 attempts) with skip locked, and marks them sending; stale sending rows that used their 5 attempts end as failed (worker did not complete).';
comment on function public.complete_notification_delivery(bigint, public.delivery_status, text, text) is
  'Service role only: records sent / skipped (final) or failed (retry after 2^attempts minutes, at most 5 attempts). Errors: NOT_FOUND (PT404), INVALID_TRANSITION (PT409).';

revoke all on function public.claim_notification_deliveries(integer) from public, anon, authenticated;
revoke all on function public.complete_notification_delivery(bigint, public.delivery_status, text, text)
  from public, anon, authenticated;
grant execute on function public.claim_notification_deliveries(integer) to service_role;
grant execute on function public.complete_notification_delivery(bigint, public.delivery_status, text, text)
  to service_role;
