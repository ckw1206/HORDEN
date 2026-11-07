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
import type { EnemyDefId } from "@/core/ids";
import { aiRecordsFor } from "@/sim/ai/enemy-ai-registry";
import { createSpawnRequestBuffer, drainSpawnRequests } from "@/sim/spawn";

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

/** Ticks the crowded case runs: past several full `R-11.7` think cycles. */
const CROWD_TICKS = 240;
/** How far sim B's pack sits from sim A's: inside `SEPARATION_RADIUS_M`. */
const CROWD_OFFSET_M = 0.17;
/** The pack: a grid of `CROWD_COLUMNS × CROWD_ROWS` enemies, `CROWD_SPACING_M` apart. */
const CROWD_COLUMNS = 4;
const CROWD_ROWS = 4;
const CROWD_SPACING_M = 0.25;

/**
 * A sim with a dense pack of `basic_crawler`s realised at tick 0 through the
 * production drain, offset along X by `offsetM`.
 */
function crowded(seed: number, offsetM: number): SimHarness {
  const h = build(seed);
  const requests = createSpawnRequestBuffer();
  let n = 0;
  for (let row = 0; row < CROWD_ROWS; row += 1) {
    for (let column = 0; column < CROWD_COLUMNS; column += 1) {
      requests.archetypeIds[n] = "basic_crawler" as EnemyDefId;
      requests.xs[n] = 4 + offsetM + column * CROWD_SPACING_M;
      requests.ys[n] = 0;
      requests.zs[n] = row * CROWD_SPACING_M;
      requests.costs[n] = 1;
      requests.promotions[n] = 0;
      requests.usedAnchor[n] = false;
      requests.ds[n] = 1;
      n += 1;
    }
  }
  requests.count = n;
  drainSpawnRequests(h.sim.world, requests, h.sim.spawnDrainScratch);
  return h;
}

/** The per-tick hash trace of one crowded sim stepped alone. */
function crowdedTrace(seed: number, offsetM: number): bigint[] {
  const solo = crowded(seed, offsetM);
  const hashes: bigint[] = [];
  for (let tick = 1; tick <= CROWD_TICKS; tick += 1) {
    solo.step(1, TAPE);
    hashes.push(solo.hash());
  }
  return hashes;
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

  it("R-11.7/R-11.8: keeps two crowded sims on their own solo traces, stepped alternately", () => {
    // A dense pack makes separation (`R-11.8`) non-zero on every tick, and the
    // `R-11.7` stagger means most enemies steer on ticks they do not think. Any
    // neighbour set shared between enemies or sims then moves an enemy off its solo
    // trace within a few ticks: the two packs overlap in space but differ in
    // position, so another sim's neighbours fall inside this sim's separation radius.
    const soloA = crowdedTrace(SEED, 0);
    const soloB = crowdedTrace(OTHER_SEED, CROWD_OFFSET_M);
    const a = crowded(SEED, 0);
    const b = crowded(OTHER_SEED, CROWD_OFFSET_M);

    for (let tick = 1; tick <= CROWD_TICKS; tick += 1) {
      a.step(1, TAPE);
      b.step(1, TAPE);
      expect(a.hash(), `crowded sim A diverged from its solo run at tick ${tick}`).toBe(
        soloA[tick - 1],
      );
      expect(b.hash(), `crowded sim B diverged from its solo run at tick ${tick}`).toBe(
        soloB[tick - 1],
      );
    }
    // Non-vacuity: the packs really are dense enough that enemies have neighbours.
    const withNeighbours = aiRecordsFor(a.sim.world).filter(
      (record) => record !== undefined && record.neighbours.length > 0,
    ).length;
    expect(withNeighbours, "no enemy in the pack found a neighbour").toBeGreaterThan(0);
  });

  it("moves the player in the run it exercises, so the movement path is covered", () => {
    const a = build();
    a.step(TICKS, TAPE);
    const prog = a.sim.world.progression;
    expect(Math.hypot(prog.playerX, prog.playerZ)).toBeGreaterThan(1);
  });
});
