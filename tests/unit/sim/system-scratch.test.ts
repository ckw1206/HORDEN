/**
 * `sim/system-scratch` — `RunTimer`'s accumulator and `PlayerMovementSystem`'s
 * scratch live on the `Sim`, so two sims in one process share nothing (`02` §2.3,
 * R-1.15, R-3.2).
 */

import { describe, expect, it } from "vitest";
import { makeSim } from "../../harness/make-sim";
import { createFixtureSpec } from "../../harness/content-fixture";
import { TICKS_PER_SECOND } from "@/core/time";
import type { InputFrame } from "@/core/input";

function sim(seed: number) {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: seed,
    mode: "classic",
    creatureId: "emberling",
    difficulty: "Normal",
  });
}

const RIGHT = {
  at: (seq: number): InputFrame => ({
    move: { x: 1, y: 0 },
    aimYaw: 0,
    aimPitch: 0,
    buttons: 0,
    pressed: 0,
    seq,
  }),
};

describe("per-run system scratch (02 §2.3)", () => {
  it("R-1.15: each sim's run-clock accumulator counts only its own ticks", () => {
    const a = sim(11);
    const b = sim(11);
    expect(a.sim.systemScratch).not.toBe(b.sim.systemScratch);
    expect(a.sim.systemScratch.runClock).not.toBe(b.sim.systemScratch.runClock);

    a.step(40);
    b.step(10);
    a.step(5);
    expect(a.sim.systemScratch.runClock.elapsedTicks).toBe(45);
    expect(b.sim.systemScratch.runClock.elapsedTicks).toBe(10);
    expect(a.sim.world.run.runTimeS).toBe(45 / TICKS_PER_SECOND);
    expect(b.sim.world.run.runTimeS).toBe(10 / TICKS_PER_SECOND);
  });

  it("R-3.2: each sim's movement scratch is its own and is not shared at module scope", () => {
    const a = sim(12);
    const b = sim(12);
    const ma = a.sim.systemScratch.movement;
    const mb = b.sim.systemScratch.movement;
    expect(ma).not.toBe(mb);
    expect(ma.desiredDir).not.toBe(mb.desiredDir);
    expect(ma.surface.elevation).not.toBe(mb.surface.elevation);

    a.step(20, RIGHT);
    // Only A moved: B's scratch direction is untouched by A's ticks.
    expect(ma.desiredDir.x !== 0 || ma.desiredDir.z !== 0).toBe(true);
    expect(mb.desiredDir).toEqual({ x: 0, y: 0, z: 0 });
    // The region's solid set is derived from immutable content and cached by record, so it is
    // not per-sim state and has no scratch field to compare.
  });
});
