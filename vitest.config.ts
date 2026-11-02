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
    exclude: [...configDefaults.exclude, "tests/browser/**", ".agents/**", ".pnpm-store/**"],
    // **`testTimeout` is raised at M7, and the reasoning matters more than the number.**
    //
    // Vitest's default is 5 s, which is a *wall-clock* budget for a test whose
    // runtime is proportional to the **simulated ticks it steps**, not to elapsed
    // time. A gate fixture that drives a run to a terminal state at tick 9,901
    // executes ~9,901 fixed steps; on this machine that is seconds, and the
    // existing fixtures routinely land near the boundary. The result was a suite
    // whose *failing set* changed between identical runs — measured three times at
    // base: `2 failed / 1744 passed`, `2 failed / 1744 passed`, `3 failed / 1743
    // passed`, and by a reviewer at 9faa981 as 6, 11, 11 and 13 failures.
    //
    // That non-determinism is worse than the slow tests it comes from: it makes
    // every red result arguable, and `AGENTS.md` §7.1 condition 1 cannot be
    // asserted at all while the gate's own result is a coin flip. A flaky gate
    // lets a real failure be waved off as noise — which is exactly the error the
    // M6 closure decision made, publishing `2 failed` as the state of the tree
    // when its own §7.4 says no single run's failure set is trustworthy.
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
