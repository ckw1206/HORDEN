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
    // M0 had no behaviour suite; Task 1 set this so `pnpm run test` exits 0
    // reporting no test files. **M0-scoped.** It must be reconsidered when M1
    // lands its first real suite: at that point a run that finds no tests should
    // be a failure again (a silently-empty suite hides a broken glob). Left in
    // place for M0 because the harness (tests/harness/**) is infrastructure, not
    // behaviour coverage, and 14 §3 requires no "zero tests found" guard.
    passWithNoTests: true,
  },
});
