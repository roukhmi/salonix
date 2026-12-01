# Test plan and E2E matrix

## 1. Strategy

| Layer       | Tool                                 | Runs against                                     | Where                  |
| ----------- | ------------------------------------ | ------------------------------------------------ | ---------------------- |
| Unit        | Vitest                               | pure code (`packages/*`, web utilities)          | local + CI             |
| Database    | pgTAP (`supabase test db`)           | real Postgres with all migrations                | CI (local on demand)   |
| Integration | Vitest + supabase-js                 | real local Supabase stack, real auth sessions    | CI (local on demand)   |
| Concurrency | Vitest, parallel independent clients | real local Supabase stack                        | CI                     |
| Web E2E     | Playwright (+ axe-core)              | production build (`next start`) + local Supabase | CI; staging in Phase 7 |
| Mobile E2E  | Maestro                              | Android emulator (iOS: decision D9)              | Phase 5                |
| Staging E2E | Playwright                           | Netlify deploy preview + staging Supabase        | Phase 7                |

Rules:

- Tests create their own data (unique e-mails `e2e+<run>-<n>@salonix.test`, unique salon names). They never depend on `seed.sql`.
- The operation under test is never mocked. External delivery (email) uses the local Mailpit inbox; the provider boundary gets its own test.
- Database and E2E suites share one database per run: they run sequentially, not in parallel.
- On this laptop Docker is never left running and never runs during builds. Database, integration and E2E suites run in GitHub Actions by default.

## 2. Reporting rules

- Statuses: `PASS` · `FAIL` · `BLOCKED` · `NOT RUN`. `PASS` only when the test actually ran in the reported environment.
- Every executed test records: ID, description, preconditions, test data, steps, expected, actual, status, evidence (CI run URL, Playwright trace/screenshot, log excerpt).
- Never skip, `.only`, weaken an assertion, or delete a test to turn CI green. A failing test is reproduced and classified as an application defect, test defect, environment issue or external-service issue, fixed at the root, re-run, and followed by the relevant regression suite.
- Phase reports live in `docs/testing/reports/phase-N.md`. Spec titles start with the test ID (e.g. `test("AUTH-03 sign in", …)`) so reports map 1:1.
- Coverage is tracked but is not proof that the application works.

## 3. Matrix

Phase = the phase that implements the test. Status = latest phase report ([reports/phase-2.md](reports/phase-2.md), 2026-11-22, CI run 45018296521; Phase 1: [reports/phase-1.md](reports/phase-1.md)).

### 3.1 Unit

| ID        | Scenario                                                                                                                  | Expected                                                                          | Phase | Status  |
| --------- | ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ----- | ------- |
| U-VAL-01  | Moroccan phone normalisation (`06…`, `+212…`, `00212…`, spaces, dashes)                                                   | E.164 `+212XXXXXXXXX`; invalid inputs rejected                                    | 1     | PASS    |
| U-VAL-02  | Auth schemas (email, password 8–72, account type, locale)                                                                 | valid accepted; each invalid field yields its message key                         | 1     | PASS    |
| U-VAL-03  | Profile and create-salon schemas                                                                                          | same                                                                              | 1     | PASS    |
| U-DOM-01  | Booking state machine: every allowed transition, every forbidden one                                                      | matches booking-engine.md §1.1                                                    | 1     | PASS    |
| U-DOM-02  | Time zone conversion `Africa/Casablanca`: Ramadan 2026 switch, permanent UTC+0 from 2026-09-20 (25-hour day), round trips | correct local↔UTC on both sides of each change; fails on tz data older than 2026c | 1     | PASS    |
| U-DOM-03  | Price display (fixed, starting_at, on_request; DH / درهم)                                                                 | locale-correct strings                                                            | 1     | PASS    |
| U-I18N-01 | Message catalogues `ar`/`fr`/`en` have identical key sets, no empty values                                                | no missing or extra keys                                                          | 1     | PASS    |
| U-DOM-04  | Duration / end / buffer computation, clock-grid slot helpers                                                              | correct                                                                           | 2     | PASS    |
| U-ERR-01  | RPC error code → message key mapping is total                                                                             | every code mapped in 3 languages                                                  | 2     | PASS    |
| U-API-01  | `@salonix/api` booking wrappers: argument mapping, omitted optionals, idempotency key always sent, error codes            | exact RPC calls; `ApiResult` codes                                                | 2     | PASS    |
| U-DOM-05  | Search filter parsing / serialisation                                                                                     | round-trips, rejects invalid values                                               | 3     | NOT RUN |

### 3.2 Database (pgTAP)

| ID        | Scenario                                                                                                      | Expected                                      | Phase | Status |
| --------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | ----- | ------ |
| DB-SCH-01 | RLS enabled on every table in `public`                                                                        | zero tables without RLS                       | 1     | PASS   |
| DB-SCH-02 | Privilege audit: `anon`/`authenticated` grants match the matrix                                               | no unexpected table/column/function privilege | 1     | PASS   |
| DB-SCH-03 | Reference data: 12 regions, every city in a region, categories present                                        | counts and FKs valid                          | 1     | PASS   |
| DB-SCH-04 | Sign-up trigger creates profile from metadata; invalid metadata → defaults                                    | profile row correct                           | 1     | PASS   |
| DB-SCH-05 | `create_salon`: caller becomes the only owner; draft status; slug format; limit                               | as specified                                  | 1     | PASS   |
| DB-SCH-06 | Composite FKs forbid cross-salon staff/service/hours links                                                    | FK violation                                  | 1     | PASS   |
| DB-SCH-07 | Hours: `closes_at > opens_at`; overlapping intervals rejected                                                 | check / exclusion violation                   | 1     | PASS   |
| DB-SCH-08 | Owner cannot update protected salon columns (`is_verified`, `status`, …)                                      | permission denied                             | 1     | PASS   |
| DB-SCH-09 | `audit_logs` is append-only (even for the table owner)                                                        | update/delete raise                           | 1     | PASS   |
| DB-TZ-01  | Postgres tz data includes 2026c: Casablanca +01 on 2026-06-01, +00 on 2026-11-21                              | both conversions exact                        | 1     | PASS   |
| DB-BKG-01 | Exclusion constraint rejects overlapping active bookings, allows back-to-back                                 | 23P01 / success                               | 2     | PASS   |
| DB-BKG-02 | Rejected/cancelled/expired bookings do not block                                                              | insert succeeds                               | 2     | PASS   |
| DB-BKG-03 | Transition table equals the documented state machine; forbidden ones raise                                    | `INVALID_TRANSITION`                          | 2     | PASS   |
| DB-BKG-04 | Availability: hours ∩ staff hours, split shifts, exceptions, extra hours, buffer                              | expected slot list                            | 2     | PASS   |
| DB-BKG-05 | Availability on dates before/after an offset change (2026-09-19 vs 2026-09-21; change night)                  | wall-clock slots unchanged, UTC shifts by 1 h | 2     | PASS   |
| DB-BKG-06 | `expire_due_bookings` idempotent and concurrent-safe                                                          | second run changes 0 rows                     | 2     | PASS   |
| DB-BKG-07 | `create_booking`: check order, idempotency, limits, effective mode, `OVERLAPPING_BOOKING`, any-staff fallback | contract §4.3                                 | 2     | PASS   |
| DB-BKG-08 | `create_salon_booking`: walk-ins, past starts, client profile reuse                                           | contract §4.4                                 | 2     | PASS   |
| DB-PUB-01 | `publish_salon` / `unpublish_salon`: roles, completeness, suspension, idempotence                             | contract §4.1                                 | 2     | PASS   |
| DB-NTF-01 | `notify_booking`: recipients, payload (incl. `start_local`), preferences                                      | contract §5                                   | 2     | PASS   |
| DB-NTF-02 | Reminders queued once per booking and kind                                                                    | contract §4.6                                 | 2     | PASS   |
| DB-NTF-03 | Outbox claim/complete state machine, retries, stale `sending` reclaim                                         | contract §4.7                                 | 2     | PASS   |
| DB-SCH-10 | Phase 2 RLS per role (bookings, CRM, history, notifications, media)                                           | rls-matrix §3                                 | 2     | PASS   |
| DB-STO-01 | Storage buckets and `storage.objects` policies                                                                | rls-matrix §5                                 | 2     | PASS   |

### 3.3 Integration — real sessions (Vitest)

| ID     | Scenario                                                       | Phase | Status  |
| ------ | -------------------------------------------------------------- | ----- | ------- |
| INT-01 | Registration creates auth user + profile                       | 1     | PASS    |
| INT-02 | Sign-in / sign-out / token refresh                             | 1     | PASS    |
| INT-03 | Profile update: allowed columns succeed, forbidden ones fail   | 1     | PASS    |
| INT-04 | Salon creation via RPC + owner membership                      | 1     | PASS    |
| INT-05 | Staff CRUD by owner/manager; staff role cannot                 | 2     | PASS    |
| INT-06 | Service CRUD; soft delete keeps history                        | 2     | PASS    |
| INT-07 | Staff-service assignment (same salon only)                     | 2     | PASS    |
| INT-08 | Working hours CRUD                                             | 2     | PASS    |
| INT-09 | Availability exceptions CRUD                                   | 2     | PASS    |
| INT-10 | Booking creation, automatic mode → `confirmed`                 | 2     | PASS    |
| INT-11 | Booking creation, manual mode → `pending` → approval           | 2     | PASS    |
| INT-12 | Rejection                                                      | 2     | PASS    |
| INT-13 | Cancellation (customer before/after cutoff; salon with reason) | 2     | PASS    |
| INT-14 | Completion and no-show (time guards, assigned staff)           | 2     | PASS    |
| INT-15 | Pending expiry releases the slot                               | 2     | PASS    |
| INT-16 | Customer history / CRM rows                                    | 2     | PASS    |
| INT-17 | Reviews (completed bookings only, once)                        | 3     | NOT RUN |
| INT-18 | Favorites                                                      | 3     | NOT RUN |
| INT-19 | Notification rows + outbox rows per event                      | 2     | PASS    |
| INT-20 | Email delivery through Mailpit (Edge Function)                 | 2     | PASS    |

### 3.4 Concurrency (Group G) — real database, independent clients

| ID     | Scenario                                                  | Expected                                              | Phase | Status |
| ------ | --------------------------------------------------------- | ----------------------------------------------------- | ----- | ------ |
| CON-01 | 2 customers, same staff + slot, simultaneously            | exactly 1 success, 1 `SLOT_UNAVAILABLE`               | 2     | PASS   |
| CON-02 | 10 customers, same staff + slot                           | exactly 1 success                                     | 2     | PASS   |
| CON-03 | 10 customers, "any staff", 3 eligible staff               | exactly 3 successes, no overlap per staff             | 2     | PASS   |
| CON-04 | Same request ×5 with the same idempotency key             | 1 booking; all responses return the same id           | 2     | PASS   |
| CON-05 | Double submit without key (UI always sends one; API case) | per-customer lock + limits; never overlapping         | 2     | PASS   |
| CON-06 | Retry after client timeout (same key)                     | original booking returned, no duplicate               | 2     | PASS   |
| CON-07 | Two managers approve the same pending booking             | one `confirmed` event; second call idempotent         | 2     | PASS   |
| CON-08 | Cancellation racing a new booking for the same slot       | serialised; at most one active booking                | 2     | PASS   |
| CON-09 | Pending expiry racing a new booking                       | new booking succeeds only once the pending is expired | 2     | PASS   |
| CON-10 | Partial overlaps and exact boundaries under concurrency   | no overlapping active rows (verified by SQL)          | 2     | PASS   |

### 3.5 Security (Group H) — real sessions per role

| ID     | Scenario                                                              | Phase | Status                                      |
| ------ | --------------------------------------------------------------------- | ----- | ------------------------------------------- |
| SEC-01 | Salon A cannot read Salon B's private data (members, exceptions, CRM) | 1–2   | PASS                                        |
| SEC-02 | Salon A cannot modify Salon B's services/staff/hours                  | 2     | PASS                                        |
| SEC-03 | Salon A cannot view Salon B's appointments                            | 2     | PASS                                        |
| SEC-04 | Staff role cannot perform manager/owner actions                       | 2     | PASS                                        |
| SEC-05 | Customers cannot read other customers' profiles or bookings           | 1–2   | PASS                                        |
| SEC-06 | Non-admins cannot call admin RPCs or read admin tables                | 1, 6  | PASS (Phase 2 scope; admin RPCs in Phase 6) |
| SEC-07 | Direct PostgREST calls with anon/user keys cannot bypass RLS          | 1     | PASS                                        |
| SEC-08 | Storage paths enforce tenant/customer ownership; signed URLs expire   | 2, 4  | PASS                                        |
| SEC-09 | RPCs ignore spoofed ids, prices, statuses                             | 2     | PASS                                        |
| SEC-10 | Privilege escalation via `profiles`/`platform_roles` updates rejected | 1     | PASS                                        |

### 3.6 Web E2E (Playwright)

**A — Authentication (Phase 1)**

| ID      | Scenario                                        | Expected                                     | Status |
| ------- | ----------------------------------------------- | -------------------------------------------- | ------ |
| AUTH-01 | Register as a customer (confirm via email link) | account active, lands on account page        | PASS   |
| AUTH-02 | Register as a salon owner                       | lands on dashboard onboarding                | PASS   |
| AUTH-03 | Sign in                                         | session established, user menu visible       | PASS   |
| AUTH-04 | Sign out                                        | session cleared; protected pages redirect    | PASS   |
| AUTH-05 | Invalid credentials                             | translated error, no session                 | PASS   |
| AUTH-06 | Duplicate email                                 | neutral message; still one account           | PASS   |
| AUTH-07 | Password reset via email link                   | new password works, old one fails            | PASS   |
| AUTH-08 | Session persistence (reload, new tab)           | still signed in                              | PASS   |
| AUTH-09 | Unauthorized route access                       | redirect to sign-in, then back after sign-in | PASS   |
| AUTH-10 | Role-based navigation (owner vs customer)       | dashboard entry only for salon members       | PASS   |

**B — Salon onboarding (Phase 4; ONB-01 in Phase 1)**

| ID     | Scenario                                        | Phase | Status  |
| ------ | ----------------------------------------------- | ----- | ------- |
| ONB-01 | Create a salon (name, audience, category, city) | 1     | PASS    |
| ONB-02 | Business information (description, contacts)    | 4     | NOT RUN |
| ONB-03 | Select salon categories                         | 4     | NOT RUN |
| ONB-04 | Select city and neighborhood                    | 4     | NOT RUN |
| ONB-05 | Address and map position                        | 4     | NOT RUN |
| ONB-06 | Upload logo                                     | 4     | NOT RUN |
| ONB-07 | Upload cover image                              | 4     | NOT RUN |
| ONB-08 | Configure opening hours (split shifts)          | 4     | NOT RUN |
| ONB-09 | Create staff                                    | 4     | NOT RUN |
| ONB-10 | Add services                                    | 4     | NOT RUN |
| ONB-11 | Assign services to staff                        | 4     | NOT RUN |
| ONB-12 | Publish salon profile (completeness checks)     | 4     | NOT RUN |
| ONB-13 | Published salon appears in the marketplace      | 4     | NOT RUN |

**C — Marketplace (Phase 3; MKT-01 render in Phase 1)**

| ID     | Scenario                        | Phase | Status  |
| ------ | ------------------------------- | ----- | ------- |
| MKT-01 | Homepage renders (3 languages)  | 1     | PASS    |
| MKT-02 | Search by city                  | 3     | NOT RUN |
| MKT-03 | Search by service               | 3     | NOT RUN |
| MKT-04 | Filter by salon type / audience | 3     | NOT RUN |
| MKT-05 | Open salon details              | 3     | NOT RUN |
| MKT-06 | View services (price, duration) | 3     | NOT RUN |
| MKT-07 | View staff                      | 3     | NOT RUN |
| MKT-08 | Add favorite                    | 3     | NOT RUN |
| MKT-09 | Remove favorite                 | 3     | NOT RUN |
| MKT-10 | Pagination / infinite scroll    | 3     | NOT RUN |
| MKT-11 | Empty search results            | 3     | NOT RUN |
| MKT-12 | Invalid filters (URL tampering) | 3     | NOT RUN |

**D — Automatic booking (Phase 3):** BKA-01 open salon · BKA-02 select service · BKA-03 select staff / any staff · BKA-04 select date · BKA-05 select time · BKA-06 confirm · BKA-07 booking row exists in DB · BKA-08 status `confirmed` · BKA-09 salon calendar and customer list show it. Status: NOT RUN.

**E — Manual booking (Phase 3–4):** BKM-01 request → `pending` · BKM-02 owner sees request · BKM-03 approve → `confirmed` · BKM-04 reject → `rejected` · BKM-05 other salon/customer cannot approve or reject · BKM-06 expired request releases the slot in the UI · BKM-07 customer sees status changes · BKM-08 notifications shown · BKM-09 request after expiry can be re-made. Status: NOT RUN.

**F — Booking lifecycle (Phase 4):** BKL-01 customer cancels before cutoff · BKL-02 customer blocked after cutoff · BKL-03 salon cancels with reason · BKL-04 mark completed · BKL-05 mark no-show · BKL-06 forbidden transitions not offered and rejected by API · BKL-07 history shows each state. Status: NOT RUN.

**G — Concurrency (UI):** CON-E2E-01 two browser contexts book the same slot → one success, one translated "slot just taken" with refreshed slots · CON-E2E-02 double-click on confirm creates one booking · CON-E2E-03 retry after offline keeps one booking (Phase 3). The authoritative proofs are CON-01…10 against the database. Status: NOT RUN.

**H — Multi-tenant (UI):** SEC-E2E-01 salon A cannot open salon B's dashboard URLs · SEC-E2E-02 customer cannot open `/dashboard` pages of a salon · SEC-E2E-03 admin URLs give 404 to non-admins · SEC-E2E-04 storage URLs of private media fail without a signed URL (Phases 4/6). Status: NOT RUN.

**H2 — Administration (Phase 6):** ADM-01 admin overview stats · ADM-02 suspend and lift a salon suspension (audited) · ADM-03 customer reports a salon (one open report per target), moderator resolves it · ADM-04 admin grants and revokes the moderator role. pgTAP: SEC-06 / DB-ADM-01 (`31_phase6_admin.test.sql`). Spec: `apps/web/tests/e2e/admin.spec.ts`.

**I — Media & privacy (Phase 4):** MED-01 allowed formats upload · MED-02 unsupported format rejected · MED-03 oversize rejected · MED-04 private image not publicly reachable · MED-05 signed URL expires · MED-06 customer images private by default · MED-07 portfolio publication requires consent. Status: NOT RUN.

**J — Notifications (Phase 2–3):** NOT-01 request · NOT-02 approval · NOT-03 rejection · NOT-04 cancellation · NOT-05 reminder · NOT-06 read/unread · NOT-07 preferences respected (DB rows + Mailpit delivery). Status: NOT RUN.

**K — Languages & RTL (Phase 1, extended every phase)**

| ID      | Scenario                                                      | Status |
| ------- | ------------------------------------------------------------- | ------ |
| I18N-01 | Each critical page renders in ar/fr/en with translated text   | PASS   |
| I18N-02 | `lang` and `dir` attributes correct (`ar` → `rtl`)            | PASS   |
| I18N-03 | Navigation and layout mirror in Arabic                        | PASS   |
| I18N-04 | Forms and validation messages translated                      | PASS   |
| I18N-05 | Dates and numbers localised (Latin digits for ar-MA)          | PASS   |
| I18N-06 | No untranslated visible text (catalogue + DOM scan)           | PASS   |
| I18N-07 | No horizontal overflow in any language                        | PASS   |
| I18N-08 | Language preference persists (cookie; profile when signed in) | PASS   |

**L — Responsive (Phase 1, extended):** RESP-01…06 = critical pages at 360, 390, 430, 768, 1024, 1440 px with no horizontal overflow and usable navigation; RESP-07 forms; RESP-08 dialogs/menus; RESP-09 dashboard tables (Phase 4); RESP-10 RTL at 360 px. Screenshots kept for regressions. Status: RESP-01…06 and RESP-10 PASS (Phase 1, public + signed-in pages); RESP-07…09 NOT RUN.

**M — Accessibility (Phase 1, extended):** A11Y-01 keyboard navigation · A11Y-02 visible focus · A11Y-03 form labels · A11Y-04 accessible names · A11Y-05 colour contrast (axe) · A11Y-06 dialog semantics · A11Y-07 landmarks/headings · A11Y-08 touch targets ≥ 44 px. Status: A11Y-01…05, A11Y-07, A11Y-08 PASS (Phase 1); A11Y-06 NOT RUN (no dialogs yet).

**N — Errors & recovery (Phase 1 partial, then each phase):** ERR-01 network offline · ERR-02 Supabase unavailable · ERR-03 invalid server response · ERR-04 expired session · ERR-05 upload failure · ERR-06 constraint violation surfaced as message · ERR-07 duplicate submission · ERR-08 empty states · ERR-09 invalid URL → localised 404 · ERR-10 unauthorized API request. User input is never silently lost. Status: ERR-09 PASS (Phase 1); the others NOT RUN.

### 3.7 Mobile E2E (Phase 5, Maestro)

MOB-01 install & launch · MOB-02 register · MOB-03 sign in · MOB-04 sign out · MOB-05 discovery · MOB-06 search · MOB-07 salon details · MOB-08 service selection · MOB-09 booking · MOB-10 cancellation · MOB-11 history · MOB-12 favorites · MOB-13 language switch · MOB-14 Arabic RTL · MOB-15 notification permission · MOB-16 session persistence + offline recovery. Android: emulator (needs Android SDK). iOS: `BLOCKED` unless a macOS runner or device is approved (D9). Status: NOT RUN.

### 3.8 Staging (Phase 7)

STG-01 deployed URL reachable · STG-02 real auth · STG-03 real DB operations · STG-04 storage · STG-05 concurrency suite against staging · STG-06 tenant isolation · STG-07 no browser console errors · STG-08 network failure handling · STG-09 mobile viewports. Never against production. Status: NOT RUN.
