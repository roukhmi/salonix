# Phase 0 — Repository and environment audit

Date: 2026-11-21 · Scope: local machine, GitHub, Netlify, Supabase, toolchain.

## 1. Repository audit

| Item                  | Finding                                                                                                                                                                                                                                                                                           |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Existing Salonix code | None. No local folder, no `roukhmi/salonix` repository. Greenfield — nothing to preserve or migrate.                                                                                                                                                                                              |
| New repository        | `C:\Users\ROUKHMI\salonix`, git branch `main`.                                                                                                                                                                                                                                                    |
| Reusable references   | `~/streaming-platform` (Tribuna): Next.js 16.4.6 + next-intl 4 + `proxy.ts`, live on Netlify — proven ESLint flat config, Vitest projects, Playwright-on-production-build setup. `~/suivi-compteurs`: Supabase `SECURITY DEFINER` RPC pattern. Used as references only; nothing copied wholesale. |
| Existing bugs / tests | Not applicable (no code yet).                                                                                                                                                                                                                                                                     |

## 2. GitHub — personal account verification

| Check                              | Result                                                                                                                                                                                                                                      |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CLI                                | gh 2.96.0                                                                                                                                                                                                                                   |
| Authenticated account              | `roukhmi` (Anas Roukhmi), `type: User` — a personal account                                                                                                                                                                                 |
| Token scopes                       | `repo`, `workflow`, `read:org`, `gist` (enough to create the repo and Actions workflows)                                                                                                                                                    |
| Organizations                      | Member of `DevOpsCrowdCa`. **Never used for Salonix.** The repo is created in the personal namespace (`gh repo create salonix`, no owner prefix) and verified with `gh repo view roukhmi/salonix --json owner`.                             |
| `roukhmi/salonix`                  | Did not exist before this audit                                                                                                                                                                                                             |
| Branch protection on private repos | Probe on the private `tribuna` repo: branch protection **and** rulesets return HTTP 403 "Upgrade to GitHub Pro or make this repository public". Required checks cannot be enforced on a private repo on the current plan → decision **D1**. |
| Actions minutes                    | Billing endpoint needs the `user` scope (not requested). Private repos consume the account's monthly Actions minutes — check GitHub → Settings → Billing.                                                                                   |

## 3. Netlify audit

| Check              | Result                                                                                                                                                                                              |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CLI / login        | `netlify-cli` not installed globally; no saved login on this machine. Linking a GitHub repo is an OAuth step in the Netlify UI → done by you (decision **D3**).                                     |
| Next.js runtime    | Netlify auto-installs `@netlify/plugin-nextjs` (latest 5.16.8). Compatibility evidence: Tribuna runs Next 16.4.6 + `proxy.ts` + next-intl on Netlify today.                                         |
| Runtime constraint | On Netlify, `proxy.ts` runs at the edge: no Node-only APIs and no database drivers in the proxy. Supabase session refresh (HTTP/fetch based) is fine there.                                         |
| Monorepo           | `apps/web/netlify.toml` targets an npm workspaces monorepo (package directory `apps/web`). **Status: configured, not yet verified on Netlify** — verification is the first deploy preview after D3. |

## 4. Supabase audit

| Check             | Result                                                                                                                                                                                                                                                                                 |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CLI               | Not installed globally; pinned as a repo devDependency (`supabase@3.2.0`) and run through npm (`npx supabase`).                                                                                                                                                                        |
| Cloud login       | Not logged in on this machine → cloud projects cannot be listed from here.                                                                                                                                                                                                             |
| Existing projects | From earlier project notes: Tribuna (eu-west-3 Paris) and Suivi Engin OCP. To my knowledge the Free plan allows 2 active free projects in organizations you own → a Salonix staging project probably needs a free slot or a paid plan → decision **D2** (please check your dashboard). |
| Local stack       | Supabase CLI runs Postgres/Auth/Storage/Mailpit in Docker (Docker 28.5.1 installed). Docker is never left running and never runs during builds on this laptop → database suites run in GitHub Actions; locally only on demand, then `docker desktop stop` and `wsl --shutdown`.        |

## 5. Toolchain

| Tool              | Version / state          | Used for                                                                 |
| ----------------- | ------------------------ | ------------------------------------------------------------------------ |
| Node.js           | 22.23.4                  | everything (`engines >=22.12`)                                           |
| npm               | 10.9.9                   | workspaces (pnpm 12.18.0 was used first, dropped on 2026-11-22: see D15) |
| git               | 2.51.0 (Anas Roukhmi)    | version control                                                          |
| Docker Desktop    | 28.5.1                   | local Supabase stack — on demand only                                    |
| Java              | OpenJDK 25               | Maestro (Phase 5)                                                        |
| Android SDK / adb | **not installed**        | Android emulator E2E (Phase 5)                                           |
| macOS / Xcode     | **not available**        | iOS simulator E2E impossible on this machine (decision D9)               |
| Deno              | not installed (optional) | Edge Functions run in the CLI's edge-runtime container                   |

Pinned versions (checked on npm 2026-11-21): next 16.4.6 · react 19.3.1 · next-intl 4.15.3 · @supabase/supabase-js 2.119.2 · @supabase/ssr 0.12.7 · supabase CLI 3.2.0 · zod 4.6.7 · react-hook-form 7.92.0 · @hookform/resolvers 7.0.8 · tailwindcss 4.3.5 · vitest 5.1.1 · @playwright/test 1.65.1 · typescript **5.9.3** (not 7.x: typescript-eslint 8.73 supports `<6.1`) · eslint **9.39.5** (eslint-config-next 16.4.6) · prettier 3.10.1 · expo 58 (Phase 5).

## 6. Risks identified during the audit

1. Organization membership → risk of creating the repo in `DevOpsCrowdCa` by mistake. Mitigated by the explicit personal namespace + post-creation owner check.
2. No enforceable branch protection on a private repo (current plan) → unreviewed pushes to `main` are technically possible. Process control now; D1 for a real fix.
3. Supabase free-project limit and inactivity pausing → staging availability (D2).
4. Heavy local tooling (Docker, Android emulator) on this laptop → CI-first strategy for database, E2E and mobile suites.
5. Netlify adapter behaviour for an npm workspaces monorepo is unverified until the first deploy preview (D3).
6. **Morocco's legal time changed on 20 September 2026**: back to permanent UTC+0 (decree 2.26.530), added to the IANA tz database in release 2026c. Found because the first time-zone unit test assumed the old UTC+1/Ramadan rule. Local Node 22.23.4 ships tz data 2026e (correct). The Supabase Postgres image's tz data is unverified until test `DB-TZ-01` runs in CI. Outdated tz data would shift every appointment by one hour (R-03).
7. ESLint 9 is marked unsupported upstream, but ESLint 10 breaks `eslint-config-next` 16.4.6's plugins → pinned to 9.39.5 (R-14).

Full register and decisions: [decisions.md](decisions.md).
