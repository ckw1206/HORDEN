import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// `pnpm run measure:aim`: the 120-seed aim-assist measurement (R-33.15). The default config
// excludes `tests/measure/**` so `pnpm run test` stays short; this config runs only that file.
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    include: ["tests/measure/**/*.measure.test.ts"],
    setupFiles: ["./tests/setup/physics.ts"],
    testTimeout: 14_400_000,
  },
});
