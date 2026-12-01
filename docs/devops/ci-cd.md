# CI/CD plan

## 1. Branches

| Branch                               | Purpose                                                    | Deploys to                                                |
| ------------------------------------ | ---------------------------------------------------------- | --------------------------------------------------------- |
| `phase-N/<topic>`, `feat/…`, `fix/…` | work branches, one PR each                                 | Netlify deploy preview (staging Supabase) once D3 is done |
| `main`                               | integrated, reviewed work                                  | Netlify branch deploy = staging                           |
| `production`                         | promoted from `main` by PR after staging verification (D4) | Netlify production, only after your approval              |

Merges go through pull requests with green checks. On a private repo under the current plan this is a **process rule**: GitHub cannot enforce it without Pro or a public repo (D1).

## 2. Workflows

### `ci.yml` — every push (Phase 1)

```text
push ─┬─ quality ── install → format:check → lint → typecheck → unit tests → build (web)
      └─ database ─ install → supabase start (minimal services) → db reset (migrations + seed)
                    → pgTAP → generated-types drift check → integration tests (real sessions)
                    → Playwright E2E against next start → upload report/traces on failure
```

- `concurrency: ci-${{ github.ref }}` cancels superseded runs to save minutes.
- No secrets needed: the local Supabase stack in the runner uses its own development keys, exported by `scripts/supabase-env.mjs`.
- Artifacts on failure: Playwright HTML report, traces, screenshots, Supabase logs.

### `staging-e2e.yml` — Phase 7

Triggered by a successful Netlify deployment status for a deploy preview. Runs the critical Playwright suite (auth, booking, tenant isolation, RTL, responsive) against the preview URL with staging test accounts (secrets: `STAGING_E2E_*`).

### Staging migrations — Supabase GitHub integration

The Supabase project is linked to this repository (Supabase dashboard → Integrations → GitHub): migrations in `supabase/migrations` are applied by the integration when `main` changes. No GitHub workflow pushes staging migrations, so there is a single deployment path per environment.

### `db-deploy-production.yml` — Phase 8

Manual, only from `production`, needs a typed confirmation input, runs a dry-run first. Never triggered automatically. Production secrets are separate from staging secrets.

## 3. Web hosting: Vercel

The web app runs on Vercel (project `salonix`, public production domain **https://salonix-ma.vercel.app**). Netlify was used first; it was replaced because its free plan forces a "Powered by Netlify" badge.

| Setting           | Value                                                                                                                                               |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Repository        | `roukhmi/salonix` through the Vercel GitHub app (private repo: the app must have access to it)                                                      |
| Root directory    | `apps/web` (npm workspaces are installed from the repository root lockfile)                                                                         |
| Framework         | Next.js (detected)                                                                                                                                  |
| Production branch | `main`: every merge deploys to production                                                                                                           |
| Previews          | every pull request gets a preview URL (behind Vercel login by default)                                                                              |
| Env vars          | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SITE_URL` (= the production domain); never the Supabase secret key |

After each production deployment, `staging-e2e.yml` runs the database-independent Playwright suite against the public domain. Supabase Auth: site URL = the production domain; redirect allow-list = the production domain and the project's preview domains.

## 4. Supabase environments

| Environment | Project                  | Migrations applied by                         | Auth email                       |
| ----------- | ------------------------ | --------------------------------------------- | -------------------------------- |
| Local / CI  | CLI Docker stack         | `supabase db reset`                           | Mailpit (local inbox)            |
| Staging     | `salonix-staging` (D2)   | Supabase GitHub integration (on `main`)       | SMTP provider (D10), test domain |
| Production  | `salonix-prod` (Phase 8) | `db-deploy-production.yml` (manual, approved) | SMTP provider, real domain       |

Per environment: auth site URL and redirect allow-list including `<site>/auth/confirm` (preview wildcard `https://*--salonix.netlify.app/**` for staging), email templates from `supabase/templates`, SMTP, phone/SMS autoconfirm **off** (keeps duplicate sign-ups neutral), pg_cron jobs. After the first migration push to staging or production, run `DB-TZ-01` and `DB-SCH-02` against that database (tz data and default privileges can differ from the local image).

CI starts a reduced stack (`npm run db:start:ci`: database, Auth, REST, Storage, Edge Runtime and Mailpit; no Studio, imgproxy, Realtime, analytics, pooler or postgres-meta) and redacts the keys printed by `supabase start`. Storage and the Edge Runtime joined in Phase 2 for bucket policies and notification e-mails. Integration tests create `int+…@salonix.test` users (some with admin rights): never run them against a shared environment.

## 5. Migration workflow

1. `npx supabase migration new <name>`; write forward-only SQL.
2. Local or CI: `db reset` → pgTAP → integration → E2E.
3. PR review → merge to `main`.
4. Manual staging push (dry-run first) → staging E2E.
5. Production push only after your approval (Phase 8), after a backup.

Destructive changes (drop/rename) use expand → migrate → contract across releases. Production is never reset.

## 6. Secrets inventory (names only)

| Secret                                                                                     | Store                                     | Used by                    |
| ------------------------------------------------------------------------------------------ | ----------------------------------------- | -------------------------- |
| `SUPABASE_ACCESS_TOKEN`                                                                    | GitHub Actions secrets                    | migration deploy workflows |
| `STAGING_PROJECT_REF`, `STAGING_DB_PASSWORD`                                               | GitHub Actions secrets                    | staging deploy             |
| `PROD_PROJECT_REF`, `PROD_DB_PASSWORD`                                                     | GitHub Actions secrets (separate)         | production deploy          |
| `STAGING_E2E_*`                                                                            | GitHub Actions secrets                    | staging E2E accounts       |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SITE_URL` | Netlify env (per context)                 | web build/runtime          |
| SMTP credentials                                                                           | Supabase dashboard, Edge Function secrets | auth emails, notifications |

## 7. Release, rollback, monitoring

- **Release:** PR `main → production` with the staging report attached → your approval → merge → Netlify production deploy → manual production migration (if any) → smoke checks.
- **Rollback:** Netlify instant rollback to the previous deploy; database fixes are forward migrations; restore from backup only for data loss (daily backups and PITR need a paid Supabase plan — D2).
- **Monitoring:** Netlify function/edge logs, Supabase logs and advisors (security/performance), uptime check on the homepage and an RPC health query. Error tracking (e.g. Sentry free tier) is proposed for Phase 8.
