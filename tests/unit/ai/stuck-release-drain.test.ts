/**
 * `06` §4.5 (AI-3) and `R-18.3`: the stuck-release drains into a legal placement.
 *
 * When the unstick ladder times out, the movement system raises
 * `stuckReleasePending`; the placement owner (`SpawnSystem`, order 300, after the
 * AI at 200) must **move the existing entity** to a fresh `R-11.15` placement on
 * the same surface — never leave the flag set, never kill it for a credit
 * (`R-7.6` is not a teleport). A placement that cannot be found keeps the flag
 * and skips the entity (`R-18.3`: skip, keep, retry next tick).
 *
 * The ladder's timing window (`R-11.8`'s unstick rules) is driven to its
 * timeout by seeding the unstick clocks, so the assertions measure the drain
 * itself rather than the walk into stuckness; the enemy is re-pinned each tick
 * until the drain lands, so no escape route can dodge the release. The two
 * directions: with the region loaded the flag must land false within two ticks
 * of rising and the entity must stand in a legal place with its clocks reset;
 * with no region loaded there is no surface to place on, so the flag must be
 * kept and the entity left in place (`R-18.3`).
 */

import { describe, expect, it } from "vitest";
import { idx, type EntityHandle } from "@/core/ecs";
import { makeSim, type SimHarness } from "../../harness/make-sim";
import { createFixtureSpec } from "../../harness/content-fixture";
import { aiRecordFor, attachEnemy } from "@/sim/ai/enemy-ai-registry";
import { EnemyAISystem } from "@/sim/ai/enemy-movement-system";
import {
  NO_UNSTICK_TICK,
  UNSTICK_MIN_DIST_M,
  UNSTICK_NUDGE_TICKS,
  UNSTICK_TIMEOUT_TICKS,
  UNSTICK_WINDOW_TICKS,
} from "@/sim/ai/steering";
import { healthStoreFor } from "@/sim/systems/health-system";
import { SpawnSystem } from "@/sim/systems/spawn-system";
import type {
  BehaviourFactory,
  BehaviourSpawnCtx,
  BehaviourInstance,
  BehaviourIntent,
} from "@/sim/ai/behaviours/behaviour";
import { enemyDefsById } from "@/content/enemies";
import { loadRegion, type VerdantRegionId } from "@/content/maps/verdant_wilds";
import { SPAWN_MIN_PLAYER_DIST_M } from "@/content/balance";
import { MAX_STEP_HEIGHT_M } from "@/content/hazards";

const REGION_ID = "region_verdant_deep" as VerdantRegionId;
const REGION_INDEX = 2;

const def = enemyDefsById().get("basic_crawler");
if (def === undefined) throw new Error("the fixture content carries no basic_crawler row");
const RADIUS = def.stats.capsule.radius;
const HEIGHT = def.stats.capsule.height;
const SPEED = def.stats.moveSpeed;

/** Generous budget: the ladder re-arms at worst once before the timeout lands. */
const BUDGET_TICKS = 240;
/** Ticks watched after the drain — a released enemy must not be immediately re-flagged. */
const AFTER_TICKS = 12;

interface Box {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly minZ: number;
  readonly maxZ: number;
}

interface TransformLike {
  place(index: number, position: { x: number; z: number }, rotY: number): void;
  moveTo(index: number, x: number, z: number): void;
  positionOf(index: number): { x: number; z: number } | undefined;
}

const loadedRegion = loadRegion(REGION_ID);
if (loadedRegion === undefined) throw new Error(`authored region ${REGION_ID} is missing`);
const region = loadedRegion;

/** The blockers an enemy walks against: obstacles taller than a step; platforms are walkable (`07` §4.4). */
function blockingBoxes(): Box[] {
  const boxes: Box[] = [];
  for (const obstacle of region.obstacles) {
    if (obstacle.blocksMovement) boxes.push(obstacle.aabb as Box);
  }
  return boxes.filter(
    (b) => b.maxY - region.floorY > MAX_STEP_HEIGHT_M && region.floorY + HEIGHT > b.minY,
  );
}

const BOXES = blockingBoxes();

function insideInflated(x: number, z: number, b: Box, radius: number = RADIUS): boolean {
  return (
    x > b.minX - radius + 1e-9 &&
    x < b.maxX + radius - 1e-9 &&
    z > b.minZ - radius + 1e-9 &&
    z < b.maxZ + radius - 1e-9
  );
}

// --- harness ----------------------------------------------------------------

function build(): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: 999,
    mode: "classic",
    creatureId: "emberling",
    difficulty: "Normal",
    answerLevelUps: true,
  });
}

function transformStore(h: SimHarness): TransformLike {
  return h.sim.world.stores.byName.get("Transform") as unknown as TransformLike;
}

const spawnCtx: BehaviourSpawnCtx = {
  def: {} as BehaviourSpawnCtx["def"],
  params: {},
  world: {
    isAlive: () => true,
    positionOf: () => ({ x: 0, y: 0, z: 0 }),
    tick: 0,
  },
  rng: { nextFloat: () => 0.5 },
};

const chaser: BehaviourFactory = (): BehaviourInstance => ({
  kind: "pursue_melee",
  init(): void {},
  exit(): void {},
  think(_handle: EntityHandle, input): BehaviourIntent {
    const dx = input.playerPos.x - input.selfPos.x;
    const dz = input.playerPos.z - input.selfPos.z;
    const len = Math.sqrt(dx * dx + dz * dz);
    if (len < 1e-9) {
      return { desiredVelocity: { x: 0, y: 0, z: 0 }, facing: { x: 1, y: 0, z: 0 }, attack: null };
    }
    return {
      desiredVelocity: { x: (dx / len) * SPEED, y: 0, z: (dz / len) * SPEED },
      facing: { x: dx / len, y: 0, z: dz / len },
      attack: null,
    };
  },
});

/** The pin: an open authored spot, with the player a hair away so the desire never falls to zero. */
const PIN_X = 0;
const PIN_Z = 0;
const PLAYER_X = 0.5;
const PLAYER_Z = 0;

interface Outcome {
  readonly flagTick: number;
  readonly drainTick: number;
  readonly drained: boolean;
  readonly drainX: number;
  readonly drainZ: number;
  readonly flagAfter: boolean;
  readonly stuckSinceAfterDrain: number;
  readonly nudgeAfterDrain: number;
  readonly endX: number;
  readonly endZ: number;
}

/**
 * Drives one pinned chaser to a `stuckReleasePending` release and lets the
 * placement owner drain it every tick. Re-pinning stops the tick the drain
 * lands, so the post-drain position is the placement's own.
 */
function driveToReleaseAndDrain(withRegion: boolean): Outcome {
  const h = build();
  const sim = h.sim;
  const stage = sim.world.stage as unknown as { regionIndex: number; regionId: string | undefined };
  if (withRegion) {
    stage.regionIndex = REGION_INDEX;
    stage.regionId = REGION_ID as never;
  } else {
    // The run bootstrap loads a starting region; without clearing it the
    // "no surface" case would place against that authored surface instead.
    stage.regionIndex = -1;
    stage.regionId = undefined;
  }
  sim.world.progression.playerX = PLAYER_X;
  sim.world.progression.playerZ = PLAYER_Z;

  const handle = sim.world.handles.alloc();
  healthStoreFor(sim.world).recordFor(handle).health = 20;
  // The mover integrates through the `Velocity` store; a slot with no row
  // reads and writes zero, so the test entity needs one.
  (
    sim.world.stores.byName.get("Velocity") as {
      set(i: number, row: { vx: number; vy: number; vz: number; grounded: number }): void;
    }
  ).set(idx(handle), { vx: 0, vy: 0, vz: 0, grounded: 0 });
  const store = transformStore(h);
  store.place(idx(handle), { x: PIN_X, z: PIN_Z }, 0);
  const record = attachEnemy(sim.world, handle, PIN_X, PIN_Z, SPEED, chaser, spawnCtx);
  Object.assign(record, { capsuleRadiusM: RADIUS, capsuleHeightM: HEIGHT });
  expect(aiRecordFor(sim.world, handle), "the record is attached").toBe(record);

  // Seed the unstick clocks so the first measuring tick sees a full window and
  // a full timeout; the ladder still runs its own code path to the release.
  record.unstick.windowStartTick = 1 - UNSTICK_WINDOW_TICKS - 1;
  record.unstick.windowStartX = PIN_X;
  record.unstick.windowStartZ = PIN_Z;
  record.unstick.stuckSinceTick = 1 - UNSTICK_TIMEOUT_TICKS - 1;

  let flagTick = -1;
  let drainTick = -1;
  let drainX = PIN_X;
  let drainZ = PIN_Z;
  let stuckSinceAfterDrain = NO_UNSTICK_TICK;
  let nudgeAfterDrain = 0;
  let flagAfter = false;
  let endX = PIN_X;
  let endZ = PIN_Z;
  let afterWatch = -1;

  for (let t = 1; t <= BUDGET_TICKS && afterWatch < AFTER_TICKS; t += 1) {
    if (drainTick < 0) {
      store.moveTo(idx(handle), PIN_X, PIN_Z);
    }
    sim.world.tick = t;
    EnemyAISystem.run(sim, sim.world.input);
    if (record.stuckReleasePending && flagTick < 0) flagTick = t;
    SpawnSystem.run(sim, sim.world.input);
    if (drainTick < 0 && flagTick >= 0 && !record.stuckReleasePending) {
      drainTick = t;
      const at = store.positionOf(idx(handle));
      if (at === undefined) throw new Error("the entity lost its transform row");
      drainX = at.x;
      drainZ = at.z;
      stuckSinceAfterDrain = record.unstick.stuckSinceTick;
      nudgeAfterDrain = record.unstick.nudgeTicksLeft;
      afterWatch = 0;
    }
    if (afterWatch >= 0) {
      afterWatch += 1;
      flagAfter = flagAfter || record.stuckReleasePending;
    }
    if (drainTick >= 0 && t - drainTick === AFTER_TICKS) {
      const at = store.positionOf(idx(handle));
      if (at === undefined) throw new Error("the entity lost its transform row");
      endZ = at.z;
    }
  }
  const last = store.positionOf(idx(handle));
  if (last === undefined) throw new Error("the entity lost its transform row");
  if (drainTick < 0) {
    endX = last.x;
    endZ = last.z;
  }
  return {
    flagTick,
    drainTick,
    drained: drainTick >= 0,
    drainX,
    drainZ,
    flagAfter,
    stuckSinceAfterDrain,
    nudgeAfterDrain,
    endX,
    endZ,
  };
}

describe("the stuck-release drains into a legal R-11.15 placement (06 §4.5, R-18.3)", () => {
  it("with the surface loaded, SpawnSystem moves the entity and clears the flag", () => {
    for (const b of BOXES) {
      expect(insideInflated(PIN_X, PIN_Z, b), "the pin is clear of blockers").toBe(false);
      expect(insideInflated(PLAYER_X, PLAYER_Z, b), "the player stand is clear").toBe(false);
    }

    const out = driveToReleaseAndDrain(true);
    expect(out.flagTick, "the unstick ladder raises the release").toBeGreaterThan(0);
    expect(
      out.drained,
      `flag raised at tick ${out.flagTick} but never drained — the placement owner never moves stuck-release entities`,
    ).toBe(true);
    expect(
      out.drainTick - out.flagTick,
      "the drain lands within two ticks of the release",
    ).toBeLessThanOrEqual(1);

    const bounds = region.bounds;
    expect(
      out.drainX > bounds.minX && out.drainX < bounds.maxX,
      `drain x ${out.drainX} in bounds`,
    ).toBe(true);
    expect(
      out.drainZ > bounds.minZ && out.drainZ < bounds.maxZ,
      `drain z ${out.drainZ} in bounds`,
    ).toBe(true);
    for (const b of BOXES) {
      expect(
        insideInflated(out.drainX, out.drainZ, b),
        `drain (${out.drainX.toFixed(2)}, ${out.drainZ.toFixed(2)}) lands inside a blocker`,
      ).toBe(false);
    }
    const pdx = out.drainX - PLAYER_X;
    const pdz = out.drainZ - PLAYER_Z;
    expect(
      Math.sqrt(pdx * pdx + pdz * pdz),
      "the drain respects the minimum player distance",
    ).toBeGreaterThanOrEqual(SPAWN_MIN_PLAYER_DIST_M - 1e-6);
    const mdx = out.drainX - PIN_X;
    const mdz = out.drainZ - PIN_Z;
    expect(Math.sqrt(mdx * mdx + mdz * mdz), "the entity actually moved").toBeGreaterThan(1);

    expect(out.stuckSinceAfterDrain, "the drain resets the stuck clock").toBe(NO_UNSTICK_TICK);
    expect(out.nudgeAfterDrain, "the drain clears the nudge counter").toBe(0);
    expect(out.flagAfter, "the drained entity is not immediately re-flagged").toBe(false);
  });

  it("with no surface loaded the flag is kept and the entity stays put (R-18.3)", () => {
    const out = driveToReleaseAndDrain(false);
    expect(out.flagTick, "the release still fires with no region").toBeGreaterThan(0);
    expect(
      out.drained,
      "with no region there is no surface to place on — the flag must be kept, not drained",
    ).toBe(false);
    expect(Math.abs(out.endX - PIN_X), "the entity is left in place").toBeLessThan(0.2);
    expect(Math.abs(out.endZ - PIN_Z), "the entity is left in place").toBeLessThan(0.2);
  });

  it("the recovery nudge points away from the blocker, not into it (06 §4.5 step 1)", () => {
    // A chaser pressed to the face of `rock_deep_01` with the player directly
    // behind it: the pursuit vector points into the face, so a nudge sourced
    // from pursuit recovers nothing — `06` §4.5 step 1 runs the nudge "in the
    // direction of the freer avoidance side". The stuck window is seeded to
    // close well after the first think ticks, so the avoidance probe holds a
    // verdict when the ladder latches its nudge, and the pin holds the enemy
    // at the face until that latch; the pin then lifts and the nudge window is
    // measured on the enemy's own motion.
    const wall = region.obstacles.find((o) => o.id === "rock_deep_01" && o.blocksMovement);
    expect(wall, "the authored region carries a blocking rock_deep_01").toBeDefined();
    const box = wall!.aabb as Box;
    const midX = (box.minX + box.maxX) / 2;
    const faceInwardZ = -1;
    const contactX = midX;
    const contactZ = box.maxZ + RADIUS + 0.02;

    const h = build();
    const sim = h.sim;
    const stage = sim.world.stage;
    stage.regionIndex = REGION_INDEX;
    stage.regionId = REGION_ID as never;
    sim.world.progression.playerX = midX;
    sim.world.progression.playerZ = box.minZ + 1;

    const handle = sim.world.handles.alloc();
    healthStoreFor(sim.world).recordFor(handle).health = 20;
    (
      sim.world.stores.byName.get("Velocity") as {
        set(i: number, row: { vx: number; vy: number; vz: number; grounded: number }): void;
      }
    ).set(idx(handle), { vx: 0, vy: 0, vz: 0, grounded: 0 });
    const store = transformStore(h);
    store.place(idx(handle), { x: contactX, z: contactZ }, 0);
    const record = attachEnemy(sim.world, handle, contactX, contactZ, SPEED, chaser, spawnCtx);
    Object.assign(record, { capsuleRadiusM: RADIUS, capsuleHeightM: HEIGHT });

    const detectSeed = 40 - UNSTICK_WINDOW_TICKS - 1;
    record.unstick.windowStartTick = detectSeed;
    record.unstick.windowStartX = contactX;
    record.unstick.windowStartZ = contactZ;

    let detectTick = -1;
    let nudgeX = 0;
    let nudgeZ = 0;
    let blockedAtDetect = false;
    let escapeTick = -1;
    let releasedBeforeEscape = false;
    let endZ = contactZ;
    const budget = 60 + UNSTICK_NUDGE_TICKS;
    for (let t = 1; t <= budget; t += 1) {
      if (detectTick < 0) store.moveTo(idx(handle), contactX, contactZ);
      sim.world.tick = t;
      EnemyAISystem.run(sim, sim.world.input);
      const at = store.positionOf(idx(handle));
      if (at === undefined) throw new Error("the enemy lost its transform row");
      if (detectTick < 0 && record.unstick.nudgeTicksLeft > 0) {
        detectTick = t;
        nudgeX = record.unstick.nudgeX;
        nudgeZ = record.unstick.nudgeZ;
        blockedAtDetect = record.avoidBlocked;
      } else if (detectTick >= 0 && escapeTick < 0) {
        const side = nudgeX < 0 ? -1 : 1;
        if ((at.x - contactX) * side >= UNSTICK_MIN_DIST_M * 2) escapeTick = t;
      }
      if (record.stuckReleasePending && escapeTick < 0) releasedBeforeEscape = true;
      endZ = at.z;
    }

    expect(detectTick, "the pinned chaser reaches the nudge step").toBeGreaterThan(0);
    expect(blockedAtDetect, "the forward probe reads the face while the ladder fires").toBe(true);
    expect(Math.abs(nudgeX), "the nudge runs along the face").toBeGreaterThan(0.5);
    expect(
      nudgeZ * faceInwardZ,
      "the nudge does not point into the face it is stuck against",
    ).toBeLessThan(0.5);
    expect(
      Math.sqrt(nudgeX * nudgeX + nudgeZ * nudgeZ),
      "the nudge is the unit direction stepUnstick documents",
    ).toBeLessThanOrEqual(1 + 1e-9);
    expect(escapeTick, "the chaser leaves the pocket under its own motion").toBeGreaterThan(0);
    expect(
      escapeTick - detectTick,
      "the escape lands inside the nudge window, not after a teleport",
    ).toBeLessThanOrEqual(UNSTICK_NUDGE_TICKS);
    expect(releasedBeforeEscape, "no release is needed before the nudge has run").toBe(false);
    expect(endZ, "the chaser never crosses the authored face").toBeGreaterThan(box.maxZ);
  });
  it("no release lands the capsule overlapping a blocker, over many draws (06 §4.5, R-18.3)", () => {
    // The widest authored capsule makes an overlap most likely; the ring test alone checks
    // only the centre point, so without the capsule check a few percent of draws overlap.
    const wide = enemyDefsById().get("tank_bulwark");
    if (wide === undefined) throw new Error("tank_bulwark is missing from the enemy catalogue");
    const radius = wide.stats.capsule.radius;
    const h = build();
    const sim = h.sim;
    const stage = sim.world.stage;
    stage.regionIndex = REGION_INDEX;
    stage.regionId = REGION_ID as never;
    // A spot ringed by authored rocks, so many ring draws land near one.
    sim.world.progression.playerX = 6;
    sim.world.progression.playerZ = -52;

    const handle = sim.world.handles.alloc();
    healthStoreFor(sim.world).recordFor(handle).health = 20;
    const store = transformStore(h);
    store.place(idx(handle), { x: 0, z: 0 }, 0);
    const record = attachEnemy(sim.world, handle, 0, 0, SPEED, chaser, spawnCtx);
    Object.assign(record, { capsuleRadiusM: radius, capsuleHeightM: HEIGHT });

    const offenders: string[] = [];
    let drains = 0;
    for (let t = 1; t <= 400; t += 1) {
      sim.world.tick = t;
      record.stuckReleasePending = true;
      SpawnSystem.run(sim, sim.world.input);
      if (record.stuckReleasePending) continue;
      drains += 1;
      const at = store.positionOf(idx(handle));
      if (at === undefined) throw new Error("the entity lost its transform row");
      for (const b of BOXES) {
        if (insideInflated(at.x, at.z, b, radius) && offenders.length < 4) {
          offenders.push(`tick ${t}: (${at.x.toFixed(2)}, ${at.z.toFixed(2)})`);
        }
      }
    }
    expect(drains, "most releases drain").toBeGreaterThan(300);
    expect(offenders, `capsule overlaps a blocker:\n${offenders.join("\n")}`).toHaveLength(0);
  });
});
