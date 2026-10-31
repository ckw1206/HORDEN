import { describe, expect, it } from "vitest";
import { createFixtureSpec } from "./content-fixture";
import { makeSim, type SimHarnessOptions } from "./make-sim";

// 14 §3: makeSim(opts) is a "typed shell" at M0 — createSim does not exist until
// M1 (15-roadmap.md §5 M1 owns src/sim/**). These tests pin the shell's honest
// contract: it declares the harness surface and refuses to pretend to run a sim.
describe("harness/make-sim", () => {
  const opts: SimHarnessOptions = {
    content: createFixtureSpec().creature("fix_creature", { id: "fix_creature" }).build(),
    runSeed: 1,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty: "Normal",
  };

  it("throws a clear 'not available until M1' error rather than faking a sim", () => {
    expect(() => makeSim(opts)).toThrow(/M1/);
  });

  it("names createSim in the refusal, so the missing dependency is unambiguous", () => {
    expect(() => makeSim(opts)).toThrow(/createSim/);
  });
});
