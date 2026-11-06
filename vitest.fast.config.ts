import { defineConfig, mergeConfig } from "vitest/config";
import base from "./vitest.config";

// `pnpm run test:fast`: the inner-loop subset. It runs everything `pnpm run test`
// runs except the files whose cost is thousands of simulated ticks. CI and the
// pre-report check still use the full `pnpm run test`; this config only skips files,
// it never changes how a test behaves.
export default mergeConfig(
  base,
  defineConfig({
    test: {
      exclude: [
        // Whole-run driving fixtures.
        "tests/headless/**",
        // Stage, spawn and movement fixtures that step the long wave clock.
        "tests/unit/sim/stage-wiring.test.ts",
        "tests/unit/spawn/budget-wiring.test.ts",
        "tests/unit/spawn/spawn-drain.test.ts",
        "tests/unit/spawn/spawn-cap-reachable.test.ts",
        "tests/unit/spawn/spawn-caps.test.ts",
        "tests/unit/movement/portal-charge.test.ts",
        "tests/unit/movement/hot-path-allocation.test.ts",
      ],
    },
  }),
);
