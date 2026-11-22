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

/** Process environment first, then the repo-root `.env.test.local` (same contract as Playwright). */
export function getEnv(): TestEnv {
  if (cached) return cached;
  const fileEnv = existsSync(ENV_FILE) ? parseEnv(readFileSync(ENV_FILE, "utf8")) : {};
  const read = (name: string): string => {
    const value = process.env[name] ?? fileEnv[name];
    if (!value) {
      throw new Error(
        `Missing ${name}. Start the local stack (npm run db:start) and run ` +
          "`node scripts/supabase-env.mjs`, or export the variable.",
      );
    }
    return value.replace(/\/+$/, "");
  };
  cached = {
    supabaseUrl: read("NEXT_PUBLIC_SUPABASE_URL"),
    publishableKey: read("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
    secretKey: read("SUPABASE_SECRET_KEY"),
    mailpitUrl: read("MAILPIT_URL"),
    siteUrl: read("NEXT_PUBLIC_SITE_URL"),
  };
  return cached;
}
