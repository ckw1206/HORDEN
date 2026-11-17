/**
 * `R-11.8`'s avoidance limb (`06` §4.3): when the forward probe is blocked, the
 * steering system's avoidance term must actually steer — an enemy head-on into a
 * wall face acquires **lateral** motion along the face (a slide around it), not
 * a freeze.
 *
 * Case 1 parks the player behind a wide authored wall so pure pursuit is head-on
 * blocked, and asserts the enemy travels along the face while never crossing it.
 * Case 2 pins the pure-function seam: `steerWithSeparation` honours
 * `blocked/avoidX/avoidZ` exactly as `06` §4.3's term 3 specifies — the term is
 * present when blocked with a tangent, and bit-identically absent otherwise.
 *
 * The control mirrors case 1 with the region unset: with no world geometry the
 * chaser walks straight to the player, so the repro measures the collider.
 *
 * Case 1 fails while the movement system hardwires `blocked` to `false` (the
 * avoidance term can never enter, `06` §4.3's gap); case 2 holds at every step.
 */

import { describe, expect, it } from "vitest";
import { idx, type EntityHandle } from "@/core/ecs";
import { makeSim, type SimHarness } from "../../harness/make-sim";
import { createFixtureSpec } from "../../harness/content-fixture";
import { aiRecordFor, attachEnemy } from "@/sim/ai/enemy-ai-registry";
import { EnemyAISystem } from "@/sim/ai/enemy-movement-system";
import { healthStoreFor } from "@/sim/systems/health-system";
import type {
  BehaviourFactory,
  BehaviourSpawnCtx,
  BehaviourInstance,
  BehaviourIntent,
} from "@/sim/ai/behaviours/behaviour";
import {
  DEFAULT_STEER_WEIGHTS,
  steerWithSeparation,
  type MutableSteerResult,
  type SteerInput,
} from "@/sim/ai/steering";
import { enemyDefsById } from "@/content/enemies";
import { loadRegion, type VerdantRegionId } from "@/content/maps/verdant_wilds";
import { MAX_STEP_HEIGHT_M } from "@/content/hazards";

const REGION_ID = "region_verdant_deep" as VerdantRegionId;
const REGION_INDEX = 2;

const def = enemyDefsById().get("basic_crawler");
if (def === undefined) throw new Error("the fixture content carries no basic_crawler row");
const RADIUS = def.stats.capsule.radius;
const HEIGHT = def.stats.capsule.height;
const SPEED = def.stats.moveSpeed;

/** Ticks of chase: seconds of steering, well past the probe's onset. */
const CHASE_TICKS = 420;
/** Lateral travel along the face that proves a slide, not a freeze. */
const LATERAL_M = 0.5;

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

/** The blockers a ground capsule sees: `R-2.5` steps and overhead volumes are skipped. */
function blockingBoxes(): Box[] {
  const boxes: Box[] = [];
  for (const obstacle of region.obstacles) {
    if (obstacle.blocksMovement) boxes.push(obstacle.aabb as Box);
  }
  for (const platform of region.elevation) {
    if (!platform.isRamp) boxes.push(platform.aabb as Box);
  }
  return boxes.filter(
    (b) => b.maxY - region.floorY > MAX_STEP_HEIGHT_M && region.floorY + HEIGHT > b.minY,
  );
}

const BOXES = blockingBoxes();

/**
 * Whether the capsule's centre is closer to the box than its radius (5 mm tolerance): the true
 * round-capsule overlap. At a box corner a capsule sits inside the square-inflated footprint
 * without touching the box, so the square test would flag a legal slide round a corner.
 */
function insideInflated(x: number, z: number, b: Box): boolean {
  const ex = Math.max(b.minX - x, 0, x - b.maxX);
  const ez = Math.max(b.minZ - z, 0, z - b.maxZ);
  const reach = RADIUS - 0.005;
  return ex * ex + ez * ez < reach * reach;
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

/** A chaser: desired velocity straight at the player (`06` §3.3's intent, inlined). */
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

function driveChase(
  playerX: number,
  playerZ: number,
  enemyX: number,
  enemyZ: number,
  withRegion: boolean,
  ticks: number,
  onTick: (x: number, z: number, tick: number) => void,
): { x: number; z: number } {
  const h = build();
  const sim = h.sim;
  const stage = sim.world.stage as unknown as { regionIndex: number; regionId: string | undefined };
  if (withRegion) {
    stage.regionIndex = REGION_INDEX;
    stage.regionId = REGION_ID as never;
  } else {
    // The run bootstrap loads a starting region; the control clears it so the enemy
    // really walks with no authored surface.
    stage.regionIndex = -1;
    stage.regionId = undefined;
  }
  sim.world.progression.playerX = playerX;
  sim.world.progression.playerZ = playerZ;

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
  store.place(idx(handle), { x: enemyX, z: enemyZ }, 0);
  const record = attachEnemy(sim.world, handle, enemyX, enemyZ, SPEED, chaser, spawnCtx);
  Object.assign(record, { capsuleRadiusM: RADIUS, capsuleHeightM: HEIGHT });
  expect(aiRecordFor(sim.world, handle), "the record is attached").toBe(record);

  let last = { x: enemyX, z: enemyZ };
  for (let t = 1; t <= ticks; t += 1) {
    sim.world.tick = t;
    EnemyAISystem.run(sim, sim.world.input);
    const at = store.positionOf(idx(handle));
    if (at === undefined) throw new Error("the enemy lost its transform row");
    last = { x: at.x, z: at.z };
    onTick(last.x, last.z, t);
  }
  return last;
}

describe("R-11.8's avoidance limb steers around a blocked face (06 §4.3)", () => {
  it("a chaser head-on into a wide authored wall slides along it and never crosses the face", () => {
    const wall = region.obstacles.find((o) => o.id === "rock_deep_01" && o.blocksMovement);
    expect(wall, "the authored region carries a blocking rock_deep_01").toBeDefined();
    const box = wall!.aabb as Box;
    const midX = (box.minX + box.maxX) / 2;
    const faceZ = box.maxZ + RADIUS;
    const enemyX = midX;
    const enemyZ = box.maxZ + 2.5;
    const playerX = midX;
    const playerZ = box.minZ + 1;
    for (const b of BOXES) {
      expect(insideInflated(enemyX, enemyZ, b), "the enemy spawn is clear").toBe(false);
    }

    const crossings: string[] = [];
    driveChase(playerX, playerZ, enemyX, enemyZ, true, CHASE_TICKS, (x, z, t) => {
      // While the enemy stands within the wall's x span it may not be past the face.
      const inSpan = x > box.minX && x < box.maxX;
      if (inSpan && z < faceZ - 1e-6 && crossings.length < 4) {
        crossings.push(
          `tick ${t}: (${x.toFixed(2)}, ${z.toFixed(2)}) crossed face z=${faceZ.toFixed(2)}`,
        );
      }
    });
    expect(crossings, `enemy walked through the wall face:\n${crossings.join("\n")}`).toHaveLength(
      0,
    );

    const end = driveChase(playerX, playerZ, enemyX, enemyZ, true, CHASE_TICKS, () => {});
    // The slide: real lateral displacement along the face (`06` §4.3: "move around it").
    expect(
      Math.abs(end.x - enemyX),
      `no lateral slide: x moved ${(end.x - enemyX).toFixed(4)} m`,
    ).toBeGreaterThanOrEqual(LATERAL_M);
  });

  it("control: with no region set the same chaser walks straight to the player", () => {
    const wall = region.obstacles.find((o) => o.id === "rock_deep_01" && o.blocksMovement);
    expect(wall, "the authored region carries a blocking rock_deep_01").toBeDefined();
    const box = wall!.aabb as Box;
    const midX = (box.minX + box.maxX) / 2;

    const end = driveChase(midX, box.minZ + 1, midX, box.maxZ + 2.5, false, CHASE_TICKS, () => {});
    const dx = end.x - midX;
    const dz = end.z - (box.minZ + 1);
    expect(
      Math.sqrt(dx * dx + dz * dz),
      "without world geometry the chaser reaches the player",
    ).toBeLessThan(0.75);
  });

  it("steerWithSeparation honours the avoidance trio exactly (06 §4.3 term 3)", () => {
    const base: SteerInput = {
      selfX: 0,
      selfZ: 0,
      moveSpeed: SPEED,
      desiredX: 0,
      desiredZ: -1,
      neighbours: [],
      blocked: false,
      avoidX: 0,
      avoidZ: 0,
      weights: DEFAULT_STEER_WEIGHTS,
    };
    const out = (): MutableSteerResult => ({ velX: 0, velZ: 0, dirX: 0, dirZ: 0 });

    const unblocked = steerWithSeparation(base, 0, 0, out());

    // `blocked` alone (a zero tangent) must not change the arithmetic by one bit.
    const blockedNoTangent = steerWithSeparation({ ...base, blocked: true }, 0, 0, out());
    expect(blockedNoTangent.velX).toBe(unblocked.velX);
    expect(blockedNoTangent.velZ).toBe(unblocked.velZ);
    expect(blockedNoTangent.dirX).toBe(unblocked.dirX);
    expect(blockedNoTangent.dirZ).toBe(unblocked.dirZ);
    expect(unblocked.dirX).toBe(0);

    // A lateral tangent while blocked tilts the steer sideways.
    const avoided = steerWithSeparation(
      { ...base, blocked: true, avoidX: 1, avoidZ: 0 },
      0,
      0,
      out(),
    );
    expect(avoided.dirX, "the avoidance term enters while blocked").toBeGreaterThan(0);
    expect(Math.abs(avoided.velX)).toBeGreaterThan(Math.abs(unblocked.velX) * 0.5);
  });
});
