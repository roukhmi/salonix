#!/usr/bin/env node
// Starts the local Supabase stack with the services CI needs (db, auth, rest via kong, storage,
// edge runtime, mailpit) and redacts API keys from the banner so they never reach CI logs.
import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// Phase 2: Storage (bucket policies) and the Edge Runtime (notification e-mails) are needed.
const EXCLUDED = [
  "studio",
  "imgproxy",
  "realtime",
  "logflare",
  "vector",
  "supavisor",
  "postgres-meta",
];

const SECRET_PATTERNS = [
  /sb_secret_[A-Za-z0-9_-]+/g,
  /sb_publishable_[A-Za-z0-9_-]+/g,
  /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g,
];

function redact(text) {
  return SECRET_PATTERNS.reduce((out, pattern) => out.replace(pattern, "[redacted]"), text);
}

const child = spawn(
  "npx",
  ["--no", "supabase", "start", "--exclude", EXCLUDED.join(","), "--agent", "no"],
  { cwd: repoRoot, stdio: ["ignore", "pipe", "pipe"], shell: process.platform === "win32" },
);

// Line by line, so a key is never split across two chunks.
createInterface({ input: child.stdout }).on("line", (line) =>
  process.stdout.write(`${redact(line)}\n`),
);
createInterface({ input: child.stderr }).on("line", (line) =>
  process.stderr.write(`${redact(line)}\n`),
);

child.on("error", (error) => {
  console.error(error);
  process.exitCode = 1;
});
child.on("close", (code) => {
  process.exitCode = code ?? 1;
});
