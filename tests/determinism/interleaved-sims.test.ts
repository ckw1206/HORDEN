/**
 * Two sims in one process are independent (`02` §2.3, R-16.5): stepping two
 * same-seed worlds one tick at a time, alternately, yields the identical `R-16.5`
 * state hash on both every tick, and each matches a world stepped alone. Any
 * per-run mutable state held at module scope would be shared by the two worlds and
 * make this fail: a carried velocity, an accumulator, or a scratch list that
 * outlives a tick.
 *
 * The tape holds movement and aims across the full circle so the player travels
 * (R-3.2 velocity carry), changes direction against its own velocity (the decel
 * branch) and stops (the friction branch).
 */

import { describe, expect, it } from "vitest";
import { makeSim, type SimHarness } from "../harness/make-sim";
import { createFixtureSpec } from "../harness/content-fixture";
import type { InputFrame } from "@/core/input";

const SEED = 0xc1a5_51c0;
const OTHER_SEED = 2;

/** Long enough to pass the first enemy contact and the first level-up. */
const TICKS = 1200;

function frameAt(seq: number): InputFrame {
  // Segments of 90 ticks: right, up-right, stop, left, down.
  const segment = Math.floor(seq / 90) % 5;
  const move = [
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 0 },
    { x: -1, y: 0 },
    { x: 0, y: -1 },
  ][segment]!;
  return {
    move,
    aimYaw: (seq % 360) * 0.017,
    aimPitch: 0,
    buttons: 0,
    pressed: 0,
    seq,
  };
}

const TAPE = { at: frameAt };

function build(seed: number = SEED): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: seed,
    mode: "classic",
    creatureId: "emberling",
    difficulty: "Normal",
    answerLevelUps: true,
  });
}

/** The per-tick hash trace of one sim stepped alone. */
function soloTrace(seed: number): bigint[] {
  const solo = build(seed);
  const hashes: bigint[] = [];
  for (let tick = 1; tick <= TICKS; tick += 1) {
    solo.step(1, TAPE);
    hashes.push(solo.hash());
  }
  return hashes;
}

describe("determinism/interleaved-sims — sims in one process share no state (R-16.5, 02 §2.3)", () => {
  it("hashes two same-seed sims identically every tick, and each matches a solo run", () => {
    const soloHashes = soloTrace(SEED);
    const a = build();
    const b = build();

    for (let tick = 1; tick <= TICKS; tick += 1) {
      a.step(1, TAPE);
      b.step(1, TAPE);
      const ha = a.hash();
      const hb = b.hash();
      expect(hb, `sim B diverged from sim A at tick ${tick}`).toBe(ha);
      expect(ha, `interleaved run diverged from the solo run at tick ${tick}`).toBe(
        soloHashes[tick - 1],
      );
    }
  });

  it("keeps two different-seed sims on their own solo traces when stepped alternately", () => {
    const soloA = soloTrace(SEED);
    const soloB = soloTrace(OTHER_SEED);
    const a = build(SEED);
    const b = build(OTHER_SEED);

    for (let tick = 1; tick <= TICKS; tick += 1) {
      a.step(1, TAPE);
      b.step(1, TAPE);
      expect(a.hash(), `sim A diverged from its solo run at tick ${tick}`).toBe(soloA[tick - 1]);
      expect(b.hash(), `sim B diverged from its solo run at tick ${tick}`).toBe(soloB[tick - 1]);
    }
    expect(soloA[TICKS - 1], "the two seeds produced the same run").not.toBe(soloB[TICKS - 1]);
  });

  it("moves the player in the run it exercises, so the movement path is covered", () => {
    const a = build();
    a.step(TICKS, TAPE);
    const prog = a.sim.world.progression;
    expect(Math.hypot(prog.playerX, prog.playerZ)).toBeGreaterThan(1);
  });
});
