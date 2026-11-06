import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// `pnpm run test:feel`: the one test that spawns `pnpm feel` and needs a real
// headless Chromium. The default config (`vitest.config.ts`) excludes it so
// `pnpm run test` stays browser-free; this config runs only that file.
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    include: ["tests/unit/app/feel-exit.test.ts"],
    testTimeout: 120_000,
  },
});
