import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * `pnpm feel --lab damage|status` must **exit 0** headlessly and write its PNG
 * (`14` §15).
 *
 * The old `feel` script `exec`'d a blocking Vite dev server, so it never
 * returned — it could not be a gate and could not be evidence a reader re-runs.
 * This test is the regression guard: if `feel` blocks or fails, this fails.
 *
 * **It writes to a temp copy, not the tracked evidence path.** `pnpm feel`
 * writes PNG/JSON/TXT into a default evidence directory, so running this
 * test could leave the tree dirty (`AGENTS.md` §6: a test that mutates tracked
 * files makes a clean run unprovable). It now sets `FEEL_EVIDENCE_DIR` to a
 * throwaway directory and asserts the artifacts land there; the committed
 * evidence is untouched. Producing the *committed* evidence stays a deliberate
 * `pnpm feel --lab <lab>` invocation, not a test side effect.
 *
 * It is slow (it launches a real headless browser per lab), so it is excluded from
 * `pnpm run test` and runs under `pnpm run test:feel` (`vitest.feel.config.ts`).
 * The child's kill timeout is shorter than the per-test timeout, so a hung lab fails
 * with the spawn error rather than a bare vitest timeout.
 */
const LAB_SPAWN_TIMEOUT_MS = 100_000;
const LAB_TEST_TIMEOUT_MS = 120_000;
const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

describe("pnpm feel exits 0 headlessly", () => {
  for (const lab of ["damage", "status"] as const) {
    it(
      `feel --lab ${lab} exits 0 and writes its PNG to the evidence dir`,
      () => {
        const outDir = mkdtempSync(join(tmpdir(), `feel-exit-${lab}-`));
        try {
          const result = spawnSync("pnpm", ["feel", "--lab", lab], {
            cwd: REPO,
            encoding: "utf8",
            timeout: LAB_SPAWN_TIMEOUT_MS,
            env: { ...process.env, FEEL_EVIDENCE_DIR: outDir },
          });

          expect(result.status, `pnpm feel --lab ${lab} stderr: ${result.stderr}`).toBe(0);

          const png = resolve(outDir, `M2-${lab}-lab.png`);
          expect(existsSync(png), `${png} must exist in the temp evidence dir`).toBe(true);
          expect(statSync(png).size, `${png} must be non-empty`).toBeGreaterThan(0);
          // The run prints the lab's measured numbers, so a silent no-op fails too.
          expect(result.stdout).toContain(`lab: ${lab}`);
        } finally {
          rmSync(outDir, { recursive: true, force: true });
        }
      },
      LAB_TEST_TIMEOUT_MS,
    );
  }
});
