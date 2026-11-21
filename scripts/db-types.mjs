#!/usr/bin/env node
// Regenerates packages/types/src/database.ts from the local database (public schema), with LF
// line endings so Windows and CI produce identical files. Requires a running local stack.
import { execSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const target = resolve(repoRoot, "packages/types/src/database.ts");

const output = execSync(
  "pnpm exec supabase gen types --lang typescript --schema public --agent no",
  {
    cwd: repoRoot,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
    maxBuffer: 64 * 1024 * 1024,
  },
);

if (!output.includes("export type Database")) {
  throw new Error("supabase gen types did not return a Database type; is the local stack running?");
}

const normalized = `${output.replace(/\r\n?/g, "\n").trimEnd()}\n`;
writeFileSync(target, normalized);
console.log(`wrote ${target}`);
