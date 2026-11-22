# Rules for coding agents (and humans)

Read before changing anything: [architecture](docs/architecture/overview.md) · [ERD](docs/database/erd.md) · [booking engine](docs/database/booking-engine.md) · [RLS matrix](docs/security/rls-matrix.md) · [test plan](docs/testing/test-plan.md) · [decisions](docs/decisions.md).

## Ownership

| Path                                                                                                                                              | Owner         |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| `docs/`, root config files, `packages/config`, `packages/validation`, `packages/domain`, `.github/`                                               | Lead          |
| `supabase/`, `tests/integration/`, `packages/types`, `packages/api`, `scripts/supabase-env.mjs`, root `db:*`/`test:db`/`test:integration` scripts | Backend agent |
| `apps/web/`                                                                                                                                       | Web agent     |
| `apps/mobile/`                                                                                                                                    | Mobile agent  |

Do not edit files you don't own. If you need a change elsewhere (a new shared schema, a root script), say so in your report and the lead makes it.

## Git

- One branch per task, merged into `main` through a pull request with green CI. Never force-push `main`. Never rewrite shared history.
- Conventional commit messages: `feat(web): …`, `feat(db): …`, `test(db): …`, `docs: …`, `chore: …`, `ci: …`.
- **No AI attribution anywhere:** no `Co-Authored-By: Claude …` trailer and no "Generated with Claude Code" line in commits or PR descriptions. Commits use the repository owner's configured git identity.
- Never commit secrets or `.env` files, and never print secret values in logs or reports.

## This machine

- **Docker blocks this laptop.** Never start Docker while an install, build or other heavy task runs. Database, integration and E2E suites run in GitHub Actions. If a local run is unavoidable: start, run the targeted suite, then immediately `npm run db:stop`, `docker desktop stop`, `wsl --shutdown`. Never leave Docker running.
- Bash heredocs containing backticks can fail to parse in this Windows environment: write files with the editor tools.
- npm workspaces only (npm 10, `package-lock.json`); never pnpm/yarn lockfiles. Run a workspace script with `npm run <script> -w <package>`. (pnpm 12 was dropped on 2026-11-22 after repeated install failures on this machine.)

## Code rules

- TypeScript strict. No `any` outside generated code.
- **i18n:** every visible string comes from next-intl messages; a new key is added to `ar`, `fr` and `en` together. Arabic is first-class.
- **RTL:** logical Tailwind utilities only (`ms-* me-* ps-* pe-* start-* end-* text-start text-end border-s border-e rounded-s rounded-e`). No `ml-/mr-/pl-/pr-/left-/right-/text-left/text-right` for layout; directional icons flip with `rtl:`.
- **Validation:** shared Zod schemas from `@salonix/validation`; error messages are `ValidationKey` codes translated by the UI. Re-validate on the server.
- **Supabase:** the web request path uses the user's session only (RLS applies). Never ship the secret/service key to a browser, app or Next.js route. Every new table gets RLS, explicit grants and a test. `security definer` functions set `search_path = ''` and get explicit `execute` grants.
- Never trust client-supplied user ids, salon ids, roles, prices or statuses.
- No fake data in product paths: no hard-coded salons, reviews or statistics. Development fixtures live only in `supabase/seed.sql`, prefixed `[DEV]`.
- No buttons or links to features that don't exist yet.

## Tests

- Follow [the test plan](docs/testing/test-plan.md); spec titles start with the test ID (`AUTH-03 …`).
- Never skip, `.only`, weaken or delete a failing test to make CI green. Report `PASS` / `FAIL` / `BLOCKED` / `NOT RUN` honestly; `PASS` means it actually ran.

## Next.js 16

Next 16 has breaking changes compared with older versions. Before using a Next API, read the matching guide in `apps/web/node_modules/next/dist/docs/`. Request interception lives in `src/proxy.ts`, not `middleware.ts`.
