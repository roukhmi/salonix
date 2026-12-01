# Phase 6 security review

Scope: database (RLS, grants, RPCs), web app (auth, server actions, headers), mobile client, CI/CD. Date: 2026-12-01. Evidence: pgTAP suites in `supabase/tests/database/` (run in CI on every push), web E2E, and the checks below.

## 1. Verified controls

| Area               | Control                                                                                                                                                            | Evidence                                     |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------- |
| Tenancy            | RLS enabled on every `public` table; the list is pinned                                                                                                            | DB-SCH-01 (`01_rls_enabled`)                 |
| Privileges         | Exact table, column, function and service-role grants for `anon`/`authenticated`                                                                                   | DB-SCH-02 (`02_privileges`)                  |
| Definer functions  | Every function sets `search_path = ''`; private helpers not executable by API roles                                                                                | DB-SCH-02                                    |
| Admin / moderation | Role checked in the layout (404), in the server action (input re-validated with Zod), and again in the RPC (`private.is_platform_admin()` / `is_platform_staff()`) | SEC-06, DB-ADM-01, SEC-E2E-03                |
| Lockout            | An admin cannot change their own role                                                                                                                              | DB-ADM-01                                    |
| Audit              | Every admin/moderation write appends to `audit_logs`; the table rejects update/delete/truncate for every role                                                      | DB-ADM-01, `audit_logs` triggers             |
| Abuse              | `report_content`: visible targets only, 10 reports/hour/user, one open report per target                                                                           | DB-ADM-01, ADM-03                            |
| Secrets            | No service/secret key in `apps/web` or `apps/mobile`; Netlify gets publishable values only                                                                         | `grep` of both apps; `apps/web/netlify.toml` |
| Redirects          | `next`/`returnTo` go through `safeNextPath` (same-origin, locale-prefixed, no auth pages)                                                                          | unit tests of `safe-redirect`                |
| Uploads            | 5 MB and JPEG/PNG/WebP checked on the server and by bucket policy; 6 MB request cap                                                                                | MED-01…03                                    |
| Headers            | CSP (new), `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy`, `COOP`, `Permissions-Policy`, HSTS in production, no `X-Powered-By`    | `apps/web/next.config.ts`                    |
| XSS sinks          | No `dangerouslySetInnerHTML` in the web app; user text is rendered by React                                                                                        | `grep`                                       |

## 2. Changes made in this review

- **Content-Security-Policy** added (static, without nonces; see the comment in `next.config.ts`). It allows only the app's own origin plus the Supabase project for images and connections, blocks plugins, `<base>` changes, foreign form targets and framing, and upgrades insecure requests when Supabase is served over HTTPS.

## 3. Findings and follow-ups

| ID    | Severity | Finding                                                                                                             | Recommendation                                                                                      | Phase |
| ----- | -------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ----- |
| SR-01 | Medium   | CSP allows inline scripts (`'unsafe-inline'`), so it does not stop an injected inline script                        | Move to a nonce-based CSP or Next.js SRI once the performance cost of dynamic rendering is accepted | 8     |
| SR-02 | Medium   | `apps/mobile/src/lib/supabase.ts` falls back to `127.0.0.1` and the local development key when env vars are missing | **Fixed in Phase 7:** release builds fail without `EXPO_PUBLIC_SUPABASE_*`                          | 7     |
| SR-03 | Medium   | Platform admins sign in with a password only                                                                        | Enable Supabase MFA (TOTP) and require AAL2 in `requirePlatformRole`                                | 8     |
| SR-04 | Low      | Supabase security/performance advisors have not been run on a hosted project yet                                    | Run them on staging after the first migration push; fix every ERROR/WARN                            | 7     |
| SR-05 | Low      | Account deletion of a salon owner leaves the salon ownerless (R-15) and data export is not built                    | Transfer/archive owned salons before deletion; add a data-export request flow                       | 8     |
| SR-06 | Info     | Two deployment paths can apply migrations (Supabase GitHub integration and `db-deploy-staging.yml`)                 | Keep one path per environment to avoid racing deploys                                               | 7     |

No critical or high findings.
