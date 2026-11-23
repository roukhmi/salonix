# Phase 2 contracts — booking engine, notifications, storage

Binding interface for Phase 2. The Backend agent implements it in SQL; the QA agent tests it; the lead builds `packages/api` and the email Edge Function against it. Changing a signature, column or error code requires a lead decision and an update of this file first.

Design background: [booking-engine.md](booking-engine.md), [erd.md](erd.md) §3.5–3.7, [rls-matrix.md](../security/rls-matrix.md).

## 1. Conventions (same as Phase 1)

- RPCs are `security definer`, `set search_path = ''`, schema-qualified, `execute` revoked from `public` and granted explicitly.
- Errors: `raise sqlstate 'PTxxx' using message = '<CODE>'` (PostgREST returns HTTP `xxx`; supabase-js puts the code in `error.message`).
- Identity comes only from `auth.uid()`. Anonymous-sign-in tokens (`is_anonymous`) and tokens of deleted users are `NOT_AUTHORIZED`.
- Times: `timestamptz` in UTC; salon schedule math in the salon's `timezone` (tz database).
- Weekdays ISO 1–7. Slot grid = local minutes since midnight divisible by `slots.slot_interval_minutes`.

## 2. New enums

| Enum                   | Values                                                                                                                                        |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `booking_status`       | `pending`, `confirmed`, `rejected`, `cancelled`, `completed`, `no_show`, `expired`                                                            |
| `booking_source`       | `marketplace_web`, `marketplace_mobile`, `salon_dashboard`                                                                                    |
| `booking_actor`        | `customer`, `salon`, `system`, `admin`                                                                                                        |
| `notification_type`    | `booking_requested`, `booking_confirmed`, `booking_rejected`, `booking_cancelled`, `booking_expired`, `booking_reminder`, `booking_completed` |
| `notification_channel` | `in_app`, `email`, `push`, `sms`, `whatsapp`                                                                                                  |
| `delivery_status`      | `pending`, `sending`, `sent`, `failed`, `skipped`                                                                                             |
| `media_purpose`        | `salon_logo`, `salon_cover`, `salon_gallery`, `staff_avatar`, `profile_avatar`, `booking_reference`, `client_history`                         |

## 3. New tables

Exactly as [erd.md](erd.md) §3.5–3.7, with these precisions:

- `bookings.actor` columns are not stored; history lives in `booking_events (actor_kind booking_actor)`.
- `booking_status_transitions (from_status, to_status, actor_kind booking_actor)` is seeded with exactly the rows of booking-engine.md §1.1 (10 rows, the same as `@salonix/domain` `BOOKING_TRANSITIONS`).
- `bookings_no_overlap` exclusion constraint as specified; `unique (created_by, idempotency_key) where idempotency_key is not null`.
- `notifications` gets a partial unique index `(booking_id, user_id, (payload->>'reminder')) where type = 'booking_reminder'` so reminders are never sent twice.
- `client_service_history`, `media` and storage objects are created in Phase 2; `reviews`, `favorites` (Phase 3), `portfolio_consents` (Phase 4), `push_tokens` (Phase 5), `content_reports` (Phase 6) are not.

Grants (default deny, then):

| Table                                      | anon                                            | authenticated                                                                                                                                                                                                                         |
| ------------------------------------------ | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| bookings, booking_services, booking_events | —                                               | `select` (RLS: own as customer, or member of the salon); **no** insert/update/delete                                                                                                                                                  |
| booking_status_transitions                 | `select`                                        | `select`                                                                                                                                                                                                                              |
| client_salon_profiles                      | —                                               | `select`; `update (display_name, phone, email, notes, preferences)` for owner/manager/staff of the salon                                                                                                                              |
| client_service_history                     | —                                               | `select` (members; the customer only when `shared_with_client`); `insert (salon_id, client_profile_id, booking_id, staff_id, notes, shared_with_client)` and `update (notes, shared_with_client)` for members; `delete` owner/manager |
| notifications                              | —                                               | `select` own; `update (read_at)` own                                                                                                                                                                                                  |
| notification_preferences                   | —                                               | `select/insert/update/delete` own                                                                                                                                                                                                     |
| notification_deliveries                    | —                                               | — (service role only)                                                                                                                                                                                                                 |
| media                                      | `select` of public purposes of published salons | `select` per rls-matrix §3; `insert (bucket, object_path, salon_id, purpose, booking_id, client_history_id, mime_type, size_bytes, width, height)` with `owner_id` defaulted to `auth.uid()`; `delete` own / salon owner-manager      |

## 4. RPCs

### 4.1 `publish_salon` / `unpublish_salon`

```sql
public.publish_salon(p_salon_id uuid) returns public.salons     -- authenticated
public.unpublish_salon(p_salon_id uuid) returns public.salons   -- authenticated
```

- Caller must be owner or manager of the salon → else `NOT_AUTHORIZED` (PT403).
- Suspended salon → `SALON_SUSPENDED` (PT409).
- `publish_salon` completeness (else `SALON_INCOMPLETE` PT422, with the missing items in the error `detail` as a comma list: `hours`, `services`, `staff`): ≥ 1 `salon_hours` row; ≥ 1 active, non-deleted service assigned to ≥ 1 active, bookable, non-deleted staff member.
- Sets `status = 'published'`, `published_at = coalesce(published_at, now())`; `unpublish_salon` sets `status = 'draft'`. Idempotent. Audit log `salon.published` / `salon.unpublished`.

### 4.2 `get_available_slots`

```sql
public.get_available_slots(
  p_salon_id    uuid,
  p_service_ids uuid[],
  p_local_date  date,
  p_staff_id    uuid default null
) returns table (staff_id uuid, start_at timestamptz, end_at timestamptz)
-- stable; anon + authenticated
```

- Salon not published (draft, suspended, deleted) → `SALON_NOT_BOOKABLE` (PT422).
- `p_service_ids` empty, > 5, duplicates removed, any inactive/deleted/other salon → `SERVICE_NOT_AVAILABLE` (PT422).
- `p_staff_id` given but not eligible (inactive, not bookable, deleted, other salon, or not assigned to **every** service) → `STAFF_NOT_ELIGIBLE` (PT422).
- Algorithm: booking-engine.md §2. `duration = Σ duration_minutes`, `buffer = max(buffer_minutes)`. `end_at = start_at + duration` (buffer not included in the returned `end_at`).
- Customer limits applied: `start_at >= now() + min_lead_time_minutes`; `p_local_date <= today (salon tz) + max_advance_days`; past dates → empty set.
- Rows ordered by `start_at`, then staff `sort_order`, then `staff_id`. Never returns customer data.

### 4.3 `create_booking` (customer)

```sql
public.create_booking(
  p_salon_id        uuid,
  p_service_ids     uuid[],
  p_start_at        timestamptz,
  p_staff_id        uuid default null,          -- null = any eligible staff
  p_customer_note   text default null,          -- ≤ 500 chars
  p_idempotency_key uuid default null,
  p_source          public.booking_source default 'marketplace_web'
) returns public.bookings
-- authenticated
```

- `p_source = 'salon_dashboard'` is refused (`NOT_AUTHORIZED`).
- Order of checks and errors (first failing check wins): `NOT_AUTHORIZED` → idempotent replay (same `created_by` + key: same request hash ⇒ return the stored booking unchanged, no event/notification; different hash ⇒ `IDEMPOTENCY_KEY_REUSED` PT409) → `RATE_LIMITED` (PT429: > 10 bookings created by the caller in the last hour) → `TOO_MANY_PENDING` (PT429: ≥ 3 active future bookings of the caller at this salon) → `SALON_NOT_BOOKABLE` → `SERVICE_NOT_AVAILABLE` → `INVALID_NOTE` (PT422) → `INVALID_START` (PT422: not on the slot grid) → `LEAD_TIME_VIOLATION` (PT422) → `BEYOND_BOOKING_HORIZON` (PT422) → `OVERLAPPING_BOOKING` (PT409: the caller already holds an active booking — confirmed, or pending and not expired — at **any** salon whose `[start_at, end_at)` overlaps the requested `[start, end)`; checked under the per-customer lock, so concurrent double submits cannot both pass) → `STAFF_NOT_ELIGIBLE` → `OUTSIDE_WORKING_HOURS` (PT422: no eligible candidate works the whole `[start, end + buffer)` and is free of exceptions) → `SLOT_UNAVAILABLE` (PT409: every candidate is taken).
- The request hash covers `salon_id, sorted service_ids, start_at, staff_id, customer_note, source`.
- Status: `pending` if the effective mode is manual, `confirmed` otherwise. **Effective mode (lead decision 2026-11-22):** each selected service's mode is its `booking_mode_override` when set, otherwise the salon's `booking_mode`; the booking is `manual` if any selected service's mode is manual, `automatic` otherwise. So an `automatic` override works on a manual salon, and a service without override follows the salon. `expires_at = least(now() + pending_expiry_minutes, start_at)` for pending.
- Client profile: upsert `client_salon_profiles (salon_id, customer_id)` with a contact snapshot (`display_name` = profile full name, else the e-mail's local part; `phone` = profile phone; `email` = auth e-mail); `first_visit_at` untouched (set on completion), `last_visit_at` untouched.
- Writes `booking_services` (snapshots), `booking_events (null → status, actor_kind = 'customer')`, and notifications (§5). Concurrency: booking-engine.md §3.

### 4.4 `create_salon_booking` (walk-in / phone booking)

```sql
public.create_salon_booking(
  p_salon_id        uuid,
  p_service_ids     uuid[],
  p_start_at        timestamptz,
  p_staff_id        uuid,                       -- required
  p_client_name     text,                       -- 1–120 chars
  p_client_phone    text default null,          -- E.164
  p_note            text default null,          -- ≤ 500 chars
  p_idempotency_key uuid default null
) returns public.bookings
-- authenticated; owner or manager of the salon
```

- Always `confirmed`, `source = 'salon_dashboard'`, `customer_id = null`, no expiry.
- Lead time and horizon are **not** applied; slot grid, working hours, exceptions and overlap are.
- Draft salons are allowed (owners can enter appointments before publishing); suspended or deleted → `SALON_NOT_BOOKABLE`.
- Client profile: reuse the salon's profile with the same `phone` when given, else create one. Errors: as 4.3 plus `INVALID_CLIENT` (PT422: bad name or phone).

### 4.5 `transition_booking`

```sql
public.transition_booking(
  p_booking_id uuid,
  p_to_status  public.booking_status,
  p_reason     text default null                -- ≤ 300 chars
) returns public.bookings
-- authenticated
```

- Booking not visible to the caller (not its customer, not a member of its salon, not an admin) → `NOT_FOUND` (PT404).
- Actor kind: `salon` if the caller is owner/manager of the salon, or the assigned staff member (`staff.user_id = auth.uid()`) for `completed`/`no_show` only; else `customer` if the caller is the booking's customer; else `admin` if platform admin.
- Same status as the current one → returns the booking unchanged (no event, no notification).
- Not in `booking_status_transitions` for that actor kind → `INVALID_TRANSITION` (PT409). A plain staff member asking for anything else → `NOT_AUTHORIZED` (PT403).
- Guards: approval of an expired pending booking → `BOOKING_EXPIRED` (PT409); customer cancelling a confirmed booking after `start_at − cancellation_cutoff_minutes` → `CANCELLATION_WINDOW_CLOSED` (PT409); `completed`/`no_show` before `start_at` → `APPOINTMENT_NOT_STARTED` (PT409); salon cancellation after `end_at` → `INVALID_TRANSITION`; salon or admin cancellation without a reason → `REASON_REQUIRED` (PT422); reason > 300 chars → `INVALID_REASON` (PT422).
- Locks the row (`for update`), updates `status`, `status_changed_at`, `cancellation_reason` (cancel/reject), writes `booking_events`, notifications (§5); admin actions also write `audit_logs` (`booking.status_changed`).
- On `completed`: sets `client_salon_profiles.first_visit_at` (if null) and `last_visit_at`.

### 4.6 Expiry and reminders (pg_cron)

```sql
private.expire_due_bookings(p_limit integer default 500) returns integer   -- rows expired
private.enqueue_due_reminders() returns integer                            -- reminders queued
```

- `expire_due_bookings`: booking-engine.md §4 (`for update skip locked`, idempotent, events with `actor_kind = 'system'`, `booking_expired` notifications). Also called by `create_booking` / `create_salon_booking` for the overlapping stale pending rows.
- `enqueue_due_reminders`: for `confirmed` bookings starting within the next 24 h (`reminder = '24h'`, only if created more than 24 h before start) and 2 h (`reminder = '2h'`), one `booking_reminder` per customer per kind (unique index makes reruns harmless).
- Jobs: `salonix-expire-pending` every minute, `salonix-booking-reminders` every 5 minutes (`create extension if not exists pg_cron`; scheduling is idempotent: unschedule-if-exists then schedule).

### 4.7 Notification delivery (service role only)

```sql
public.claim_notification_deliveries(p_limit integer default 50)
  returns table (delivery_id bigint, channel public.notification_channel, attempts smallint,
                 notification_id uuid, type public.notification_type, payload jsonb,
                 recipient_email text, recipient_locale public.app_locale)
public.complete_notification_delivery(p_delivery_id bigint, p_status public.delivery_status,
                                      p_error text default null, p_provider_message_id text default null)
  returns void
-- execute granted to service_role only
```

- Claim: `pending` or retryable `failed` rows with `next_attempt_at <= now()`, plus **stale `sending` rows whose `updated_at` is more than 10 minutes old** (a worker that crashed after claiming; counts as an attempt), channel `email`, `for update skip locked`, sets `status = 'sending'`, `attempts = attempts + 1`. A stale `sending` row that already used its 5 attempts is not reclaimed: the claim marks it `failed` (final, `last_error = 'worker did not complete'`) so it never stays `sending`.
- Complete: `sent` / `skipped` are final; `failed` schedules `next_attempt_at = now() + 2^attempts minutes` up to 5 attempts, then stays `failed`.

## 5. Notifications written by the engine

`private.notify_booking(p_booking_id uuid, p_type public.notification_type, p_reminder text default null)` inserts one `notifications` row per recipient and one `notification_deliveries` row (`channel = 'email'`) per recipient with an e-mail address whose preference for that event is not disabled. Recipients and events: booking-engine.md §6 ("salon" = owner, managers, and the assigned staff member when they have an account).

`payload` (no data the recipient may not see):

```json
{
  "booking_id": "uuid",
  "status": "pending",
  "salon_name": "…",
  "salon_slug": "…",
  "start_at": "2027-01-15T10:00:00Z",
  "end_at": "2027-01-15T10:45:00Z",
  "timezone": "Africa/Casablanca",
  "start_local": "2027-01-15T10:00",
  "services": ["Coupe homme"],
  "client_name": "…  (salon recipients only)",
  "reason": "… (cancel/reject only)",
  "reminder": "24h | 2h (reminders only)",
  "audience": "customer | salon"
}
```

`start_local` is the salon wall-clock start computed by Postgres (`to_char(start_at at time zone salons.timezone, 'YYYY-MM-DD"T"HH24:MI')`). E-mail rendering uses it as-is and never converts time zones itself: the Edge Runtime's tz data may predate Morocco's 2026-09-20 change, while Postgres is verified by `DB-TZ-01`.

## 6. Storage

Buckets created **by migration** (works in every environment): `salon-public` (public, 5 MiB, `image/jpeg|png|webp`) and `private-media` (private, same limits). Policies on `storage.objects` implement rls-matrix §5; first path segment decides ownership (`{salon_id}/…` in `salon-public`; `customers/{user_id}/…` and `salons/{salon_id}/clients/{client_profile_id}/…` in `private-media`). Salon members may read a customer's object only when a `media` row links it to a booking of their salon.

## 7. Error codes added in Phase 2

`INVALID_START`, `INVALID_NOTE`, `INVALID_CLIENT`, `INVALID_REASON`, `REASON_REQUIRED`, `APPOINTMENT_NOT_STARTED`, `SALON_SUSPENDED`, `SALON_INCOMPLETE`, `NOT_FOUND`, `OVERLAPPING_BOOKING` (PT409) — in addition to booking-engine.md §5. `packages/api` exports the full list as a TypeScript union, and the web catalogues translate every code (`U-ERR-01`).

## 8. CI

The CI stack now also starts Storage and the Edge Runtime (`scripts/db-start-ci.mjs`); Studio, imgproxy, Realtime, analytics, pooler and postgres-meta stay off.

## 9. Behaviour settled during implementation

Points the text above left open, decided by the implementation and accepted by the lead (tested in pgTAP):

1. **Locks:** create paths take the per-customer advisory lock, then per-staff advisory locks in sorted order; `transition_booking` to `confirmed` takes the staff lock before the row lock. Order everywhere: creator → staff → booking rows. This avoids deadlocks (`40P01`) between conflicting inserts on the exclusion constraint, so racing requests get `SLOT_UNAVAILABLE`, never a deadlock error.
2. **In-transaction expiry** uses `private.expire_overlapping_pending` (filtered to the candidates and the requested range), sharing `private.apply_booking_expiry` (events + notifications) with the cron job.
3. **Buffer inside working hours:** the clean-up buffer must also fit in the working window (`[start, end + buffer)`), per booking-engine.md §2 (free ranges are inside working windows).
4. **Day boundaries:** a slot must end within the salon's local day (no overnight). A staff member with no `staff_hours` at all inherits the salon's hours; one with rows only on other weekdays is off that day. Salon-wide `extra_hours` apply to every staff member.
5. **Notifications:** an in-app row is always written; e-mail outbox rows only for `requested`, `confirmed`, `rejected`, `cancelled`, `reminder` (booking-engine.md §6), gated by preferences. Salon-entered bookings (`create_salon_booking`) and `no_show` notify nobody. `confirmed` notifies the salon only for automatic customer bookings; `cancelled` notifies the other party (both when an admin cancels).
6. **Limits:** `RATE_LIMITED` = 11th marketplace booking in a rolling hour (salon-dashboard bookings excluded); `TOO_MANY_PENDING` = 4th active future booking at the same salon.
7. **`create_salon_booking`:** no rate limits; `INVALID_CLIENT` right after `INVALID_NOTE`; with a phone, reuses the oldest client profile with that phone (keeping its name).
8. **`transition_booking`:** plain staff get `NOT_AUTHORIZED` even for the current status; reasons are trimmed (blank = missing); completion sets `first_visit_at = least(…)`, `last_visit_at = greatest(…)`.
9. **Publication:** deleted salon → `NOT_AUTHORIZED`; already in the target state → returned unchanged, no audit row; `SALON_INCOMPLETE` details are a comma list in the order `hours,services,staff` (`error.details`).
10. **`complete_notification_delivery`:** unknown delivery → `NOT_FOUND`; target not in `sent|skipped|failed` or delivery not `sending` → `INVALID_TRANSITION`.
11. **Media:** strict paths (`salon-public` folder must match the purpose; `profile_avatar` under `customers/{uid}/` in `private-media`); owners/managers can delete salon media but not customers' reference photos. Like `staff.user_id`, `media.owner_id` is readable on public rows (Phase 3: public views).
12. **`client_salon_profiles.display_name`** is null only when the customer has neither a profile name nor an e-mail.
