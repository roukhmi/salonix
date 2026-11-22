# Phase 2 test report — booking engine

Date: 2026-11-22 · Branch `phase-2/integration` at `3a4787a` · CI run [45018296521](https://github.com/roukhmi/salonix/actions/runs/45018296521): **success** (both jobs).

Environment: GitHub Actions `ubuntu-latest`, Node 22, Supabase CLI 3.2.0 local stack (`supabase/postgres:17.12.0.000`) with Auth, REST, **Storage**, **Edge Runtime** and Mailpit; Deno 2 for Edge Function checks; Playwright 1.65.1 (Chromium). Nothing was deployed; no cloud resource was created.

## 1. Summary

| Suite                                           | Tests                                            | Status |
| ----------------------------------------------- | ------------------------------------------------ | ------ |
| Format, lint, typecheck, web build              | all workspaces                                   | PASS   |
| Unit (Vitest)                                   | 196 (api 9 · domain 38 · validation 50 · web 99) | PASS   |
| Edge Function (Deno type check + unit)          | 6                                                | PASS   |
| Database (pgTAP)                                | 558 assertions in 23 files                       | PASS   |
| Generated types drift check                     | 1                                                | PASS   |
| Integration, real sessions and real concurrency | 111 in 13 files                                  | PASS   |
| Web E2E (Phase 1 suite, regression)             | 65                                               | PASS   |

Every `PASS` ran in CI. No test was skipped or weakened. CI logs contain no secret keys or JWTs.

## 2. What Phase 2 delivers

- **Booking engine in PostgreSQL** (contract: [phase-2-contracts.md](../../database/phase-2-contracts.md)): availability (`get_available_slots`), customer bookings (`create_booking`), walk-in/phone bookings (`create_salon_booking`), the state machine (`transition_booking`), pending expiry (in-transaction + `pg_cron` every minute), reminders (24 h / 2 h), salon publication (`publish_salon` / `unpublish_salon`).
- **Double-booking protection:** one exclusion constraint per scheduling resource, RPC-only writes, per-customer and per-staff advisory locks (no deadlocks), idempotency keys, and a per-customer overlap rule.
- **Notifications:** in-app rows + e-mail outbox written in the same transaction; the `deliver-notifications` Edge Function sends trilingual e-mails (Mailpit locally, Brevo HTTP API in cloud) with retries and stale-claim recovery.
- **Storage:** `salon-public` and `private-media` buckets with tenant/customer path policies and signed URLs; `media` and `client_service_history` tables.
- **Shared code:** `@salonix/api` typed RPC wrappers and error codes; `@salonix/domain` slot helpers; every engine error translated in ar/fr/en.

## 3. Lead decisions taken during Phase 2

| Topic                    | Decision                                                                                            | Why                                                                                                                                                                                     |
| ------------------------ | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Effective booking mode   | each service follows its override, else the salon's mode; manual as soon as one service is manual   | the spec lets salons override per service in both directions; the contract text and the design doc disagreed, and the TypeScript mirror was wrong in a mixed case — all three now agree |
| Same customer, same time | new `OVERLAPPING_BOOKING` (409): a customer can't hold two overlapping active bookings at any salon | a double submit without idempotency key + "any staff" could create two appointments on two staff members                                                                                |
| Stuck e-mail deliveries  | `sending` rows older than 10 min are reclaimed; after 5 attempts they end `failed`                  | a crashed worker would otherwise leave deliveries stuck forever                                                                                                                         |
| Local time in e-mails    | Postgres computes `start_local`; the Edge Function never converts time zones                        | the Edge Runtime's tz data may predate Morocco's 2026-09-20 change; Postgres is verified (DB-TZ-01)                                                                                     |

## 4. Defects and risks found, with root causes

| #   | Found by                             | Root cause                                                                                                                 | Fix                                                                                                 |
| --- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| 1   | Backend agent (concurrency analysis) | concurrent conflicting inserts on a GiST exclusion constraint can deadlock (`40P01`) instead of returning a clean conflict | sorted per-staff advisory locks; lock order creator → staff → booking rows; CON-01…03 deterministic |
| 2   | Lead review of the engine report     | contract gap: no per-customer overlap rule (duplicate appointments possible)                                               | `OVERLAPPING_BOOKING`, checked under the per-customer lock; CON-05 asserts exactly one booking      |
| 3   | Lead review                          | contract vs design doc conflict on booking mode; TS helper wrong for mixed overrides                                       | decision above; SQL, TS and docs aligned; DB-BKG-07 + U-DOM-04                                      |
| 4   | Backend agent                        | outbox had no lease: claimed rows could stay `sending`                                                                     | stale reclaim + final `failed`; DB-NTF-03                                                           |
| 5   | Lead (design)                        | Edge Runtime tz data unverified                                                                                            | `start_local` from Postgres; Deno test on the 2026-09-20 repeated hour                              |
| 6   | Environment                          | agents twice stopped by the account's 5-hour usage limit                                                                   | all work was committed and pushed before the limit; the lead completed the integration              |

## 5. Results by test ID

**Unit:** U-DOM-04, U-ERR-01, U-API-01 — PASS.

**Database (pgTAP):** DB-SCH-01…10, DB-TZ-01, DB-BKG-01…08, DB-PUB-01, DB-NTF-01…03, DB-STO-01 — PASS.

**Integration (real Supabase sessions per role):**

| IDs       | Status | Notes                                                                                                                                           |
| --------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| INT-01…04 | PASS   | Phase 1 regression                                                                                                                              |
| INT-05…09 | PASS   | staff, services, assignments, hours, exceptions through the owner's own session (RLS)                                                           |
| INT-10…16 | PASS   | automatic and manual bookings, approval, rejection, cancellation windows, completion/no-show time guards, expiry releasing the slot, client CRM |
| INT-19    | PASS   | notification + outbox rows and payloads (incl. `start_local`) per event and recipient                                                           |
| INT-20    | PASS   | Edge Function: secret required, French and Arabic (RTL) e-mails in Mailpit, HTML escaping, delivered once                                       |

**Concurrency (independent clients fired at the same time, verified in SQL):** CON-01…CON-10 — PASS. Two and ten customers on one slot → exactly one winner; "any staff" with three staff → exactly three; same idempotency key ×5 and retry after a lost response → one booking; concurrent approvals → one event; cancellation, expiry and partial overlaps racing new bookings → never two overlapping active bookings for one staff member or one customer.

**Security:** SEC-01…05, SEC-07…10 — PASS (cross-salon isolation for bookings, CRM, history and exceptions; staff-role limits; customers' privacy; no direct writes to `bookings`; storage path ownership and expiring signed URLs; spoofed ids/prices/statuses ignored). SEC-06 — PASS for Phase 2 scope (admin RPCs arrive in Phase 6).

## 6. Not run in Phase 2

| IDs                                                                     | Status  | Reason                                                                                   |
| ----------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------- |
| NOT-01…07 (UI)                                                          | NOT RUN | notification UI is Phase 3; the backend behaviour is covered by INT-19, INT-20, DB-NTF-* |
| INT-17, INT-18, MKT-02+, BKA-_, BKM-_, BKL-_, MED-_, ONB-02+            | NOT RUN | Phases 3–4 (marketplace and dashboard UI)                                                |
| Brevo transport                                                         | NOT RUN | needs an account and API key (D10); Mailpit transport tested                             |
| Scheduled delivery in cloud (`pg_cron` + `pg_net` calling the function) | NOT RUN | needs a staging project (D2)                                                             |
| STG-*, Netlify                                                          | NOT RUN | D2, D3                                                                                   |
| MOB-*                                                                   | NOT RUN | Phase 5                                                                                  |

## 7. Known issues carried into Phase 3

- `staff.user_id` and `media.owner_id` (UUIDs) are readable on public rows → public views in Phase 3.
- Strict storage paths may need small adjustments when the upload UI is built (Phase 4).
- Owners can still insert member rows directly → invitation RPC in Phase 4.
- Cloud setup still to do for e-mail delivery: function secrets (`supabase secrets set`), a strong `NOTIFICATIONS_CRON_SECRET`, and a `pg_cron` + `pg_net` job calling the function (staging, D2/D10).
- Arabic copy of e-mails and errors needs a native-speaker review (R-10).

## 8. Evidence

- Phase 2 integration run: <https://github.com/roukhmi/salonix/actions/runs/45018296521>.
- Engine branch runs: [45016979585](https://github.com/roukhmi/salonix/actions/runs/45016979585) (decisions), [45017606585](https://github.com/roukhmi/salonix/actions/runs/45017606585) (final); QA branch: [45017467186](https://github.com/roukhmi/salonix/actions/runs/45017467186).
