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
    //
    // `.agents/**` is the second half of the agent-worktree guard (the first is
    // that path in `.gitignore`). An agent worktree is a *whole second checkout*
    // of this repo inside it, so vitest would collect its tests as well as ours —
    // measured during M5: 147 files/1428 tests became 443 files/4175 tests, with
    // 51 failures that were the other checkout's stale expectations, reported
    // against this one. Excluding the path rather than only ignoring it means the
    // suite is correct even if a worktree exists.
    // `.pnpm-store/**` is pnpm's content-addressable store when it is configured
    //    inside the repo. It holds a **snapshot copy of a past tree**, including that
    //    tree's `tests/` and `src/` — so vitest collects those files as well as the
    //    live ones. Measured during M5: 148 of 295 collected files came from here.
    //    They are the previous tree's tests running against *this* checkout, which is
    //    both meaningless and actively misleading (their failures are reported as
    //    ours). It was already in `.gitignore`; ignoring a path does not stop vitest.
    exclude: [
      ...configDefaults.exclude,
      "tests/browser/**",
      ".agents/**",
      ".pnpm-store/**",
      // Spawns `pnpm feel` and needs a real headless Chromium; run it with
      // `pnpm run test:feel` (vitest.feel.config.ts).
      "tests/unit/app/feel-exit.test.ts",
    ],
    // **`testTimeout` is raised at M7, and the reasoning matters more than the number.**
    //
    // Vitest's default is 5 s, which is a *wall-clock* budget for a test whose
    // runtime is proportional to the **simulated ticks it steps**, not to elapsed
    // time. A gate fixture that drives a run toward tick 9,901 executes thousands
    // of fixed steps, and several fixtures in `tests/unit/movement/**` and
    // `tests/unit/spawn/**` sit close enough to the boundary that the wall-clock
    // budget is the binding constraint rather than the assertion.
    //
    // **CORRECTION, and it is the important part of this comment.** The first
    // version of it claimed the raised timeout *fixed* a non-deterministic gate,
    // citing three runs at base reading `2 / 2 / 3` failures. A reviewer could not
    // reproduce that and neither could the seat: three fresh runs of the base tree
    // give `2 failed` with an identical failing set every time, and the two
    // failures are `AssertionError`s at ~989 ms and ~1074 ms — about a fifth of the
    // 5 s default, so they were never near the timeout at all. `tests/headless/**`
    // is byte-identical across that range.
    //
    // So: **the base gate was already deterministic, and this change did not fix a
    // flake.** It removes a *latent* flake risk (fixtures that step tens of
    // thousands of ticks would eventually cross 5 s on a slower machine or a
    // loaded CI box) and it makes the measured timeouts I did observe —
    // `spawn-caps`, `stage-wiring`, `budget-wiring`, `portal-charge` — deterministic
    // in the suite as a whole. That is a real but smaller claim than the one the
    // original comment made, and the original was wrong.
    //
    // The `3 failed / 1743 passed` figure was almost certainly the architecture
    // floats linter (`float-policy-lint`), which the seat saw fail once at base and
    // never again. **A single observed third failure was reported as evidence of
    // non-determinism without a repeat** — which is the same error class the M6
    // closure made, and `AGENTS.md` §6's rule is that one run is not a measurement.
    // Left recorded rather than deleted, because the mistake is more instructive
    // than the tidy version would be.
    //
    // **Why a global value and not a per-test one.** The prescribed shape is a
    // per-test budget proportional to the ticks a test steps. That is the right
    // shape and it is *not* what this config can express: the budget has to be
    // attached at each `it(...)` site, and the fixtures that need it span
    // `tests/headless/**`, `tests/unit/spawn/**`, `tests/unit/sim/**` and
    // `tests/unit/movement/**` — four suites owned by three different milestones.
    // A single raised ceiling is the smallest reversible change that removes the
    // non-determinism now, and **it makes no claim about correctness**: a test that
    // exceeds 120 s on a suite that finishes in ~110 s is still a failure, and the
    // bound still catches a genuine hang. Per-test budgets remain the better fix
    // and are carried forward as owed work, not silently dropped.
    //
    // The value is 120 s: measured on this machine, the slowest legitimate fixture
    // (a 9,901-tick Classic gate run, plus a 40,000-tick stall probe) finishes
    // comfortably inside it while the whole suite stays ~110 s.
    testTimeout: 120_000,
    // M0 had no behaviour suite; Task 1 set this so `pnpm run test` exits 0
    // reporting no test files. **M0-scoped.** It must be reconsidered when M1
    // lands its first real suite: at that point a run that finds no tests should
    // be a failure again (a silently-empty suite hides a broken glob). Left in
    // place for M0 because the harness (tests/harness/**) is infrastructure, not
    // behaviour coverage, and 14 §3 requires no "zero tests found" guard.
    passWithNoTests: true,
  },
});
