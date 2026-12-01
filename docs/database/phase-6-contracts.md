# Phase 6 contracts — administration and moderation

Migration: `supabase/migrations/20261201100000_phase6_admin.sql`. Tests: `supabase/tests/database/31_phase6_admin.test.sql` (SEC-06, DB-ADM-01) and `apps/web/tests/e2e/admin.spec.ts` (SEC-E2E-03, ADM-\*).

## 1. Roles

| Role      | Source                              | Can                                                                                                                       |
| --------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| admin     | `platform_roles.role = 'admin'`     | everything below, plus salon suspension/verification, platform roles, user list, reference data (existing RLS), audit log |
| moderator | `platform_roles.role = 'moderator'` | read every review and report, `moderate_review`, `resolve_report`, `admin_platform_stats`                                 |
| user      | any verified, non-anonymous account | `report_content`, read own reports                                                                                        |

Helpers: `private.is_platform_admin()` (admin), `private.is_platform_staff()` (admin or moderator). The first admin is granted by SQL runbook (`insert into public.platform_roles (user_id, role) values ('<uuid>', 'admin');`), later roles through `admin_set_platform_role`. An admin never changes their own role.

## 2. `content_reports`

`id`, `reporter_id`, `target_type report_target` (`salon` · `review` · `user` · `media`), `target_id`, `reason` (`spam` · `inappropriate` · `fake` · `harassment` · `other`), `details` (≤ 1000), `status report_status` (`open` · `reviewing` · `resolved` · `dismissed`), `resolution_note` (≤ 500), `resolved_by`, `resolved_at` (set iff resolved/dismissed), `created_at`, `updated_at`.

RLS: select own or staff; no direct insert/update/delete (grant `SELECT` only). One open report per reporter and target (partial unique index).

## 3. RPCs

All `security definer`, `search_path = ''`, `EXECUTE` to `authenticated` only, and every write appends to `audit_logs`.

| RPC                                                        | Who   | Errors (in order)                                                                                                   | Audit action                                      |
| ---------------------------------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `report_content(target_type, target_id, reason, details?)` | user  | `NOT_AUTHORIZED` → `INVALID_REASON` → `NOT_FOUND` (target not visible) → `RATE_LIMITED` (10/h) → `ALREADY_REPORTED` | —                                                 |
| `resolve_report(report_id, status, note?)`                 | staff | `NOT_AUTHORIZED` → `INVALID_REASON` (note > 500) → `NOT_FOUND` → `INVALID_TRANSITION` (closed, `open`, same)        | `content_report.<status>`                         |
| `moderate_review(review_id, status, reason?)`              | staff | `NOT_AUTHORIZED` → `INVALID_REASON` → `NOT_FOUND` → `INVALID_TRANSITION` (same status)                              | `review.<status>`                                 |
| `admin_set_salon_suspended(salon_id, suspended, reason?)`  | admin | `NOT_AUTHORIZED` → `NOT_FOUND` → `INVALID_REASON` (suspending without reason) → `INVALID_TRANSITION`                | `salon.suspended` / `salon.unsuspended`           |
| `admin_set_salon_verified(salon_id, verified)`             | admin | `NOT_AUTHORIZED` → `NOT_FOUND` → `INVALID_TRANSITION`                                                               | `salon.verified` / `salon.unverified`             |
| `admin_set_platform_role(user_id, role \| null)`           | admin | `NOT_AUTHORIZED` → `CANNOT_CHANGE_OWN_ROLE` → `NOT_FOUND` → `INVALID_TRANSITION`                                    | `platform_role.granted` / `platform_role.revoked` |
| `admin_list_users(query?, limit = 50 (1–100), offset = 0)` | admin | `NOT_AUTHORIZED` → `INVALID_FILTER` (query not 2–100 chars)                                                         | —                                                 |
| `admin_platform_stats()` → jsonb                           | staff | `NOT_AUTHORIZED`                                                                                                    | —                                                 |

Lifting a suspension returns the salon to `published` when it had been published (`published_at` set), otherwise to `draft`. Hiding a review updates the salon rating through the existing trigger. `admin_platform_stats` keys: `users`, `salons_published`, `salons_draft`, `salons_suspended`, `bookings_30d`, `reviews_published`, `reviews_flagged`, `reports_open`.

## 4. Web

`/[locale]/admin/*` is rendered only for platform staff (server check of `platform_roles` through the user's session; others get a 404). Admin-only sections (salons, users) also check the role on the server; every action re-validates on the server and the RPC enforces the role again.
