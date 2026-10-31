import { defineConfig, configDefaults } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    // The browser suite is Playwright's, not vitest's: `pnpm run test:browser`
    // reads tests/browser/**. Keep vitest off that tree entirely.
    exclude: [...configDefaults.exclude, "tests/browser/**"],
    // M0 had no behaviour suite; Task 1 set this so `pnpm run test` exits 0
    // reporting no test files. **M0-scoped.** It must be reconsidered when M1
    // lands its first real suite: at that point a run that finds no tests should
    // be a failure again (a silently-empty suite hides a broken glob). Left in
    // place for M0 because the harness (tests/harness/**) is infrastructure, not
    // behaviour coverage, and 14 §3 requires no "zero tests found" guard.
    passWithNoTests: true,
  },
});
