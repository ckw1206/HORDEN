// The negative test (14 §10's "no vacuous rule"; 15 §5 M0's gate Part 2).
//
// "A boundary rule whose violation does not fail is not enforcing." This test
// PLANTS a forbidden `sim -> render` import (a fixture file it writes and then
// removes) and asserts the tooling rejects it -- the architecture test's own
// layer check AND the shipped dependency-cruiser config, run as a subprocess.
// With the fixture removed, both must be clean, so the two directions
// (violation fails, sanctioned tree passes) are both asserted -- a one-sided
// test cannot distinguish a working rule from one that rejects everything.
import { afterEach, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import { importEdges, layerOf, sourceFiles, type Edge, type Layer } from "./import-graph";
import { withPlantLock } from "./plant-lock";

const PLANTED = "src/sim/__negative-check__.ts";
const DEPCRUISE = "node_modules/.bin/depcruise";

// The same layer-pair allow-list the layers test uses (10 §6.3). Kept local so
// this test proves the *rule shape* is live without importing the test file.
const ALLOWED: Record<Layer, ReadonlySet<Layer>> = {
  core: new Set(["core"]),
  content: new Set(["core", "content"]),
  sim: new Set(["core", "content", "sim"]),
  services: new Set(["core", "content", "services", "sim"]),
  render: new Set(["core", "content", "services", "render", "sim"]),
  ui: new Set(["core", "content", "services", "render", "ui", "sim"]),
  app: new Set(["core", "content", "sim", "services", "render", "ui", "app"]),
};

function layerViolations(edges: Edge[]): Edge[] {
  return edges.filter((e) => !ALLOWED[layerOf(e.from)].has(layerOf(e.to)));
}

/** Run the shipped dependency-cruiser config over a path; return its exit code. */
function depcruiseExit(target: string): number {
  const res = spawnSync(DEPCRUISE, ["--config", "dependency-cruiser.config.cjs", target], {
    encoding: "utf8",
  });
  if (res.error) throw res.error;
  return res.status ?? -1;
}

afterEach(() => {
  rmSync(PLANTED, { force: true });
});

// `withPlantLock` serialises this file against every other planting control in
// the suite: the whole-project `depcruise src` below reads the *whole* tree, so
// it must not run while another worker's fixture is present (or mid-delete, the
// `ENOENT` race the lock exists to prevent). The lock also covers `clock-determinism-lint`.
//
// Timeout: the 5000 ms default is the *harness* budget, and this test now waits
// on the lock. Measured with `PLANT_LOCK_DEBUG` instrumentation over a
// full `pnpm run test` run, the serialised wait hit **6102 ms** -- the whole-project
// tools (`eslint src/`, `depcruise src`) and `importEdges()` stretch under full-suite
// CPU load, and the three planting controls share one lock. That wait is bounded
// and deliberate (the property under test -- "the tool rejects a violation" -- is
// independent of parallelism), not a race, so the budget is raised deliberately.
// The budget is sized for a loaded 4-core host: the eslint control alone took 3.4 s on a quiet
// machine and 16.1 s at background priority, and inside the whole `tests/architecture` run at
// background priority the planting controls, queued on one lock, passed 30 s.
const PLANT_TEST_TIMEOUT_MS = 180_000;

describe("negative control -- a planted sim -> render import must fail", () => {
  it(
    "architecture layer check flags the planted violation, and is clean without it",
    async () => {
      await withPlantLock(() => {
        // Clean first: the sanctioned tree passes the layer allow-list.
        const before = layerViolations(importEdges());
        expect(before, "an unmodified src/ tree must be violation-free").toEqual([]);

        // Plant the forbidden edge and recompute the graph. `sourceFiles` skips
        // `__`-prefixed fixtures (so a plant cannot race an ordinary test run), so the
        // planted file is added to the file list explicitly.
        writeFileSync(PLANTED, 'import "@/render/scene";\nexport {};\n');
        const after = layerViolations(importEdges([...sourceFiles(), PLANTED]));
        expect(
          after.map((e) => `${e.from} -> ${e.to}`),
          "sim importing render is an IR-2 upward import and must be flagged",
        ).toContain("src/sim/__negative-check__.ts -> src/render/scene/index.ts");
      });
    },
    PLANT_TEST_TIMEOUT_MS,
  );

  it(
    "dependency-cruiser rejects the planted violation, and is clean without it",
    async () => {
      await withPlantLock(() => {
        expect(depcruiseExit("src"), "an unmodified src/ tree must pass depcruise").toBe(0);

        writeFileSync(PLANTED, 'import "@/render/scene";\nexport {};\n');
        expect(
          depcruiseExit(PLANTED),
          "the sim-no-upward rule must fail on a planted sim->render",
        ).not.toBe(0);
      });
    },
    PLANT_TEST_TIMEOUT_MS,
  );
});
