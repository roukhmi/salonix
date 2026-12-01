# Security model and RLS matrix

## 1. Principles

1. **Default deny.** Migrations revoke the Supabase default table privileges from `anon` and `authenticated`, then grant exactly what this matrix lists. RLS is enabled on **every** table in `public`, and a pgTAP test fails if one is missing.
2. **Rows by RLS, columns by grants.** Policies decide _which rows_. Column-level `grant update (col, …)` decides _which fields_ (e.g. an owner can edit a salon's description but never `is_verified`).
3. **Business rules in RPCs.** Bookings, reviews, salon creation and moderation go through `security definer` functions that derive identity from `auth.uid()` and re-check permissions. They never trust client-supplied user ids, salon ids, roles, prices or statuses.
4. **Helpers in `private`.** `private.is_platform_admin()`, `private.has_salon_role(salon_id, roles[])`, `private.is_salon_public(salon_id)` are `security definer stable` with `search_path = ''`. They avoid recursive RLS and are not callable through the API.
5. **Performance pattern.** Policies use `(select auth.uid())` and `(select private.…)` so Postgres evaluates them once per statement.
6. **Service role** is used only by trusted jobs (Edge Functions, CI test setup). Never by the Next.js request path or the mobile app.

## 2. Roles

| Role           | How it is determined                                                                  |
| -------------- | ------------------------------------------------------------------------------------- |
| anon           | no session                                                                            |
| customer       | any authenticated user (everyone is a customer; `account_type` is only a UI hint)     |
| salon staff    | `salon_members.role = 'staff'` for that salon                                         |
| salon manager  | `salon_members.role = 'manager'` for that salon                                       |
| salon owner    | `salon_members.role = 'owner'` for that salon (exactly one per salon)                 |
| platform admin | row in `platform_roles` with `role = 'admin'` (moderator: Phase 6, read + moderation) |

Salon roles are **per salon**: an owner of salon A is only a customer for salon B.

## 3. Table matrix

S = select · I = insert · U = update · D = delete · RPC = only through the named function · "pub" = belongs to a published, non-deleted salon · "own" = row of `auth.uid()` · "salon" = rows of a salon where the caller has the role.

| Table                                 | anon                                      | customer                                                        | salon staff                                              | salon manager                            | salon owner                                    | platform admin                                 |
| ------------------------------------- | ----------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------- | ---------------------------------------- | ---------------------------------------------- | ---------------------------------------------- |
| regions, cities, neighborhoods        | S active                                  | S active                                                        | S active                                                 | S active                                 | S active                                       | S all · I/U/D                                  |
| salon_categories, service_categories  | S active                                  | S active                                                        | S active                                                 | S active                                 | S active                                       | S all · I/U/D                                  |
| profiles                              | —                                         | S/U own (`full_name, phone, locale, account_type, avatar_path`) | own                                                      | own                                      | own                                            | S all                                          |
| platform_roles                        | —                                         | S own                                                           | S own                                                    | S own                                    | S own                                          | S all (writes by SQL runbook / audited RPC)    |
| salons                                | S pub                                     | S pub · I via `create_salon`                                    | S salon                                                  | S salon · U profile columns¹             | S salon · U profile columns¹ · publish via RPC | S all · moderation via RPC (audited)           |
| salon_category_links                  | S pub                                     | S pub                                                           | S salon                                                  | S/I/D salon                              | S/I/D salon                                    | S all                                          |
| salon_members                         | —                                         | S own rows                                                      | S salon                                                  | S salon · I/D `staff` rows (Phase 4 RPC) | S/I/U/D salon (never its own owner row)        | S all                                          |
| staff                                 | S pub, active & bookable (public columns) | same as anon                                                    | S salon                                                  | S/I/U/D salon                            | S/I/U/D salon                                  | S all                                          |
| services, staff_services              | S pub, active                             | S pub, active                                                   | S salon                                                  | S/I/U/D salon                            | S/I/U/D salon                                  | S all                                          |
| salon_hours, staff_hours              | S pub                                     | S pub                                                           | S salon                                                  | S/I/U/D salon                            | S/I/U/D salon                                  | S all                                          |
| availability_exceptions               | — (slots via RPC)                         | —                                                               | S salon                                                  | S/I/U/D salon                            | S/I/U/D salon                                  | S all                                          |
| bookings                              | —                                         | S own · RPC create/cancel                                       | S salon · RPC complete/no-show (own appointments)        | S salon · RPC                            | S salon · RPC                                  | S all · RPC cancel (audited)                   |
| booking_services, booking_events      | —                                         | S of own bookings                                               | S salon                                                  | S salon                                  | S salon                                        | S all                                          |
| booking_status_transitions            | S                                         | S                                                               | S                                                        | S                                        | S                                              | S                                              |
| client_salon_profiles                 | —                                         | —                                                               | S/U salon (notes, preferences)                           | S/I/U salon                              | S/I/U/D salon                                  | S (support)                                    |
| client_service_history                | —                                         | S own where `shared_with_client`                                | S/I/U salon                                              | S/I/U/D salon                            | S/I/U/D salon                                  | S                                              |
| media                                 | S public purposes of pub salons           | S/I/D own uploads                                               | S salon media + reference photos of the salon's bookings | S/I/D salon media                        | S/I/D salon media                              | S                                              |
| portfolio_consents                    | —                                         | S/I/U own (grant/revoke)                                        | S salon                                                  | S salon                                  | S salon                                        | S                                              |
| reviews                               | S published                               | S published · RPC submit · U own (edit window)                  | S salon (all statuses)                                   | S salon · RPC reply                      | S salon · RPC reply                            | S all · U `status`                             |
| favorites                             | —                                         | S/I/D own                                                       | own                                                      | own                                      | own                                            | —                                              |
| notifications                         | —                                         | S own · U own `read_at` only                                    | own                                                      | own                                      | own                                            | —                                              |
| notification_preferences, push_tokens | —                                         | S/I/U/D own                                                     | own                                                      | own                                      | own                                            | —                                              |
| notification_deliveries               | —                                         | —                                                               | —                                                        | —                                        | —                                              | S (service role writes)                        |
| content_reports                       | —                                         | S own · I via `report_content`                                  | own                                                      | own                                      | own                                            | S all · U via `resolve_report` (moderator too) |
| audit_logs                            | —                                         | —                                                               | —                                                        | —                                        | S salon (Phase 4)                              | S all · nobody can U/D                         |

¹ Owner/manager-updatable salon columns: `name, description, audience, city_id, neighborhood_id, address_line, latitude, longitude, phone, whatsapp, email, logo_path, cover_path, booking_mode, pending_expiry_minutes, min_lead_time_minutes, max_advance_days, cancellation_cutoff_minutes, slot_interval_minutes`. `status`, `published_at`, `is_verified`, `verified_at`, `suspended_at`, `suspension_reason`, `slug`, `timezone`, `created_by` and `deleted_at` are changed only by RPCs (`publish_salon`, admin moderation).

Implementation notes (Phase 1, verified by `DB-SCH-02`):

- `staff_services` is a pure link table (the whole row is the key): owner/manager get insert/delete, no update.
- Inserts/updates on catalogue, schedule and member tables are column-scoped: clients never set ids, timestamps, `created_by`, or move a row to another `salon_id`.
- `staff`: anon sees only the public columns (column grants). Column grants cannot vary per row, so `authenticated` has all `staff` columns; signed-in users can therefore see `staff.user_id` (a UUID, no profile access) on public staff rows. A public view without `user_id` replaces this when the marketplace ships (Phase 3).
- The range-type constructors of `private.timerange` are owned by the bootstrap superuser, so their default `PUBLIC` execute cannot be revoked by migrations. They are pure functions in the unexposed `private` schema; the privilege audit lists them as the only exception.
- Salon owners can currently insert member rows for any user id (as the matrix allows); a consent-based invitation RPC replaces direct inserts in Phase 4.

## 4. RPC execute grants

| Function                           | anon | authenticated | extra checks inside                                    |
| ---------------------------------- | ---- | ------------- | ------------------------------------------------------ |
| `create_salon`                     | —    | ✓             | max 5 salons per user; caller becomes owner            |
| `get_available_slots`              | ✓    | ✓             | published salon only; returns no customer data         |
| `create_booking`                   | —    | ✓             | §3.1 of booking-engine.md                              |
| `transition_booking`               | —    | ✓             | actor kind + role + guards                             |
| `publish_salon`/`unpublish_salon`  | —    | ✓             | owner/manager; completeness checks; not when suspended |
| `submit_review`                    | —    | ✓             | completed booking of the caller, once                  |
| `admin_*`                          | —    | ✓             | `private.is_platform_admin()`; writes `audit_logs`     |
| `moderate_review`/`resolve_report` | —    | ✓             | `private.is_platform_staff()`; writes `audit_logs`     |
| `report_content`                   | —    | ✓             | visible target; 10/h; one open report per target       |

## 5. Storage

| Bucket          | Public | Limits                                        | Path layout                                                  | Read                                                                                         | Write / delete                              |
| --------------- | ------ | --------------------------------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------- | ------------------------------------------- |
| `salon-public`  | yes    | 5 MB; `image/jpeg`, `image/png`, `image/webp` | `{salon_id}/{logo\|cover\|gallery\|staff}/{uuid}.{ext}`      | anyone (CDN URL)                                                                             | owner/manager of `{salon_id}`; admin delete |
| `private-media` | no     | 5 MB; same types                              | `customers/{user_id}/{uuid}.{ext}`                           | that customer; members of a salon where the photo is attached to one of the salon's bookings | that customer                               |
| `private-media` | no     | 5 MB; same types                              | `salons/{salon_id}/clients/{client_profile_id}/{uuid}.{ext}` | salon members; the client only if `shared_with_client`                                       | salon owner/manager/staff                   |

Private files are only served through **signed URLs** created server-side after the authorization check (default TTL 300 s, never stored). Uploads are validated twice: bucket limits (size, MIME type) and policy checks on the path segments. Mobile uploads convert HEIC to JPEG before upload.

## 6. Authentication

- Supabase Auth, email + password (decision D6), email confirmation required, minimum password length 8 (max 72, bcrypt limit).
- Confirmation and recovery emails link to `/auth/confirm?token_hash=…&type=…` (token-hash flow, works across devices). Templates are trilingual (`supabase/templates`).
- Duplicate sign-up shows a **neutral** message ("check your inbox") so account existence is not revealed. Tests assert that no second account is created. This requires SMS/phone autoconfirm to be **off** (with it on, Supabase Auth answers "User already registered"): `[auth.sms] enable_confirmations = true` locally, and the same setting in every cloud project.
- `emailRedirectTo`/`redirectTo` is always exactly `<site>/auth/confirm` (no query string): templates append `?token_hash=…&type=email|recovery|email_change`, and Supabase falls back to the site root for URLs missing from the allow-list.
- Sessions: HTTP-only cookies managed by `@supabase/ssr`; `proxy.ts` refreshes them. Server code authenticates with `auth.getClaims()`/`auth.getUser()`, never with an unverified `getSession()`.
- Admin access: `private.is_platform_admin()` in RLS and RPCs, plus server-side checks in every admin layout and action. The first admin is granted by a documented SQL runbook (audited).

## 7. Rate limiting and abuse

| Surface                       | Control                                                                                      |
| ----------------------------- | -------------------------------------------------------------------------------------------- |
| sign-up, sign-in, OTP, emails | Supabase Auth rate limits (`config.toml` locally, dashboard in cloud)                        |
| booking creation              | per-customer advisory lock + limits in `create_booking` (`TOO_MANY_PENDING`, `RATE_LIMITED`) |
| salon creation                | max 5 salons per user in `create_salon`                                                      |
| uploads                       | bucket size/MIME limits; per-user count limits in `media` inserts (Phase 4)                  |
| server actions                | Zod validation; failures return field errors, never stack traces                             |

## 8. Privacy (Morocco Law 09-08)

Design measures:

- **Minimisation:** salons see only what the customer shares at booking (contact snapshot in `client_salon_profiles`), never the customer's full profile.
- **Purpose and consent:** customer photos are private by default. Publishing to a salon portfolio requires an explicit, revocable consent record.
- **Retention:** booking reference photos are deleted 180 days after the appointment (proposed; Phase 4 job).
- **Rights:** account deletion cascades personal data and anonymises bookings (salon keeps the appointment record without identity); data export on request (Phase 6).
- **Hosting:** Supabase region in the EU (proposed `eu-west-3`, Paris). Cross-border transfer and CNDP declaration/authorisation must be reviewed by a qualified person before production (decision D13).

**No legal compliance is claimed.** These are engineering measures to support a legal review.

## 9. Tests

Database privilege audit and RLS tests (`DB-SCH-01…09`), real-session API tests (`SEC-01…10`) and route-level E2E (`SEC-E2E-*`) are listed in [../testing/test-plan.md](../testing/test-plan.md). Each role is tested with a **real authenticated Supabase session**, not with mocked claims.
