/**
 * `R-11.7`, `R-3.1`: an enemy's think steers against the position the player
 * occupies **now**. `R-3.1` puts that position in `world.progression.playerX/Y/Z`
 * and the player entity carries no `Transform` row, so the once-per-tick position
 * read the think cadence shares has to fall back to it. A reader that consults the
 * transform alone resolves the player to the origin — where every run starts — and
 * then every module on the cadence (`R-11.7`) steers against that point.
 *
 * Each case drives the player away from the spawn point through the production
 * movement system before placing the enemy, and places it **outside** `R-11.7`'s
 * detection radius of the spawn point while keeping it **inside** that radius of
 * the live position. Spawn point and live position are therefore never
 * interchangeable: the geometry guards below state which side of each radius both
 * points fall on.
 */

import { describe, expect, it } from "vitest";
import { idx, type EntityHandle } from "@/core/ecs";
import type { EnemyDefId } from "@/core/ids";
import type { InputFrame } from "@/core/input";
import { makeSim, type SimHarness } from "../../harness/make-sim";
import { createFixtureSpec } from "../../harness/content-fixture";
import { aiRecordFor, attachEnemy } from "@/sim/ai/enemy-ai-registry";
import { EnemyAISystem } from "@/sim/ai/enemy-movement-system";
import { AI_THINK_INTERVAL_TICKS, ENEMY_DETECT_RADIUS_M } from "@/sim/ai/enemy-ai-core";
import type {
  BehaviourFactory,
  BehaviourInput,
  BehaviourIntent,
} from "@/sim/ai/behaviours/behaviour";
import { createSpawnRequestBuffer, drainSpawnRequests } from "@/sim/spawn";
import { playerHandleOf } from "@/sim/player";

/** Ticks of held-forward input: enough for the run to say the player is far from home. */
const DRIVE_TICKS = 240;
/** Ticks of no input after the drive, so the player is genuinely standing still. */
const SETTLE_TICKS = 60;
/** Ticks of the AI running its own cadence: a couple of seconds of chase. */
const CHASE_TICKS = 90;
/** Ground distance the crawler is placed behind the player, inside the detection radius. */
const STANDOFF_M = 12;
/** How far from the run's origin the steering case places the crawler. */
const ENEMY_RANGE_M = 34;

function frame(seq: number, moving: boolean): InputFrame {
  return {
    // A diagonal intent, so the live position has a non-zero x **and** z: neither
    // axis of the run's origin can stand in for it.
    move: moving ? { x: 0.6, y: 1 } : { x: 0, y: 0 },
    aimYaw: 0,
    aimPitch: 0,
    buttons: 0,
    pressed: 0,
    seq,
  };
}

const DRIVE_TAPE = {
  at: (seq: number): InputFrame => frame(seq, seq < DRIVE_TICKS),
};

const STILL_TAPE = {
  at: (seq: number): InputFrame => frame(seq, false),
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

/** The `Transform` store, read the way the AI reads it. */
interface TransformLike {
  place(index: number, position: { x: number; z: number }, rotY: number): void;
  positionOf(index: number): { x: number; z: number } | undefined;
}

function transformStore(h: SimHarness): TransformLike {
  return h.sim.world.stores.byName.get("Transform") as unknown as TransformLike;
}

/** A copy of one entity's ground position; `positionOf` hands back a shared scratch. */
function positionAt(h: SimHarness, handle: EntityHandle): { x: number; z: number } {
  const at = transformStore(h).positionOf(idx(handle));
  if (at === undefined) throw new Error(`entity ${idx(handle)} carries no Transform row`);
  return { x: at.x, z: at.z };
}

/**
 * The player's position as the run states it — `R-3.1`'s single source — after the
 * production movement system has walked the player off the spawn point.
 */
function drivePlayerOffSpawn(h: SimHarness): { x: number; z: number } {
  h.step(DRIVE_TICKS + SETTLE_TICKS, DRIVE_TAPE);
  const run = h.sim.world.progression;
  const live = { x: run.playerX, z: run.playerZ };
  // The control: the drive has to have moved the player, or nothing here separates
  // the live position from the spawn point the reader would otherwise resolve.
  expect(
    Math.hypot(live.x, live.z),
    "the drive walked the player off the spawn point",
  ).toBeGreaterThan(STANDOFF_M);
  expect(live.x).not.toBe(0);
  expect(live.z).not.toBe(0);
  return live;
}

/**
 * The point `STANDOFF_M` beyond the player, on the line out from the spawn point:
 * far enough from the spawn point to be undetectable from there, close enough to
 * the player to be detectable from where the player actually stands.
 */
function placementBeyond(live: { x: number; z: number }): { x: number; z: number } {
  const range = Math.hypot(live.x, live.z);
  const at = {
    x: live.x + (live.x / range) * STANDOFF_M,
    z: live.z + (live.z / range) * STANDOFF_M,
  };
  // Geometry guards: the spawn point is outside `R-11.7`'s detection radius of this
  // placement, the live position is inside it.
  expect(Math.hypot(at.x, at.z)).toBeGreaterThan(ENEMY_DETECT_RADIUS_M);
  expect(Math.hypot(at.x - live.x, at.z - live.z)).toBeCloseTo(STANDOFF_M, 6);
  expect(STANDOFF_M).toBeLessThan(ENEMY_DETECT_RADIUS_M);
  return at;
}

/** Realise one crawler on the production spawn path at `at` and return its handle. */
function spawnCrawler(h: SimHarness, at: { x: number; z: number }): EntityHandle {
  const records = h.sim.world.enemyAi.records;
  const occupied: boolean[] = [];
  for (let slot = 0; slot < records.length; slot += 1) occupied[slot] = records[slot] !== undefined;

  const requests = createSpawnRequestBuffer();
  requests.archetypeIds[0] = "basic_crawler" as EnemyDefId;
  requests.xs[0] = at.x;
  requests.zs[0] = at.z;
  requests.ds[0] = 1;
  requests.count = 1;
  expect(drainSpawnRequests(h.sim.world, requests, h.sim.spawnDrainScratch)).toBe(1);

  for (let slot = 0; slot < records.length; slot += 1) {
    const record = records[slot];
    if (record !== undefined && occupied[slot] !== true) return record.handle;
  }
  throw new Error("the spawn drain realised an enemy with no AI record");
}

const STILL: BehaviourIntent = Object.freeze({
  desiredVelocity: Object.freeze({ x: 0, y: 0, z: 0 }),
  facing: Object.freeze({ x: 0, y: 0, z: 1 }),
  attack: null,
});

/** One think's read of the player, copied out because the input vectors are shared. */
interface PlayerRead {
  readonly x: number;
  readonly z: number;
  readonly distance: number;
  readonly aggroState: string;
}

/** A module that records what the shared position read handed it on every think. */
function spy(seen: PlayerRead[]): BehaviourFactory {
  return () => ({
    kind: "pursue_melee",
    init(): void {},
    think(_handle: EntityHandle, input: BehaviourInput): BehaviourIntent {
      seen.push({
        x: input.playerPos.x,
        z: input.playerPos.z,
        distance: input.distanceToPlayer,
        aggroState: input.aggroState,
      });
      return STILL;
    },
    exit(): void {},
  });
}

/** Replace a crawler's module with `spy(seen)`, keeping its anchor and speed. */
function giveSpy(
  h: SimHarness,
  handle: EntityHandle,
  at: { x: number; z: number },
  seen: PlayerRead[],
): void {
  const record = aiRecordFor(h.sim.world, handle);
  if (record === undefined) throw new Error("the crawler carries no AI record");
  attachEnemy(
    h.sim.world,
    handle,
    at.x,
    at.z,
    record.moveSpeed,
    spy(seen),
    {} as Parameters<BehaviourFactory>[0],
  );
}

describe("R-11.7 the enemy think reads the player's live position", () => {
  it("hands every think the position the run says the player is at", () => {
    const h = build(0x51ce_1234);
    const live = drivePlayerOffSpawn(h);
    const at = placementBeyond(live);
    const handle = spawnCrawler(h, at);
    const seen: PlayerRead[] = [];
    giveSpy(h, handle, at, seen);

    // Two full think cadences, so the seam is proven on more than one tick.
    h.step(AI_THINK_INTERVAL_TICKS * 2, STILL_TAPE);

    expect(seen.length, "the enemy thought on the R-11.7 cadence").toBeGreaterThanOrEqual(2);
    for (const read of seen) {
      expect(read.x, "the think read the player's live x").toBe(live.x);
      expect(read.z, "the think read the player's live z").toBe(live.z);
      // The distance a reader resolved to the spawn point would be the placement's
      // distance from the origin, which is outside the detection radius.
      expect(
        read.distance,
        "the think measured the player from where the player stands",
      ).toBeCloseTo(STANDOFF_M, 6);
    }
    // Still true after the cadence: the run's own statement of the position is what
    // the think read, not a copy taken earlier.
    expect(h.sim.world.progression.playerX).toBe(live.x);
    expect(h.sim.world.progression.playerZ).toBe(live.z);
  });

  it("follows the player to a second position on a later think", () => {
    const h = build(0x51ce_1234);
    const live = drivePlayerOffSpawn(h);
    const at = placementBeyond(live);
    const handle = spawnCrawler(h, at);
    const seen: PlayerRead[] = [];
    giveSpy(h, handle, at, seen);

    h.step(AI_THINK_INTERVAL_TICKS, STILL_TAPE);
    const firstThought = seen.length;
    expect(firstThought, "the enemy thought once over one cadence").toBeGreaterThanOrEqual(1);

    const moved = { x: live.x - 5.5, z: live.z + 3.25 };
    h.sim.world.progression.playerX = moved.x;
    h.sim.world.progression.playerZ = moved.z;
    h.step(AI_THINK_INTERVAL_TICKS, STILL_TAPE);

    expect(seen.length).toBeGreaterThan(firstThought);
    for (const read of seen.slice(firstThought)) {
      expect(read.x).toBe(moved.x);
      expect(read.z).toBe(moved.z);
    }
  });

  it("walks away from the run's origin toward the player standing beyond it", () => {
    // The steering half, driven system-first so nothing but `EnemyAISystem` writes a
    // row. The crawler starts on the line from the run's origin out to the player,
    // between the two, so the spawn point and the live position lie on **opposite**
    // sides of it and its first steps say which one the read resolved. The position
    // is written through `R-3.1`'s source, whose only writer the run's movement
    // system is — exercised end to end by the cases above.
    const h = build(0x7a1e_0001);
    const world = h.sim.world;
    const live = { x: 24, z: 40 };
    world.progression.playerX = live.x;
    world.progression.playerZ = live.z;

    const playerRange = Math.hypot(live.x, live.z);
    const at = {
      x: (live.x / playerRange) * ENEMY_RANGE_M,
      z: (live.z / playerRange) * ENEMY_RANGE_M,
    };
    // Geometry guards: this placement is outside `R-11.7`'s detection radius of the
    // run's origin and inside it of the player.
    expect(ENEMY_RANGE_M).toBeGreaterThan(ENEMY_DETECT_RADIUS_M);
    const standoff = Math.hypot(live.x - at.x, live.z - at.z);
    expect(standoff).toBeLessThan(ENEMY_DETECT_RADIUS_M);

    const handle = spawnCrawler(h, at);
    for (let tick = 1; tick <= CHASE_TICKS; tick += 1) {
      world.tick = tick;
      EnemyAISystem.run(h.sim, world.input);
    }

    const record = aiRecordFor(world, handle);
    expect(record, "the crawler is still driven by the AI").toBeDefined();
    expect(record!.aggro, "detection fired against the live position").not.toBe("IDLE");
    const moved = positionAt(h, handle);
    expect(
      Math.hypot(moved.x, moved.z),
      "it walked away from the point the run starts at",
    ).toBeGreaterThan(ENEMY_RANGE_M + 2);
    expect(
      Math.hypot(moved.x - live.x, moved.z - live.z),
      "and toward the player standing out there",
    ).toBeLessThan(standoff - 2);
  });

  it("still prefers a Transform row when the player has one", () => {
    const h = build(0x51ce_1234);
    const live = drivePlayerOffSpawn(h);
    const at = placementBeyond(live);
    const handle = spawnCrawler(h, at);
    const seen: PlayerRead[] = [];
    giveSpy(h, handle, at, seen);

    const player = playerHandleOf(h.sim.world);
    expect(player, "the run has a player entity").toBeDefined();
    const posed = { x: -13.5, z: -7.25 };
    transformStore(h).place(idx(player!), posed, 0);

    h.step(AI_THINK_INTERVAL_TICKS, STILL_TAPE);

    expect(seen.length).toBeGreaterThanOrEqual(1);
    for (const read of seen) {
      expect(read.x, "a player Transform row is the row the read resolves").toBe(posed.x);
      expect(read.z).toBe(posed.z);
    }
    // The run's own position is untouched by the row: the read has one writer each,
    // and the row is the nearer source, not a second one.
    expect(h.sim.world.progression.playerX).toBe(live.x);
  });
});
