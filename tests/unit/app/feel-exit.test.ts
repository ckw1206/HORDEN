import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * `pnpm feel --lab damage|status` must **exit 0** headlessly and write the PNG to
 * the committed `docs/evidence/M2/` path (`14` §15, T30 Defect 1).
 *
 * The old `feel` script `exec`'d a blocking Vite dev server, so it never
 * returned — it could not be a gate and could not be evidence a reader re-runs.
 * This test is the regression guard: if `feel` blocks or fails, this fails.
 *
 * It is slow (it launches a real headless browser per lab) and is therefore kept
 * in its own file with a raised timeout rather than folded into the fast unit
 * suite. `pnpm run test` includes it; `pnpm run test:e2e` is not split out.
 */
const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const EVIDENCE = resolve(REPO, "docs/evidence/M2");

describe("pnpm feel exits 0 headlessly (T30 Defect 1)", () => {
  for (const lab of ["damage", "status"] as const) {
    it(
      `feel --lab ${lab} exits 0 and writes docs/evidence/M2/M2-${lab}-lab.png`,
      () => {
        const result = spawnSync("pnpm", ["feel", "--lab", lab], {
          cwd: REPO,
          encoding: "utf8",
          timeout: 180_000,
        });

        expect(result.status, `pnpm feel --lab ${lab} stderr: ${result.stderr}`).toBe(0);

        const png = resolve(EVIDENCE, `M2-${lab}-lab.png`);
        expect(existsSync(png), `${png} must exist (committed evidence path)`).toBe(true);
        expect(statSync(png).size, `${png} must be non-empty`).toBeGreaterThan(0);
        // The run prints the lab's measured numbers, so a silent no-op fails too.
        expect(result.stdout).toContain(`lab: ${lab}`);
      },
      190_000,
    );
  }
});