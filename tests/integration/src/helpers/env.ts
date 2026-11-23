import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";

/** Repo-root file written by `node scripts/supabase-env.mjs` (gitignored). */
const ENV_FILE = resolve(import.meta.dirname, "../../../../.env.test.local");

export interface TestEnv {
  supabaseUrl: string;
  publishableKey: string;
  secretKey: string;
  mailpitUrl: string;
  siteUrl: string;
}

let cached: TestEnv | undefined;
let fileEnvCache: Record<string, string | undefined> | undefined;

function read(name: string): string {
  fileEnvCache ??= existsSync(ENV_FILE) ? parseEnv(readFileSync(ENV_FILE, "utf8")) : {};
  const value = process.env[name] ?? fileEnvCache[name];
  if (!value) {
    throw new Error(
      `Missing ${name}. Start the local stack (npm run db:start) and run ` +
        "`node scripts/supabase-env.mjs`, or export the variable.",
    );
  }
  return value.replace(/\/+$/, "");
}

/**
 * Direct Postgres URL (`SUPABASE_DB_URL`) for trusted test setup that no API offers (e.g. moving
 * `expires_at` into the past) and for SQL verification. Read lazily: only suites that need it fail
 * when it is missing.
 */
export function getDbUrl(): string {
  return read("SUPABASE_DB_URL");
}

/** Process environment first, then the repo-root `.env.test.local` (same contract as Playwright). */
export function getEnv(): TestEnv {
  if (cached) return cached;
  cached = {
    supabaseUrl: read("NEXT_PUBLIC_SUPABASE_URL"),
    publishableKey: read("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
    secretKey: read("SUPABASE_SECRET_KEY"),
    mailpitUrl: read("MAILPIT_URL"),
    siteUrl: read("NEXT_PUBLIC_SITE_URL"),
  };
  return cached;
}
