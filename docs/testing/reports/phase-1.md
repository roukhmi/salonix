# Phase 1 test report — foundation

Date: 2026-11-22 · Branch `phase-1/foundation` at `e0d5aac` · CI run [45006924347](https://github.com/roukhmi/salonix/actions/runs/45006924347): **success** (both jobs).

Environments:

- **CI:** GitHub Actions `ubuntu-latest`, Node 22, Supabase CLI 3.2.0 local stack (`supabase/postgres:17.12.0.000`, minimal services), Playwright 1.65.1 with Chromium.
- **Local:** Windows 11, Node 22.23.4, npm 10.9.9. Unit tests, production build, and the browser tests that need no database, run in the installed Microsoft Edge. No Docker.

## 1. Summary

| Suite                               | Tests                                    | Status  | Evidence                                         |
| ----------------------------------- | ---------------------------------------- | ------- | ------------------------------------------------ |
| Format, lint, typecheck, build      | all workspaces                           | PASS    | CI quality job                                   |
| Unit (Vitest)                       | 175 (validation 50 · domain 30 · web 95) | PASS    | CI quality job + local                           |
| Database (pgTAP)                    | 142 assertions in 10 files               | PASS    | CI database job                                  |
| Generated types drift check         | 1                                        | PASS    | CI database job                                  |
| Integration, real sessions (Vitest) | 29                                       | PASS    | CI database job                                  |
| Web E2E (Playwright, Chromium)      | 65                                       | PASS    | CI database job                                  |
| Netlify deploy preview / staging    | —                                        | NOT RUN | site not connected (D3), no staging project (D2) |

Rules applied: every `PASS` above ran in the named environment; nothing was skipped, marked `.only`, or weakened to get green. Two test fixes made checks _stricter_ (see §2, items 7–8).

## 2. Defects found during Phase 1 and their root causes

| #   | Found by              | Kind               | Root cause                                                                                                                           | Fix                                                                                                             |
| --- | --------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| 1   | U-DOM-02              | test assumption    | Morocco returned to permanent UTC+0 on 2026-09-20 (decree 2.26.530, tz database 2026c); the test assumed UTC+1 with Ramadan switches | expectations rewritten from tz data; guard fails on outdated tz data; DB-TZ-01 added (Postgres image has 2026c) |
| 2   | INT-01                | application config | with SMS autoconfirm on, Supabase Auth answered duplicate sign-ups with "User already registered" (account enumeration)              | `[auth.sms] enable_confirmations = true`; documented for cloud projects                                         |
| 3   | local lint/build      | application        | `safe-redirect.ts` regex contained raw U+2028/U+2029/NBSP characters (escapes decoded while writing) → unparseable                   | code-point check, no invisible characters                                                                       |
| 4   | A11Y-08               | application        | skip link combined `sr-only` with padding → a 40×24 px hit box while hidden; padding vanished when focused                           | padding and 44 px minimum only on focus                                                                         |
| 5   | typecheck             | application        | with the generated database types: `null` sent for an optional RPC argument; `title` prop clashing with the HTML attribute           | argument omitted; prop type fixed                                                                               |
| 6   | E2E load              | test               | JSON imports without `with { type: "json" }` under Playwright's native ESM                                                           | import attributes                                                                                               |
| 7   | A11Y-02               | test (too weak)    | controls de-duplicated by `tag#id`, so links without an id were never checked                                                        | unique key per control                                                                                          |
| 8   | AUTH-01, AUTH-06 (CI) | test               | any `sb-` cookie counted as a session, including the PKCE `…-auth-token-code-verifier` cookie set by sign-up                         | precise session-cookie match + behavioural check (account page redirects to sign-in)                            |
| 9   | installs              | environment        | pnpm 12 on this machine: blocked install scripts, half-linked `node_modules` after interruptions, automatic re-installs              | moved to npm workspaces (decision D15)                                                                          |

## 3. Results by test ID

### Unit

| ID        | Scenario                                                                      | Status |
| --------- | ----------------------------------------------------------------------------- | ------ |
| U-VAL-01  | Moroccan phone normalisation                                                  | PASS   |
| U-VAL-02  | Auth schemas (email, password 8–72 bytes, account type, locale)               | PASS   |
| U-VAL-03  | Profile and create-salon schemas                                              | PASS   |
| U-DOM-01  | Booking state machine mirror (every allowed/forbidden transition)             | PASS   |
| U-DOM-02  | Africa/Casablanca conversions incl. the 2026-09-20 change (25-hour day)       | PASS   |
| U-DOM-03  | Price display (DH / درهم, `fr-MA` grouping, Latin digits)                     | PASS   |
| U-I18N-01 | ar/fr/en catalogues identical, no empty strings, every validation key present | PASS   |

Also passing in the web unit suite: safe-redirect (open-redirect cases), `create_salon` error mapping, env validation, RTL class rules, auth helpers.

### Database (pgTAP)

| ID        | Scenario                                                              | Status |
| --------- | --------------------------------------------------------------------- | ------ |
| DB-SCH-01 | RLS enabled on every public table (17)                                | PASS   |
| DB-SCH-02 | Privilege audit (table, column, function grants) equals the matrix    | PASS   |
| DB-SCH-03 | 12 regions, 103 cities (22 featured), 6 salon + 19 service categories | PASS   |
| DB-SCH-04 | Sign-up trigger creates the profile; invalid metadata → defaults      | PASS   |
| DB-SCH-05 | `create_salon`: owner, draft, slug, 5-salon limit, anon denied        | PASS   |
| DB-SCH-06 | Composite FKs block cross-salon links                                 | PASS   |
| DB-SCH-07 | Hours checks and overlap exclusion                                    | PASS   |
| DB-SCH-08 | Owner cannot change protected salon columns                           | PASS   |
| DB-SCH-09 | `audit_logs` append-only                                              | PASS   |
| DB-TZ-01  | Postgres tz data includes 2026c                                       | PASS   |

### Integration (real Supabase sessions per role)

| ID     | Scenario                                                                                                                                   | Status |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| INT-01 | Registration → profile; trilingual confirmation email; token-hash link; neutral duplicate                                                  | PASS   |
| INT-02 | Sign-in, sign-out, refresh                                                                                                                 | PASS   |
| INT-03 | Profile: allowed columns only; other users' rows unaffected                                                                                | PASS   |
| INT-04 | `create_salon` RPC + owner membership                                                                                                      | PASS   |
| SEC-01 | Salon A cannot read/modify salon B (members, exceptions, salon row); drafts hidden from anon — **Phase 1 scope** (bookings/CRM in Phase 2) | PASS   |
| SEC-05 | Users cannot read other users' profiles (bookings in Phase 2)                                                                              | PASS   |
| SEC-06 | Non-admins cannot write `platform_roles` or read others' rows — **Phase 1 scope** (admin RPCs in Phase 6)                                  | PASS   |
| SEC-07 | Direct PostgREST calls (anon key, user JWT) cannot bypass RLS or grants                                                                    | PASS   |
| SEC-10 | No privilege escalation via `profiles` / `platform_roles`                                                                                  | PASS   |

### Web E2E (65 tests, Chromium, production build + local Supabase)

| IDs                                 | Status | Notes                                                                                         |
| ----------------------------------- | ------ | --------------------------------------------------------------------------------------------- |
| AUTH-01 … AUTH-10                   | PASS   | includes used/invalid email link (AUTH-07) and an external `next` parameter ignored (AUTH-09) |
| ONB-01                              | PASS   | create a salon → shown as draft                                                               |
| MKT-01                              | PASS   | 3 languages; regions and featured cities read from Supabase                                   |
| I18N-01 … I18N-08                   | PASS   | public and signed-in pages; Latin digits in Arabic; cookie and profile persistence            |
| RESP-01 … RESP-06, RESP-10          | PASS   | public and signed-in pages at 360/390/430/768/1024/1440 px; Arabic at 360 px                  |
| A11Y-01 … A11Y-05, A11Y-07, A11Y-08 | PASS   | axe WCAG 2.2 A/AA on public and signed-in pages, keyboard paths, focus, 44 px targets         |
| ERR-09                              | PASS   | localized 404, also without a locale prefix                                                   |

## 4. Not run in Phase 1

| IDs                                                             | Status  | Reason                                                                  |
| --------------------------------------------------------------- | ------- | ----------------------------------------------------------------------- |
| A11Y-06                                                         | NOT RUN | no dialogs exist yet                                                    |
| RESP-07 … RESP-09                                               | NOT RUN | forms are covered inside RESP-01…06; dashboard tables arrive in Phase 4 |
| ERR-01 … ERR-08, ERR-10                                         | NOT RUN | Phase 2+ flows                                                          |
| INT-05+, CON-_, DB-BKG-_, MED-_, NOT-_, BK*-*, ONB-02+, MKT-02+ | NOT RUN | Phase 2–4 scope                                                         |
| MOB-*                                                           | NOT RUN | Phase 5 (iOS will be BLOCKED without macOS — D9)                        |
| STG-*, Netlify adapter build                                    | NOT RUN | Netlify not connected (D3), no staging Supabase (D2)                    |

## 5. Evidence

- CI run (all suites): <https://github.com/roukhmi/salonix/actions/runs/45006924347>. First integrated run [45006287258](https://github.com/roukhmi/salonix/actions/runs/45006287258) failed AUTH-01/AUTH-06 (defect 8), fixed in `e0d5aac`.
- CI logs were checked for secret keys and JWTs: none found.
- Local review screenshots (gitignored, regenerate with the `RESP review screenshots` test): `apps/web/review-screenshots/` — home and sign-up in fr/ar/en at 390 and 1440 px.

## 6. Known issues carried into Phase 2

- Signed-in users can read `staff.user_id` on public staff rows (column grants cannot vary per row) → public view in Phase 3.
- Owners can insert member rows for any user id → consent-based invitation RPC in Phase 4.
- Deleting an owner's account leaves the salon without an owner (R-15).
- React Compiler skips memoizing the create-salon form (`react-hook-form` `watch()`): lint warning, no functional impact.
- Arabic UI and email copy need a native-speaker review before launch (R-10).
- The home page describes booking features delivered in Phases 2–3 (no links or buttons to them).
- ESLint 9 is marked unsupported upstream (R-14).
