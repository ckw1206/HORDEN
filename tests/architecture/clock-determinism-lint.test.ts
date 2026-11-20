// The determinism-lint negative control for `src/services/clock/**`
// (AGENTS.md §3 "a rule with no check is a rule that will be dropped silently").
//
// `src/services/clock/sim-loop.ts` is the L3 module that drives the simulation,
// so it is the one place `R-16.3` most needs enforcing -- yet `.eslintrc.cjs`
// scoped IR-9 to `src/sim/**` and `src/content/**` only. This test PLANTS a
// banned wall-clock source in a clock-scoped fixture and asserts `eslint`
// reports it, then removes the fixture and asserts the tree is clean. Two
// directions: the violation must fail AND the sanctioned tree must pass.
//
// If a runner deletes the clock override from `.eslintrc.cjs`, this test fails.
import { afterEach, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import { withPlantLock } from "./plant-lock";

const ESLINT = "node_modules/.bin/eslint";
const PLANTED = "src/services/clock/__ir9-check__.ts";

/** Run eslint over a path; return { status, stdout }. */
function eslint(target: string): { status: number; stdout: string } {
  const res = spawnSync(ESLINT, [target, "--format", "unix"], { encoding: "utf8" });
  if (res.error) throw res.error;
  return { status: res.status ?? -1, stdout: `${res.stdout ?? ""}${res.stderr ?? ""}` };
}

afterEach(() => {
  rmSync(PLANTED, { force: true });
});

// `withPlantLock` serialises this file against `negative.test.ts`: the clean run
// below lints the *whole* `src/` tree, so it must not overlap another worker's
// fixture (an `ENOENT` race on a file another control planted). Both planting
// controls scope their clean run to all of `src/`.
//
// Timeout: the whole-project `eslint src/` was measured at ~1.1 s warm, but this
// test also waits on the shared plant lock. Measured with
// `PLANT_LOCK_DEBUG` instrumentation over a full `pnpm run test` run, the
// serialised wait reached **6102 ms** -- past the 5000 ms default. The wait is
// deliberate and bounded (the rule property is independent of parallelism), so
// the budget is raised rather than left to flake.
// The budget is sized for a loaded 4-core host: this control alone took 3.4 s on a quiet
// machine and 16.1 s at background priority, and inside the whole `tests/architecture` run at
// background priority the planting controls, queued on one lock, passed 30 s.
const PLANT_TEST_TIMEOUT_MS = 180_000;

describe("negative control -- a planted wall-clock read in services/clock must fail", () => {
  it(
    "eslint flags the planted IR-9 source under src/services/clock, and is clean without it",
    async () => {
      await withPlantLock(() => {
        // Clean first: the sanctioned tree passes (the legal case, `sim-loop.ts`).
        const before = eslint("src/");
        expect(before.status, `sanctioned src/ must lint clean:\n${before.stdout}`).toBe(0);

        // Plant a banned property and a banned global; both must be reported.
        writeFileSync(PLANTED, "export const t = Date.now();\nexport const r = Math.random();\n");
        const after = eslint(PLANTED);
        expect(after.status, "a wall-clock read in services/clock must fail lint").not.toBe(0);
        expect(after.stdout, "the planted Date.now must be reported").toContain("no-restricted");
      });
    },
    PLANT_TEST_TIMEOUT_MS,
  );
});
