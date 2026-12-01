import { defineConfig, devices } from "@playwright/test";
import { BASE_URL, REMOTE_BASE_URL, testEnv } from "./tests/e2e/support/env";

/**
 * End-to-end tests against the production build (`npm run build` first), served with
 * `next start --port 3000` — auth emails link to http://localhost:3000.
 * Tests tagged `@db` need the local Supabase stack (CI); the others run anywhere:
 *   npm run test:e2e -- --grep-invert @db
 */
export default defineConfig({
  testDir: "./tests/e2e",
  // One shared database and Supabase Auth rate limits: run tests one after another.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL: BASE_URL,
    locale: "fr-FR",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: REMOTE_BASE_URL
    ? undefined
    : {
        command: "npm run start -- --port 3000",
        url: `${BASE_URL}/fr`,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
        env: {
          ...testEnv,
          NEXT_PUBLIC_SITE_URL: testEnv.NEXT_PUBLIC_SITE_URL ?? BASE_URL,
          NODE_ENV: "production",
        },
      },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
