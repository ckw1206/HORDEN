/**
 * R-16.5, R-11.7, R-2.11: an enemy steers against the neighbours its own last think found, so
 * stepping two worlds alternately gives each the trace it has stepped alone. A module-level
 * neighbour buffer let an enemy that did not think this tick steer against whichever enemy, in
 * whichever world, thought last.
 *
 * Several seed pairs are run so the property does not rest on one spawn schedule.
 */

import { describe, expect, it } from "vitest";
import { makeSim, type SimHarness } from "../harness/make-sim";
import { createFixtureSpec } from "../harness/content-fixture";
import type { InputFrame } from "@/core/input";

const TICKS = 900;
const PAIRS: readonly (readonly [number, number])[] = [
  [0xc1a5_51c0, 2],
  [7, 0x0f0f_0f0f],
  [123, 4567],
];

const TAPE = {
  at: (seq: number): InputFrame => ({
    move: seq % 180 < 90 ? { x: 1, y: 0 } : { x: -1, y: 0 },
    aimYaw: 0,
    aimPitch: 0,
    buttons: 0,
    pressed: 0,
    seq,
  }),
};

function build(seed: number): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: seed,
    mode: "classic",
    creatureId: "emberling",
    difficulty: "Normal",
    answerLevelUps: true,
  });
}

function solo(seed: number): bigint[] {
  const h = build(seed);
  const out: bigint[] = [];
  for (let t = 0; t < TICKS; t += 1) {
    h.step(1, TAPE);
    out.push(h.hash());
  }
  return out;
}

describe("R-16.5 enemy steering does not read another world's neighbours", () => {
  for (const [seedA, seedB] of PAIRS) {
    it(`seeds ${seedA} and ${seedB} stepped alternately match their solo traces`, () => {
      const soloA = solo(seedA);
      const soloB = solo(seedB);
      const a = build(seedA);
      const b = build(seedB);
      for (let t = 0; t < TICKS; t += 1) {
        a.step(1, TAPE);
        b.step(1, TAPE);
        expect(a.hash(), `world A diverged from its solo run at tick ${t + 1}`).toBe(soloA[t]);
        expect(b.hash(), `world B diverged from its solo run at tick ${t + 1}`).toBe(soloB[t]);
      }
    });
  }
});
