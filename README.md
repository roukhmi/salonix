# Salonix

Marketplace and salon management platform for hair and beauty salons in Morocco: customers discover salons and book appointments; salons manage staff, services, schedules and customers. Arabic (RTL), French and English. Free at launch: no payments are processed by Salonix.

**Status:** Phase 1 merged; Phase 2 (booking engine) built and tested — awaiting review. See the [roadmap](docs/roadmap.md) and the test reports for [Phase 1](docs/testing/reports/phase-1.md) and [Phase 2](docs/testing/reports/phase-2.md).

## Stack

Next.js 16 (Netlify) · Supabase (Postgres, Auth, Storage, Realtime, Edge Functions) · Tailwind CSS 4 + shadcn/ui · Zod + React Hook Form · next-intl · Expo (Phase 5) · Vitest · pgTAP · Playwright · GitHub Actions · npm workspaces.

## Getting started

Requirements: Node 22.12+, npm 10, Docker Desktop (only for the local database).

```bash
npm install
npm run check        # format, lint, typecheck, unit tests
npm run dev          # web app on http://localhost:3000
```

The local database runs in Docker through the Supabase CLI. Start it only when you need it and stop it afterwards — on this laptop Docker must not stay running:

```bash
npm run db:start     # Supabase stack + migrations
npm run db:stop      # then: docker desktop stop && wsl --shutdown
```

Database, integration and E2E suites run automatically in GitHub Actions on every push.

## Repository layout

| Path                  | What                                                      |
| --------------------- | --------------------------------------------------------- |
| `apps/web`            | Next.js marketplace, salon dashboard, admin               |
| `apps/mobile`         | Expo customer app (Phase 5)                               |
| `packages/validation` | shared Zod schemas                                        |
| `packages/domain`     | shared business logic (state machine mirror, time, money) |
| `packages/types`      | generated database types                                  |
| `packages/config`     | TypeScript and ESLint presets                             |
| `supabase`            | migrations, RLS, functions, pgTAP tests, auth templates   |
| `tests/integration`   | real-database integration tests                           |
| `docs`                | architecture, database, security, testing, CI/CD          |

## Documentation

- [Phase 0 audit](docs/phase-0-audit.md)
- [Architecture](docs/architecture/overview.md)
- [Database ERD](docs/database/erd.md) · [Booking engine](docs/database/booking-engine.md) · [Phase 2 contracts](docs/database/phase-2-contracts.md)
- [Security & RLS matrix](docs/security/rls-matrix.md)
- [Test plan & E2E matrix](docs/testing/test-plan.md)
- [CI/CD](docs/devops/ci-cd.md)
- [Roadmap & agents](docs/roadmap.md)
- [Decisions & risks](docs/decisions.md)
- [Rules for contributors and agents](AGENTS.md)
