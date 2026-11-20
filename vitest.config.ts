import { defineConfig, configDefaults } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    // Loads the physics engine and installs its mover before each test file (D-529).
    setupFiles: ["./tests/setup/physics.ts"],
    // Playwright owns `tests/browser/**` (`pnpm run test:browser`); vitest stays off it.
    //
    // `.agents/**` and `.pnpm-store/**` each hold a whole second copy of this repo
    // (an agent worktree, under `.agents/` or `.claude/worktrees/`; pnpm's content-addressable store when it lives inside the
    // repo). Vitest would collect their tests and run them against this checkout,
    // reporting another tree's failures as ours. Both paths are also in `.gitignore`,
    // but ignoring a path does not stop vitest from collecting it.
    exclude: [
      ...configDefaults.exclude,
      "tests/browser/**",
      // The 120-seed aim measurement runs on demand under `pnpm run measure:aim` (R-33.15).
      "tests/measure/**",
      ".agents/**",
      ".claude/**",
      ".pnpm-store/**",
      // Spawns `pnpm feel` and needs a real headless Chromium; it runs under
      // `pnpm run test:feel` (vitest.feel.config.ts).
      "tests/unit/app/feel-exit.test.ts",
    ],
    // Vitest's 5 s default is a wall-clock budget, but a headless test's cost is
    // proportional to the simulated ticks it steps. The gate fixtures in
    // `tests/headless/**`, `tests/unit/spawn/**`, `tests/unit/sim/**` and
    // `tests/unit/movement/**` step thousands to tens of thousands of fixed ticks
    // (a 9,901-tick Classic gate run, a 40,000-tick stall probe), which a loaded
    // machine can push past 5 s. 120 s leaves the slowest legitimate fixture
    // comfortable headroom while still failing a genuine hang. It is a ceiling, not
    // a correctness claim; a test that needs a tighter bound sets its own.
    testTimeout: 120_000,
    // No test file matching is not an error, so a broken glob cannot be told apart
    // from an empty suite by exit code alone.
    passWithNoTests: true,
  },
});
