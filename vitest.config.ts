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
    // M0 has no source tree yet (Task 2 creates src/). `pnpm run test` must exit
    // 0 reporting that it found no test files -- a pass, not an error.
    passWithNoTests: true,
  },
});
