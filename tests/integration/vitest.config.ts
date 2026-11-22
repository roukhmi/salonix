import { defineConfig } from "vitest/config";

// Integration tests talk to a real local Supabase stack (CI: `npm run test:integration` after
// `node scripts/supabase-env.mjs`). Files run one after another: they share one database.
export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
