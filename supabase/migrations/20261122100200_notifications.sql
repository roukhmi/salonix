-- Phase 2 notifications: in-app notifications, the e-mail outbox (notification_deliveries) and
-- per-user preferences. Rows are written by the booking engine in the same transaction as the
-- state change (private.notify_booking, later migration); the e-mail Edge Function claims and
-- completes deliveries with the service role.
-- Contract: docs/database/phase-2-contracts.md §3, §4.7, §5, docs/database/erd.md §3.7,
-- docs/database/booking-engine.md §6.

-- ---------------------------------------------------------------------------------------------
-- notifications: one row per recipient and event
-- ---------------------------------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  type public.notification_type not null,
  booking_id uuid references public.bookings (id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  constraint notifications_payload_object check (jsonb_typeof(payload) = 'object')
);

create index notifications_user_id_created_at_idx on public.notifications (user_id, created_at desc);
create index notifications_booking_id_idx on public.notifications (booking_id);
-- Reminders are never queued twice for the same booking, recipient and kind ('24h' / '2h').
create unique index notifications_booking_reminder_key
  on public.notifications (booking_id, user_id, (payload ->> 'reminder'))
  where type = 'booking_reminder';

-- ---------------------------------------------------------------------------------------------
-- notification_deliveries: outbox for external channels (e-mail now; push in Phase 5)
-- next_attempt_at is null once the delivery is final (sent, skipped, or failed for good).
-- ---------------------------------------------------------------------------------------------
create table public.notification_deliveries (
  id bigint generated always as identity primary key,
  notification_id uuid not null references public.notifications (id) on delete cascade,
  channel public.notification_channel not null,
  status public.delivery_status not null default 'pending',
  attempts smallint not null default 0,
  next_attempt_at timestamptz default now(),
  last_error text,
  provider_message_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint notification_deliveries_notification_id_channel_key unique (notification_id, channel),
  -- The in-app channel is the notifications row itself.
  constraint notification_deliveries_external_channel check (channel <> 'in_app'),
  constraint notification_deliveries_attempts_range check (attempts between 0 and 100),
  constraint notification_deliveries_last_error_length check (char_length(last_error) <= 2000),
  constraint notification_deliveries_provider_message_id_length check (char_length(provider_message_id) <= 500)
);

create index notification_deliveries_due_idx on public.notification_deliveries (next_attempt_at)
  where status in ('pending', 'failed');
-- Stale 'sending' rows (crashed worker) are reclaimed after 10 minutes.
create index notification_deliveries_sending_idx on public.notification_deliveries (updated_at)
  where status = 'sending';

create trigger notification_deliveries_set_updated_at
  before update on public.notification_deliveries
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- notification_preferences: a missing row means the default (enabled)
-- ---------------------------------------------------------------------------------------------
create table public.notification_preferences (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  channel public.notification_channel not null,
  event_type public.notification_type not null,
  enabled boolean not null default true,
  primary key (user_id, channel, event_type)
);

-- ---------------------------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------------------------
alter table public.notifications enable row level security;
alter table public.notification_deliveries enable row level security;
alter table public.notification_preferences enable row level security;

create policy notifications_select_own on public.notifications
  for select to authenticated
  using (user_id = (select auth.uid()));

-- Only read_at is updatable (column grant below).
create policy notifications_update_own on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Outbox: service role only (it bypasses RLS; this policy documents the intent). anon and
-- authenticated have no privilege on the table at all.
create policy notification_deliveries_service_role on public.notification_deliveries
  for all to service_role
  using (true)
  with check (true);

create policy notification_preferences_select_own on public.notification_preferences
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy notification_preferences_insert_own on public.notification_preferences
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy notification_preferences_update_own on public.notification_preferences
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy notification_preferences_delete_own on public.notification_preferences
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------------------------
-- Grants (phase-2-contracts.md §3)
-- ---------------------------------------------------------------------------------------------
revoke all on table public.notifications, public.notification_deliveries,
  public.notification_preferences from anon, authenticated;
revoke all on sequence public.notification_deliveries_id_seq from anon, authenticated;

grant select on table public.notifications to authenticated;
grant update (read_at) on table public.notifications to authenticated;

grant select, insert, update, delete on table public.notification_preferences to authenticated;
