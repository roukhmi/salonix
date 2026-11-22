# Salonix — System architecture

Salonix connects customers with hair and beauty salons across Morocco: a public marketplace, a private salon dashboard, customer mobile apps and a platform admin. It is free at launch: no payments, plans or commissions are implemented (payment happens directly at the salon).

## 1. System diagram

```mermaid
flowchart LR
  subgraph Clients
    W["Web browser<br/>(Next.js app)"]
    M["Mobile app<br/>(Expo / React Native, Phase 5)"]
  end
  subgraph Netlify
    PX["proxy.ts (edge)<br/>locale routing + session refresh"]
    NX["Next.js server<br/>RSC · server actions · route handlers"]
  end
  subgraph Supabase
    AU[Auth]
    PR[PostgREST API]
    DB[("PostgreSQL<br/>RLS · constraints · booking RPCs")]
    ST["Storage<br/>salon-public · private-media"]
    RT[Realtime]
    EF["Edge Functions<br/>notification delivery"]
    CR["pg_cron<br/>expiry · reminders"]
  end
  MAIL["Email provider (SMTP)"]

  W --> PX --> NX
  NX --> AU
  NX --> PR
  NX --> ST
  M --> AU
  M --> PR
  M --> ST
  M --> RT
  W -. live calendar .-> RT
  PR --> DB
  CR --> DB
  DB -- "outbox rows" --> EF --> MAIL
```

## 2. Architectural decisions

| ID    | Decision                                                                                                                                                                                                                               | Why                                                                                                                                                                                          |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AD-01 | Rules that must hold under concurrency (booking creation, state transitions, availability) live in PostgreSQL functions called through RPC. Clients never insert or update bookings directly.                                          | Web and mobile get identical rules; transactions and constraints sit next to the data.                                                                                                       |
| AD-02 | Every write crossing a trust boundary is either an RLS-protected table operation restricted by **column grants**, or a `SECURITY DEFINER` RPC that derives identity from `auth.uid()` and never trusts client ids, prices or statuses. | Defence in depth: RLS (rows) + grants (columns) + RPC validation (business rules).                                                                                                           |
| AD-03 | The web app uses `@supabase/ssr` cookie sessions; server code calls Supabase **as the user** (RLS applies). The secret/service key is used only in trusted jobs (Edge Functions, CI test setup), never in the Next.js request path.    | A compromised page or action cannot bypass RLS.                                                                                                                                              |
| AD-04 | Internal packages are TypeScript source packages consumed directly (`transpilePackages` in Next, Metro in Expo). No package build step.                                                                                                | Fewer moving parts; one source of truth for schemas and domain logic.                                                                                                                        |
| AD-05 | i18n with next-intl, locale-prefixed routes (`/ar`, `/fr`, `/en`); `<html lang dir>` per locale; Tailwind logical utilities only.                                                                                                      | Arabic RTL is first-class, not an afterthought.                                                                                                                                              |
| AD-06 | Instants are `timestamptz` (UTC). Salon schedules are local wall-clock times plus an IANA timezone (default `Africa/Casablanca`). Authoritative conversions happen in Postgres (tzdata); the UI formats with `Intl`.                   | Morocco's legal time changes by decree (UTC+1 with Ramadan switches 2018–2026; permanent UTC+0 since 20 Sep 2026, tz database 2026c). Wall-clock schedules must survive every offset change. |
| AD-07 | Every booking is pinned to exactly one **scheduling resource** (`staff` row). Salons without named staff still get resources ("Chair 1…N").                                                                                            | One exclusion constraint prevents every double booking, including "any staff" and staff-less salons.                                                                                         |
| AD-08 | Notifications use a transactional outbox: rows written in the same transaction as the state change, delivered asynchronously by an idempotent Edge Function with retries.                                                              | No lost or phantom notifications when a transaction rolls back.                                                                                                                              |
| AD-09 | Monetisation-ready but inactive: no payment tables, routes or UI. A future `plans` / `subscriptions` module can attach to `salons` without touching the booking engine.                                                                | Free launch now; clean extension point later.                                                                                                                                                |
| AD-10 | The mobile app talks to Supabase directly with the same RPCs; it does not depend on the Next.js server.                                                                                                                                | Web outages or redeploys don't break mobile; one API surface.                                                                                                                                |

## 3. Monorepo structure and ownership

```text
salonix/
├── apps/
│   ├── web/                 Next.js 16 app (Netlify)                    owner: Web agent
│   └── mobile/              Expo app (Phase 5)                          owner: Mobile agent
├── packages/
│   ├── config/              tsconfig + ESLint presets                   owner: Lead
│   ├── validation/          Zod schemas shared by web/mobile/server     owner: Lead
│   ├── domain/              pure logic: state machine mirror, time, money owner: Lead
│   ├── types/               generated Supabase types (npm run db:types)    owner: Backend agent
│   └── api/                 typed data-access helpers (Phase 2+)        owner: Backend agent
├── supabase/
│   ├── config.toml          local stack + auth settings
│   ├── migrations/          forward-only SQL migrations
│   ├── functions/           Edge Functions (Phase 2+)
│   ├── templates/           auth email templates (ar/fr/en)
│   ├── tests/database/      pgTAP tests
│   └── seed.sql             DEV-ONLY fixtures (never pushed to cloud)
├── tests/
│   └── integration/         Vitest against a real local Supabase         owner: Backend agent (+QA)
├── docs/                    architecture, database, security, testing   owner: Lead
├── scripts/                 repo tooling                                 owner: Lead / DevOps
└── .github/workflows/       CI                                           owner: Lead / DevOps
```

Differences from the suggested layout, and why:

- `packages/api` is created in Phase 2, when there are queries worth sharing; Phase 1 only needs `types` and `validation`.
- `tests/integration` is top-level because it exercises the database and RLS, not one app.
- No `salon_branches` table in v1: each physical location is its own salon (tenant) under the same owner (decision D7).

## 4. Technology stack

| Concern              | Choice                                                                                    |
| -------------------- | ----------------------------------------------------------------------------------------- |
| Web                  | Next.js 16.4.6 (App Router) + React 19 + TypeScript 5.9                                   |
| Styling / components | Tailwind CSS 4 + shadcn/ui (copied components)                                            |
| Forms / validation   | React Hook Form + Zod 4 (`@salonix/validation`)                                           |
| i18n                 | next-intl 4 (web), i18next + expo-localization (mobile)                                   |
| Backend              | Supabase: Postgres, Auth, Storage, Realtime, Edge Functions, pg_cron                      |
| Hosting              | Netlify (OpenNext-based Next.js runtime)                                                  |
| Mobile               | Expo (SDK 58) + Expo Router (Phase 5)                                                     |
| Tests                | Vitest (unit + integration), pgTAP (database), Playwright (web E2E), Maestro (mobile E2E) |
| CI                   | GitHub Actions in `roukhmi/salonix`                                                       |
| Package manager      | npm workspaces (npm 10)                                                                   |

## 5. Request flows

- **Page render:** browser → `proxy.ts` (locale + session cookie refresh) → React Server Component → Supabase server client with the user's JWT → PostgREST → RLS.
- **Web mutation:** form (React Hook Form + Zod) → server action → Zod re-validation → table operation or RPC as the user → typed result → `revalidatePath`/redirect.
- **Mobile mutation:** screen → Zod → supabase-js RPC with the user's JWT.
- **Booking:** `create_booking` RPC (one transaction) → exclusion constraint arbitrates races → booking + history + outbox rows commit together → Edge Function delivers email/push.

## 6. Environments

| Environment | Web                                     | Supabase                                        | Data                                        |
| ----------- | --------------------------------------- | ----------------------------------------------- | ------------------------------------------- |
| Local       | `npm run dev` (localhost:3000)          | CLI stack in Docker, started on demand          | migrations + `seed.sql` (DEV fixtures)      |
| CI          | `next start` in the runner              | CLI stack in the runner                         | migrations; tests create their own data     |
| Staging     | Netlify deploy previews + `main` deploy | `salonix-staging` project (D2)                  | migrations; synthetic `e2e+…` accounts      |
| Production  | Netlify production (D4)                 | `salonix-prod` project (Phase 8, your approval) | real data only; destructive tests forbidden |

Environment variables (names only; values live in `.env.local`, GitHub Secrets or Netlify):

| Name                                            | Where                                | Secret? |
| ----------------------------------------------- | ------------------------------------ | ------- |
| `NEXT_PUBLIC_SUPABASE_URL`                      | web, mobile                          | no      |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`          | web, mobile (anon/publishable key)   | no      |
| `NEXT_PUBLIC_SITE_URL`                          | web (absolute links, auth redirects) | no      |
| `SUPABASE_SECRET_KEY`                           | CI test helpers, Edge Functions only | **yes** |
| `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` | CI migration deploys (Phase 2+)      | **yes** |
| `SMTP_*`                                        | Supabase Auth SMTP, Edge Functions   | **yes** |

## 7. Conventions (summary — [AGENTS.md](../../AGENTS.md) holds the binding rules)

- **i18n:** no hard-coded UI text; messages in `apps/web/messages/{ar,fr,en}.json`; validation errors are message keys from `@salonix/validation`.
- **RTL:** logical utilities (`ms-* me-* ps-* pe-* start-* end-* text-start`); never `ml-/mr-/pl-/pr-/left-/right-` for layout; directional icons flip with `rtl:`.
- **Database:** snake_case; Postgres enums for closed sets; RLS on every table; explicit grants; RLS helpers in schema `private`; RPCs named `verb_noun`.
- **Money:** integer minor units (centimes) + `currency` (default `MAD`); displayed as "150 DH" (fr/en) or "150 درهم" (ar).
- **Phone:** stored in E.164 (`+212XXXXXXXXX`).
- **Weekdays:** ISO numbering, 1 = Monday … 7 = Sunday.
