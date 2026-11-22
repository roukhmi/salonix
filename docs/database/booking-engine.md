# Booking engine

The booking engine is server-side and transactional. All rules below are enforced in PostgreSQL (`create_booking`, `transition_booking`, `get_available_slots`, `private.expire_due_bookings`). The UI only _mirrors_ them (via `@salonix/domain`) to decide which buttons to show.

## 1. State machine

```mermaid
stateDiagram-v2
  [*] --> pending: customer request (manual mode)
  [*] --> confirmed: customer (automatic mode) or salon entry
  pending --> confirmed: salon approves before expiry
  pending --> rejected: salon rejects
  pending --> cancelled: customer withdraws
  pending --> expired: system, expires_at reached
  confirmed --> cancelled: customer before cutoff, or salon with reason
  confirmed --> completed: salon, after start
  confirmed --> no_show: salon, after start
  rejected --> [*]
  cancelled --> [*]
  completed --> [*]
  no_show --> [*]
  expired --> [*]
```

**Active** statuses (hold the time slot): `pending` (until `expires_at`) and `confirmed`. **Terminal**: `rejected`, `cancelled`, `completed`, `no_show`, `expired`.

### 1.1 Permitted transitions

| From                  | To          | Actor kind | Who exactly                                           | Guards                                                                                                                 |
| --------------------- | ----------- | ---------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| (new)                 | `pending`   | customer   | signed-in customer                                    | effective booking mode = manual; slot valid (§2); `expires_at = least(now() + salon.pending_expiry_minutes, start_at)` |
| (new)                 | `confirmed` | customer   | signed-in customer                                    | effective booking mode = automatic; slot valid                                                                         |
| (new)                 | `confirmed` | salon      | owner, manager                                        | slot valid except lead time/horizon (walk-ins, phone bookings)                                                         |
| `pending`             | `confirmed` | salon      | owner, manager                                        | `expires_at > now()` and `start_at > now()`                                                                            |
| `pending`             | `rejected`  | salon      | owner, manager                                        | optional reason                                                                                                        |
| `pending`             | `cancelled` | customer   | the booking's customer                                | none                                                                                                                   |
| `pending`             | `expired`   | system     | `private.expire_due_bookings`, in-transaction cleanup | `expires_at <= now()`                                                                                                  |
| `confirmed`           | `cancelled` | customer   | the booking's customer                                | `now() <= start_at - salon.cancellation_cutoff_minutes`                                                                |
| `confirmed`           | `cancelled` | salon      | owner, manager                                        | `now() < end_at`; reason required                                                                                      |
| `confirmed`           | `completed` | salon      | owner, manager, or the assigned staff member          | `now() >= start_at`                                                                                                    |
| `confirmed`           | `no_show`   | salon      | owner, manager, or the assigned staff member          | `now() >= start_at`                                                                                                    |
| `pending`/`confirmed` | `cancelled` | admin      | platform admin                                        | reason required; audited                                                                                               |

The "effective booking mode": each selected service's mode is its override when set, otherwise the salon default; the booking is `manual` if any selected service's mode is manual, `automatic` otherwise (so an `automatic` override works on a manual salon).

Anything not in this table is rejected with `INVALID_TRANSITION`. Requesting the status a booking already has returns it unchanged (idempotent; no new event, no notification). Terminal statuses have no correction path in v1 (decision D8).

## 2. Availability

`get_available_slots(salon_id, service_ids, local_date, staff_id default null)` returns `(staff_id, start_at, end_at)` rows. It runs as `security definer` so it can see busy times without exposing other customers' bookings.

1. **Salon:** published, not suspended or deleted. Read `timezone`, `slot_interval_minutes`, `min_lead_time_minutes`, `max_advance_days`.
2. **Services:** active, not deleted, belong to the salon (1–5 services). `duration = Σ duration_minutes`; `buffer = max(buffer_minutes)`.
3. **Candidate staff:** active, bookable, not deleted, assigned to **every** selected service; optionally only `staff_id`.
4. **Working windows** for the local date (ISO weekday): staff hours (or salon hours if the staff member has none) ∩ salon hours, ∪ `extra_hours` exceptions, − `closure`/`time_off`/`break` exceptions (salon-wide or for that staff member). Local times convert with `(local_date + time) at time zone salon.timezone`, so offset changes (such as Morocco's return to permanent UTC+0 on 20 Sep 2026) come from the tz database, never from code. The database's tz data must include release 2026c (test `DB-TZ-01`).
5. **Busy ranges:** `[start_at, blocked_until)` of bookings that are `confirmed`, or `pending` with `expires_at > now()`.
6. **Free ranges** = working windows − busy ranges (`tstzmultirange` arithmetic).
7. **Candidate starts** are on the salon's clock grid (local minutes divisible by `slot_interval_minutes`). A start `s` is offered when `[s, s + duration)` lies inside a working window and `[s, s + duration + buffer)` lies inside a free range.
8. **Customer limits:** `s >= now() + min_lead_time` and `local_date <= today(salon tz) + max_advance_days`.

`create_booking` re-validates the chosen start with the same private helper functions, so the list and the write path share one implementation.

## 3. Concurrency strategy (no double booking)

| #   | Mechanism                                                                                                                                                                                                                    | Protects against                                    |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| 1   | Every booking has one `staff_id` (resource). Salons without named staff get resources (decision D7/AD-07).                                                                                                                   | "salon-wide capacity" ambiguity                     |
| 2   | Exclusion constraint `bookings_no_overlap`: `(staff_id with =, tstzrange(start_at, blocked_until, '[)') with &&) where status in ('pending','confirmed')`. Half-open ranges, so 10:00–10:30 and 10:30–11:00 do not conflict. | overlapping active bookings, whatever the code path |
| 3   | Clients have **no** `insert`/`update` privilege on `bookings`; all writes go through `security definer` RPCs.                                                                                                                | bypassing validation with direct API calls          |
| 4   | `create_booking` takes `pg_advisory_xact_lock(hashtextextended('booking:customer:' \|\| uid, 0))`.                                                                                                                           | races in per-customer limits and idempotency checks |
| 5   | Idempotency: `unique (created_by, idempotency_key)` + `request_hash`. Same key + same payload → the original booking is returned. Same key + different payload → `IDEMPOTENCY_KEY_REUSED`.                                   | double clicks, retries after timeouts               |
| 6   | "Any staff": candidates are tried in order inside one transaction; each insert runs in a sub-block that catches `exclusion_violation` (SQLSTATE 23P01) and moves on to the next candidate.                                   | N customers, K staff → exactly K winners            |
| 7   | `transition_booking` locks the row (`select … for update`) before checking guards.                                                                                                                                           | concurrent approve/reject/cancel/expire             |
| 8   | Default `read committed` isolation. The exclusion constraint waits for an in-flight conflicting insert and then fails or succeeds depending on its outcome, so no `serializable` retry loop is needed.                       | —                                                   |

### 3.1 `create_booking` algorithm

```text
create_booking(salon_id, service_ids[], start_at, staff_id?, customer_note?, idempotency_key?, source)
  1. uid := auth.uid()                       -- null → NOT_AUTHORIZED
  2. advisory xact lock on uid
  3. idempotency replay check                -- same key: return existing / IDEMPOTENCY_KEY_REUSED
  4. limits: ≤ 3 active future bookings per customer per salon, ≤ 10 creations per hour → TOO_MANY_PENDING / RATE_LIMITED
  5. load + validate salon, services; compute duration, buffer, price snapshot, effective mode
  6. validate start: grid, lead time, horizon, inside working window, outside exceptions
  6b. the caller holds no other active booking overlapping [start, end), at any salon → OVERLAPPING_BOOKING
  7. candidates := [staff_id] (must be eligible) or eligible staff ordered by (bookings that day, sort_order)
  8. expire stale pendings overlapping [start_at, blocked_until) for the candidates (same function as the cron job)
  9. upsert client_salon_profiles (salon_id, customer_id) with the customer's contact snapshot
 10. for each candidate: begin insert … exception when exclusion_violation then continue; end
 11. on success: booking_services, booking_events(null → status), notifications + outbox rows; return booking
 12. no candidate left → SLOT_UNAVAILABLE
```

## 4. Pending expiry

- Default expiry: **15 minutes** (`salons.pending_expiry_minutes`, 5–1440), capped at `start_at`.
- `private.expire_due_bookings(p_limit default 500)`: `update … set status = 'expired' where id in (select id from bookings where status = 'pending' and expires_at <= now() order by expires_at limit p_limit for update skip locked)`, then writes events and notifications for exactly the rows it changed. Running it twice, or concurrently, changes nothing the second time (idempotent; `skip locked` avoids waiting on rows another transaction is confirming).
- Scheduled by `pg_cron` every minute (`salonix-expire-pending`).
- **Correctness does not depend on the cron job:** `create_booking` expires overlapping stale pendings in its own transaction before inserting (step 8), and availability ignores pendings whose `expires_at <= now()`. A late cron job only delays the status label, never a new booking.
- If an approval races an expiry, the row lock serialises them. An approval that finds `expires_at <= now()` raises `BOOKING_EXPIRED` (the expiry itself is then committed by the cleanup or cron path).

## 5. Error contract

RPCs raise `SQLSTATE PTxxx` (PostgREST maps it to HTTP status `xxx`) with a stable code as the message. The UI maps codes to translated messages.

| Code                         | HTTP | Meaning                                              |
| ---------------------------- | ---- | ---------------------------------------------------- |
| `NOT_AUTHORIZED`             | 403  | not signed in, or not allowed for this salon/booking |
| `NOT_FOUND`                  | 404  | booking/salon not visible to the caller              |
| `SALON_NOT_BOOKABLE`         | 422  | draft, suspended or deleted salon                    |
| `SERVICE_NOT_AVAILABLE`      | 422  | inactive service or another salon's service          |
| `STAFF_NOT_ELIGIBLE`         | 422  | staff member doesn't perform the services            |
| `OUTSIDE_WORKING_HOURS`      | 422  | start/end outside the staff member's windows         |
| `LEAD_TIME_VIOLATION`        | 422  | too soon                                             |
| `BEYOND_BOOKING_HORIZON`     | 422  | too far ahead                                        |
| `SLOT_UNAVAILABLE`           | 409  | taken by another booking (lost the race)             |
| `OVERLAPPING_BOOKING`        | 409  | the customer already has an appointment at that time |
| `INVALID_TRANSITION`         | 409  | status change not permitted                          |
| `BOOKING_EXPIRED`            | 409  | pending request expired before approval              |
| `CANCELLATION_WINDOW_CLOSED` | 409  | customer cancellation after the cutoff               |
| `IDEMPOTENCY_KEY_REUSED`     | 409  | same key, different request                          |
| `TOO_MANY_PENDING`           | 429  | per-customer active booking limit                    |
| `RATE_LIMITED`               | 429  | creation rate limit                                  |

## 6. Notifications

| Event                                   | Customer             | Salon (owner/managers + assigned staff) | Channels                        |
| --------------------------------------- | -------------------- | --------------------------------------- | ------------------------------- |
| booking requested (`pending`)           | ✓ (request received) | ✓ (action needed)                       | in-app, email                   |
| booking confirmed (auto or approval)    | ✓                    | ✓ (auto mode)                           | in-app, email                   |
| booking rejected                        | ✓                    | —                                       | in-app, email                   |
| booking cancelled                       | ✓ if by salon        | ✓ if by customer                        | in-app, email                   |
| booking expired                         | ✓                    | ✓                                       | in-app                          |
| reminder (24 h and 2 h before, pg_cron) | ✓                    | —                                       | in-app, email (push in Phase 5) |
| booking completed                       | ✓ (invite to review) | —                                       | in-app                          |

Rows are written by the same transaction as the state change (outbox). The Edge Function claims due deliveries with `for update skip locked`, sends, and records `sent`/`failed` with exponential backoff. Push notifications are not claimed to work until device registration and real delivery are tested (Phase 5).

## 7. Tests that prove this

Concurrency suite `CON-01…CON-10`, database suite `DB-BKG-01…06` and integration `INT-10…INT-16` in [../testing/test-plan.md](../testing/test-plan.md). Concurrency tests open independent connections and authenticated sessions against the real database. They are never simulated in a browser.
