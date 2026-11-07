/**
 * `02` §2.3: two sims in one process share nothing. The `RoundSystem` descriptor is
 * one module-level value for every sim, so its effects' scratch is held per sim:
 * one sim's tick neither writes another's scratch nor keeps another sim reachable
 * through it.
 */

import { describe, expect, it } from "vitest";
import { makeSim, type SimHarness } from "../harness/make-sim";
import { createFixtureSpec } from "../harness/content-fixture";
import { RoundSystem, roundScratchFor } from "@/sim/systems/round-system";

/** The step bound while waiting for both sims' first round event. */
const MAX_TICKS = 20_000;

function build(seed: number): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: seed,
    mode: "survival",
    creatureId: "emberling",
    difficulty: "Normal",
    answerLevelUps: true,
  });
}

describe("RoundSystem scratch is per sim (02 §2.3)", () => {
  it("gives two sims two scratches, each built once and reused", () => {
    const a = build(1);
    const b = build(2);
    expect(roundScratchFor(a.sim)).not.toBe(roundScratchFor(b.sim));
    expect(roundScratchFor(a.sim)).toBe(roundScratchFor(a.sim));
  });

  it("stepping sim B leaves sim A's scratch pointing at sim A", () => {
    const a = build(1);
    const b = build(2);
    // Step both alternately until each sim's round effects have filled their
    // context at least once (an event's start or tick fills it).
    let ticks = 0;
    while (
      (roundScratchFor(a.sim).context.sim === null ||
        roundScratchFor(b.sim).context.sim === null) &&
      ticks < MAX_TICKS
    ) {
      a.step(1);
      b.step(1);
      ticks += 1;
    }
    expect(roundScratchFor(a.sim).context.sim, "sim A's round never filled its context").toBe(
      a.sim,
    );
    // B stepped last: a scratch shared with B would now hold B.
    RoundSystem.run(b.sim, b.sim.world.input);
    expect(roundScratchFor(a.sim).context.sim).toBe(a.sim);
    expect(roundScratchFor(b.sim).context.sim).toBe(b.sim);
  });
});
