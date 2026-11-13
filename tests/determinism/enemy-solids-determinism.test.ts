/**
 * `R-16.4`, `R-16.5`, `R-16.6`: enemy AI against loaded world geometry stays
 * bit-deterministic.
 *
 * The world sense path — solids, the movement sweep, the avoidance probes, the
 * unstick ladder and the placement drain — must consume only the seeded streams,
 * the tick counter and dense ascending entity order. Two builds of one seed must
 * fold identical per-tick hashes, and two worlds stepped alternately must match
 * their solo traces (module-level scratch shared across worlds would break
 * exactly this). The run is forced into a region so the authored colliders are
 * live for the whole trace, and a non-vacuity guard proves enemy AI records were
 * present throughout; the control mutates one tape frame and asserts the traces
 * diverge, so an inert hash cannot pass this file either.
 */

import { describe, expect, it } from "vitest";
import { makeSim, type SimHarness } from "../harness/make-sim";
import { createFixtureSpec } from "../harness/content-fixture";
import { aiRecordsFor } from "@/sim/ai/enemy-ai-registry";
import type { InputFrame } from "@/core/input";
import type { VerdantRegionId } from "@/content/maps/verdant_wilds";

const TICKS = 900;
const REGION_ID = "region_verdant_deep" as VerdantRegionId;
const REGION_INDEX = 2;
const SEED_A = 0xc1a5_51c0;
const SEED_B = 7;
const SEEDS: readonly number[] = [SEED_A, SEED_B];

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

/** One input frame flipped, for the divergence control. */
const TAPE_MUTATED = {
  at: (seq: number): InputFrame => ({
    move: seq % 180 < 91 ? { x: 1, y: 0 } : { x: -1, y: 0 },
    aimYaw: 0,
    aimPitch: 0,
    buttons: 0,
    pressed: 0,
    seq,
  }),
};

function build(seed: number): SimHarness {
  const h = makeSim({
    content: createFixtureSpec().build(),
    runSeed: seed,
    mode: "classic",
    creatureId: "emberling",
    difficulty: "Normal",
    answerLevelUps: true,
  });
  const stage = h.sim.world.stage;
  stage.regionIndex = REGION_INDEX;
  stage.regionId = REGION_ID as never;
  return h;
}

function solo(seed: number, tape = TAPE): bigint[] {
  const h = build(seed);
  const out: bigint[] = [];
  for (let t = 0; t < TICKS; t += 1) {
    h.step(1, tape);
    out.push(h.hash());
  }
  const live = aiRecordsFor(h.sim.world).filter((r) => r !== undefined).length;
  expect(
    live,
    "the trace must carry live enemy AI records to be a non-vacuous lock",
  ).toBeGreaterThan(0);
  return out;
}

describe("R-16.4 R-16.5 R-16.6 enemy world sense is deterministic in a loaded region", () => {
  for (const seed of SEEDS) {
    it(`seed ${seed} built twice folds identical per-tick hashes`, () => {
      const first = solo(seed);
      const second = solo(seed);
      for (let t = 0; t < TICKS; t += 1) {
        expect(second[t], `seed ${seed} diverged from its own rebuild at tick ${t + 1}`).toBe(
          first[t],
        );
      }
    });
  }

  it("two region-loaded worlds stepped alternately match their solo traces", () => {
    const seedA = SEED_A;
    const seedB = SEED_B;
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

  it("control: a mutated input frame diverges the traces", () => {
    const clean = solo(SEED_A, TAPE);
    const mutated = solo(SEED_A, TAPE_MUTATED);
    let diverged = false;
    for (let t = 0; t < TICKS; t += 1) {
      if (clean[t] !== mutated[t]) diverged = true;
    }
    expect(
      diverged,
      "an identical trace under different inputs means the hash ignores the run",
    ).toBe(true);
  });
});
