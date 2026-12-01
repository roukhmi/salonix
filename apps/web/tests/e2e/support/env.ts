import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../..");

/**
 * Test environment: process env first (CI exports it with scripts/supabase-env.mjs
 * --github-env), then the repo-root `.env.test.local` written by the same script locally.
 */
export function loadTestEnv(): Record<string, string> {
  const file = path.join(REPO_ROOT, ".env.test.local");
  const fromFile = existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {};
  const merged: Record<string, string> = {};
  for (const [key, value] of Object.entries(fromFile)) {
    if (typeof value === "string") merged[key] = value;
  }
  for (const [key, value] of Object.entries(process.env)) {
    if (typeof value === "string") merged[key] = value;
  }
  return merged;
}

export const testEnv = loadTestEnv();

/**
 * Local/CI: the production build on port 3000. Staging E2E (Phase 7): `E2E_BASE_URL` points at a
 * deployed site (Netlify deploy preview or branch deploy) and no local server is started.
 */
export const REMOTE_BASE_URL = process.env.E2E_BASE_URL?.replace(/\/+$/, "") || null;
export const BASE_URL = REMOTE_BASE_URL ?? "http://localhost:3000";

export function requireEnv(name: string): string {
  const value = testEnv[name];
  if (!value) {
    throw new Error(
      `${name} is not set. Database tests need the local Supabase stack (CI exports it with scripts/supabase-env.mjs).`,
    );
  }
  return value;
}

export const MAILPIT_URL = testEnv.MAILPIT_URL ?? "http://127.0.0.1:54324";
