import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * `pnpm feel --lab damage|status` must **exit 0** headlessly and write its PNG
 * (`14` §15, T30 Defect 1).
 *
 * The old `feel` script `exec`'d a blocking Vite dev server, so it never
 * returned — it could not be a gate and could not be evidence a reader re-runs.
 * This test is the regression guard: if `feel` blocks or fails, this fails.
 *
 * **It writes to a temp copy, not the tracked evidence path.** `pnpm feel`
 * writes PNG/JSON/TXT into `docs/evidence/M2/`, a committed path, so running this
 * test used to leave the tree dirty (`AGENTS.md` §6: a test that mutates tracked
 * files makes a clean run unprovable). It now sets `FEEL_EVIDENCE_DIR` to a
 * throwaway directory and asserts the artifacts land there; the committed
 * evidence is untouched. Producing the *committed* evidence stays a deliberate
 * `pnpm feel --lab <lab>` invocation, not a test side effect.
 *
 * It is slow (it launches a real headless browser per lab) and is therefore kept
 * in its own file with a raised timeout rather than folded into the fast unit
 * suite. `pnpm run test` includes it.
 */
const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

describe("pnpm feel exits 0 headlessly (T30 Defect 1)", () => {
  for (const lab of ["damage", "status"] as const) {
    it(`feel --lab ${lab} exits 0 and writes its PNG to the evidence dir`, () => {
      const outDir = mkdtempSync(join(tmpdir(), `feel-exit-${lab}-`));
      try {
        const result = spawnSync("pnpm", ["feel", "--lab", lab], {
          cwd: REPO,
          encoding: "utf8",
          timeout: 180_000,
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
    }, 190_000);
  }
});
