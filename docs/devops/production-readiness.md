# Production readiness (Phase 8)

Nothing in this document is executed without your explicit approval. Production is a separate Supabase project and Netlify production context; staging data never moves to production.

## 1. Go / no-go checklist

| #   | Item                                                                                                      | Owner | Status |
| --- | --------------------------------------------------------------------------------------------------------- | ----- | ------ |
| 1   | CI green on `main` (quality, pgTAP, integration, E2E) and staging E2E green on the release commit         | lead  | —      |
| 2   | Security review findings SR-01…06 closed or accepted in writing (`docs/security/phase-6-review.md`)       | you   | —      |
| 3   | Brand/domain checked (D12) and production domain on Netlify with HTTPS                                    | you   | —      |
| 4   | Supabase production project on the Pro plan (daily backups, PITR optional, no pausing — D2)               | you   | —      |
| 5   | SMTP provider verified for the production domain (SPF, DKIM, DMARC) and auth templates uploaded           | you   | —      |
| 6   | Auth: site URL and redirect allow-list = production domain only; email confirmation on; MFA on for admins | you   | —      |
| 7   | Supabase security and performance advisors: no ERROR, every WARN reviewed                                 | lead  | —      |
| 8   | First platform admin granted by SQL runbook (§4) and recorded in the audit log                            | you   | —      |
| 9   | UAT script (§6) passed in ar, fr and en on phone and desktop                                              | you   | —      |
| 10  | Rollback rehearsed on staging (§5)                                                                        | lead  | —      |

## 2. Environments and configuration

| Setting                                                            | Where                                     | Production value                                             |
| ------------------------------------------------------------------ | ----------------------------------------- | ------------------------------------------------------------ |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Netlify → production context              | production project URL and publishable key                   |
| `NEXT_PUBLIC_SITE_URL`                                             | Netlify → production context              | `https://<domain>`                                           |
| `SUPABASE_ACCESS_TOKEN`, `PROD_PROJECT_REF`, `PROD_DB_PASSWORD`    | GitHub → environment `production` secrets | separate from staging; required reviewers on the environment |
| `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`        | EAS build profile `production`            | production values (the app refuses to build without them)    |
| Edge Function secrets (e-mail provider key)                        | Supabase dashboard                        | production key                                               |

The secret/service-role key is never added to Netlify, the mobile app or the repository.

## 3. Deployment procedure

1. Merge `main → production` by pull request with the staging report attached; you approve.
2. Netlify builds the `production` branch and publishes it (atomic deploy).
3. If the release contains migrations: take a manual backup (Supabase dashboard → Database → Backups), then run **Deploy database (production)** with the confirmation text. Review the dry-run output before the push step runs.
4. Smoke checks (10 min): home and search in ar/fr/en, sign-in, a test booking on the internal test salon, admin overview loads, security headers (`SEC-HDR-01` against the production URL with `E2E_BASE_URL`).

Migrations are forward-only and backward-compatible with the previous web release (expand → migrate → contract), so the web and database deploys may happen in either order.

## 4. First admin (runbook)

Run once in the production SQL editor, then sign out and in again:

```sql
insert into public.platform_roles (user_id, role)
select id, 'admin' from auth.users where email = '<owner e-mail>';
```

Later roles are granted in the app (`/admin/users`), which audits every change.

## 5. Backup, recovery and rollback

| Situation                    | Action                                                                                           | Target time                              |
| ---------------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------- |
| Bad web release              | Netlify → Deploys → previous deploy → **Publish deploy** (instant rollback)                      | < 5 min                                  |
| Bad migration (no data loss) | Forward fix migration through the normal pipeline; the web rollback above if needed              | < 1 h                                    |
| Data loss or corruption      | Restore the latest daily backup (Pro) or PITR to a new project, verify, then switch the env vars | < 4 h (RPO ≤ 24 h, or minutes with PITR) |
| Leaked key                   | Rotate the key in Supabase, update Netlify/EAS/GitHub secrets, redeploy                          | < 1 h                                    |

Rehearse the web rollback and a backup restore on staging before launch.

## 6. UAT script (each locale, phone + desktop)

Customer: search by city and service → salon page → book (automatic and manual salon) → receive e-mail → cancel before cutoff → leave a review after completion → favorite → report a review. Salon: create salon → services, staff, hours → publish → approve/reject a request → walk-in → mark completed/no-show → reply to a review. Admin/moderator: overview → hide a review → resolve a report → suspend and lift a salon → grant and revoke a moderator → audit log shows each action. Check RTL layout in Arabic and keyboard-only navigation on the booking flow.

## 7. Monitoring

- Uptime check (e.g. a free uptime monitor) on `/fr` and on a cheap public RPC every 5 minutes, alerting by e-mail.
- Netlify function and edge logs; Supabase logs (API, Auth, Postgres) and advisors weekly.
- Error tracking (Sentry free tier) for the web app and the mobile app, with PII scrubbing; source maps uploaded at build.
- Weekly review of `audit_logs` for platform-role changes and salon suspensions.
