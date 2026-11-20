// D-528: the physics engine package is imported by one file, and render, ui and services never
// import the sim's physics module. Both are dependency-cruiser rules; this test plants a violation
// of each and asserts the shipped config rejects it, with the rule's name in the output, and that
// the sanctioned tree is clean (a one-sided test cannot tell a working rule from one that rejects
// everything).
import { spawnSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { withPlantLock } from "./plant-lock";

const ENGINE_PLANT = "src/render/__engine-package-check__.ts";
const PHYSICS_PLANT = "src/ui/__physics-module-check__.ts";
// Sized for a loaded 4-core host: the planting controls queue on one lock and each spawns a
// whole-project tool, which together passed 30 s at background priority.
const TIMEOUT_MS = 180_000;

function depcruise(target: string): { status: number; output: string } {
  const r = spawnSync(
    "node_modules/.bin/depcruise",
    ["--config", "dependency-cruiser.config.cjs", target],
    { encoding: "utf8" },
  );
  if (r.error) throw r.error;
  return { status: r.status ?? -1, output: `${r.stdout}${r.stderr}` };
}

afterEach(() => {
  rmSync(ENGINE_PLANT, { force: true });
  rmSync(PHYSICS_PLANT, { force: true });
});

describe("physics module boundaries (D-528)", () => {
  it(
    "a file outside sim/physics/engine.ts importing the engine package is rejected",
    async () => {
      await withPlantLock(() => {
        expect(depcruise("src").status, "the unmodified tree passes").toBe(0);
        writeFileSync(
          ENGINE_PLANT,
          'import "@dimforge/rapier3d-deterministic-compat";\nexport {};\n',
        );
        const r = depcruise(ENGINE_PLANT);
        expect(r.status).not.toBe(0);
        expect(r.output).toContain("engine-package-one-importer");
      });
    },
    TIMEOUT_MS,
  );

  it(
    "ui importing the sim physics module is rejected",
    async () => {
      await withPlantLock(() => {
        writeFileSync(PHYSICS_PLANT, 'import "@/sim/physics";\nexport {};\n');
        const r = depcruise(PHYSICS_PLANT);
        expect(r.status).not.toBe(0);
        expect(r.output).toContain("physics-sim-only");
      });
    },
    TIMEOUT_MS,
  );
});
