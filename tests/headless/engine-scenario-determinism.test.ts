// R-16.5 physics artifact constraint (D-527): the seeded engine workload is repeatable in-process,
// the seed changes the result, and every tick differs. The cross-platform half is
// tools/physics-hash-check.mjs (pnpm run test:physics-hash).
import { beforeAll, describe, expect, it } from "vitest";
import { createEngineScenario, initEngine } from "../fixtures/physics/engine-scenario";

const TICKS = 150;

function run(seed: number): string[] {
  const s = createEngineScenario(seed, 30);
  const out: string[] = [];
  for (let i = 0; i < TICKS; i += 1) {
    const r = s.step();
    out.push(r.snapshot === null ? r.hash : `${r.hash}/${r.snapshot}`);
  }
  s.free();
  return out;
}

describe("engine scenario determinism (R-16.5)", () => {
  beforeAll(async () => {
    await initEngine();
  });

  it("two runs of one seed give identical per-tick and snapshot hashes", () => {
    expect(run(7)).toEqual(run(7));
  });

  it("a different seed changes the hash (the check can fail)", () => {
    const a = run(7);
    const b = run(8);
    expect(a[0]).not.toBe(b[0]);
    expect(a[TICKS - 1]).not.toBe(b[TICKS - 1]);
  });

  it("every tick has its own hash (the bodies move every tick)", () => {
    const hashes = run(7).map((h) => h.split("/")[0]);
    expect(new Set(hashes).size).toBe(TICKS);
  });
});
