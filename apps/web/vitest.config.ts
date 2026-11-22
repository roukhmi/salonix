import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = path.dirname(fileURLToPath(import.meta.url));

/** Unit tests only: pure modules, no network, no database (E2E lives in tests/e2e). */
export default defineConfig({
  resolve: {
    alias: {
      "@": path.join(root, "src"),
      // Next.js swaps `server-only` for an empty module on the server; do the same in tests.
      "server-only": path.join(root, "tests/unit/support/server-only.ts"),
    },
  },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    environment: "node",
  },
});
