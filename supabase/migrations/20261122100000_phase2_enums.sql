-- Phase 2 enums: bookings, notifications and media. Contract: docs/database/phase-2-contracts.md §2,
-- docs/database/erd.md §4.

create type public.booking_status as enum (
  'pending', 'confirmed', 'rejected', 'cancelled', 'completed', 'no_show', 'expired'
);

create type public.booking_source as enum ('marketplace_web', 'marketplace_mobile', 'salon_dashboard');

-- Who performed a booking status change (booking_events.actor_kind, booking_status_transitions).
create type public.booking_actor as enum ('customer', 'salon', 'system', 'admin');

create type public.notification_type as enum (
  'booking_requested', 'booking_confirmed', 'booking_rejected', 'booking_cancelled',
  'booking_expired', 'booking_reminder', 'booking_completed'
);

create type public.notification_channel as enum ('in_app', 'email', 'push', 'sms', 'whatsapp');

create type public.delivery_status as enum ('pending', 'sending', 'sent', 'failed', 'skipped');

create type public.media_purpose as enum (
  'salon_logo', 'salon_cover', 'salon_gallery', 'staff_avatar', 'profile_avatar',
  'booking_reference', 'client_history'
);
