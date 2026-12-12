/**
 * `R-11.8`, `R-3.10`, `R-2.4` (`06` §4.3, §4.4): enemy movement consults the
 * authored world.
 *
 * A chaser whose desired push points through an authored obstacle must end every
 * tick **outside** the obstacle inflated by its own capsule (`R-3.10`'s slide,
 * `R-11.8`'s "move around it"), and a chaser whose desired push points past the
 * arena edge must stay inside `bounds` inset by its radius (`R-2.4` — the clamp
 * that keeps the player in bounds guards enemies too, `06` §4.4).
 *
 * Collider AABBs are **read from the authored region** at test time, never
 * hardcoded, so a map edit moves the test with the map. The control in both
 * directions is the same scenario with the region unset: with no world geometry
 * the enemy walks straight to the player, which proves the assertions measure
 * the colliders rather than the harness.
 *
 * Both repro cases fail while the movement system writes the pursuit position
 * through solid geometry (`06` §4.3's gap). The control passes before and after.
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
import { enemyDefsById } from "@/content/enemies";
import { loadRegion, type VerdantRegionId } from "@/content/maps/verdant_wilds";
import { MAX_STEP_HEIGHT_M } from "@/content/hazards";

/** The region whose authored colliders the repro cases drive through. */
const REGION_ID = "region_verdant_deep" as VerdantRegionId;
/** Its position in the map's region order. */
const REGION_INDEX = 2;

/** The crawler's authored stat row: its capsule is the collision shape under test (`R-11.2`, `R-2.7`). */
const def = enemyDefsById().get("basic_crawler");
if (def === undefined) throw new Error("the fixture content carries no basic_crawler row");
const RADIUS = def.stats.capsule.radius;
const HEIGHT = def.stats.capsule.height;
const SPEED = def.stats.moveSpeed;

/** Ticks per second, for the budget constants' units only — no timing reads. */
const CHASE_TICKS = 420;
/** Hair used to keep a position that rests exactly on the inflated face legal. */
const EPS_HAIR = 1e-9;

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

/**
 * The boxes the movement sweep treats as blockers for an enemy: moving obstacles, minus
 * auto-step heights (`R-2.5`) and minus overhead volumes a standing capsule never reaches.
 * Platforms are walkable surfaces an enemy crosses (`07` §4.4), so they are not blockers.
 */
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

/** Asserts a planned standing point sits clear of every blocker. */
function expectClearPoint(x: number, z: number, label: string): void {
  for (const b of BOXES) {
    expect(insideInflated(x, z, b), `${label} (${x}, ${z}) lands inside a blocker`).toBe(false);
  }
}

// --- harness (the `enemy-movement.test.ts` pattern) -------------------------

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

/**
 * A chaser: desired velocity straight at the player (`06` §3.3's `pursue_melee`
 * intent, inlined so the repro owns its own desire and no behaviour-side gate
 * stands between the push and the movement system).
 */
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

interface Scenario {
  readonly playerX: number;
  readonly playerZ: number;
  readonly enemyX: number;
  readonly enemyZ: number;
  readonly withRegion: boolean;
}

/** Builds the world, parks the player, places one chaser, and drives it. */
function driveChase(
  scenario: Scenario,
  ticks: number,
  onTick: (x: number, z: number, tick: number) => void,
): { x: number; z: number } {
  const h = build();
  const sim = h.sim;
  const stage = sim.world.stage as unknown as { regionIndex: number; regionId: string | undefined };
  if (scenario.withRegion) {
    stage.regionIndex = REGION_INDEX;
    stage.regionId = REGION_ID as never;
  } else {
    // The run bootstrap loads a starting region; the control clears it so the enemy
    // really walks with no authored surface.
    stage.regionIndex = -1;
    stage.regionId = undefined;
  }
  sim.world.progression.playerX = scenario.playerX;
  sim.world.progression.playerZ = scenario.playerZ;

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
  store.place(idx(handle), { x: scenario.enemyX, z: scenario.enemyZ }, 0);
  const record = attachEnemy(
    sim.world,
    handle,
    scenario.enemyX,
    scenario.enemyZ,
    SPEED,
    chaser,
    spawnCtx,
  );
  // The authored capsule, delivered the way the spawn drain will author it.
  Object.assign(record, { capsuleRadiusM: RADIUS, capsuleHeightM: HEIGHT });
  expect(aiRecordFor(sim.world, handle), "the record is attached").toBe(record);

  let last = { x: scenario.enemyX, z: scenario.enemyZ };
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

describe("enemy movement respects authored solids and bounds (R-11.8, R-3.10, R-2.4)", () => {
  it("a chaser whose lane runs through an authored boulder never ends a tick inside it", () => {
    const boulder = region.obstacles.find((o) => o.id === "rock_deep_05" && o.blocksMovement);
    expect(boulder, "the authored region carries a blocking rock_deep_05").toBeDefined();
    const box = boulder!.aabb as Box;
    const centreZ = (box.minZ + box.maxZ) / 2;
    const scenario: Scenario = {
      playerX: box.maxX + 3,
      playerZ: centreZ,
      enemyX: box.minX - 8,
      enemyZ: centreZ,
      withRegion: true,
    };
    expectClearPoint(scenario.enemyX, scenario.enemyZ, "the enemy spawn");
    expectClearPoint(scenario.playerX, scenario.playerZ, "the player stand");

    const offenders: string[] = [];
    driveChase(scenario, CHASE_TICKS, (x, z, t) => {
      for (const b of BOXES) {
        if (insideInflated(x, z, b) && offenders.length < 4) {
          offenders.push(
            `tick ${t}: (${x.toFixed(2)}, ${z.toFixed(2)}) inside ${b.minX}..${b.maxX} × ${b.minZ}..${b.maxZ}`,
          );
        }
      }
    });
    expect(
      offenders,
      `enemy walked through authored blockers:\n${offenders.join("\n")}`,
    ).toHaveLength(0);
  });

  it("a chaser pursuing past the arena edge stays inside bounds inset by its radius (R-2.4)", () => {
    const bounds = region.bounds;
    const scenario: Scenario = {
      playerX: bounds.minX + 0.1,
      playerZ: 30,
      enemyX: bounds.minX + 10,
      enemyZ: 30,
      withRegion: true,
    };
    expectClearPoint(scenario.enemyX, scenario.enemyZ, "the enemy spawn");
    expectClearPoint(scenario.playerX, scenario.playerZ, "the player stand");

    const limit = bounds.minX + RADIUS - EPS_HAIR;
    let breach: string | undefined;
    driveChase(scenario, CHASE_TICKS, (x, _z, t) => {
      if (breach === undefined && x < limit)
        breach = `tick ${t}: x ${x.toFixed(3)} < ${limit.toFixed(3)}`;
    });
    expect(breach, `enemy crossed the keep-in bounds:\n${breach ?? ""}`).toBeUndefined();
  });

  it("a chaser walks round a tall platform and presses against its edge, where the player on it is in reach", () => {
    const platform = region.elevation.find((p) => p.id === "plat_deep_north");
    expect(platform, "the authored region carries plat_deep_north").toBeDefined();
    const box = platform!.aabb as Box;
    expect(box.maxY - region.floorY, "the platform is taller than a step").toBeGreaterThan(
      MAX_STEP_HEIGHT_M,
    );
    const centreX = (box.minX + box.maxX) / 2;
    const scenario: Scenario = {
      playerX: centreX,
      playerZ: (box.minZ + box.maxZ) / 2,
      enemyX: centreX,
      enemyZ: box.minZ - 8,
      withRegion: true,
    };
    expectClearPoint(scenario.enemyX, scenario.enemyZ, "the enemy spawn");

    const end = driveChase(scenario, CHASE_TICKS, () => {});
    // the chaser does not climb or pass through it: its centre stays outside the footprint, at the edge
    const inside = end.x > box.minX && end.x < box.maxX && end.z > box.minZ && end.z < box.maxZ;
    expect(inside, "the chaser does not walk through the platform").toBe(false);
    const gapX = Math.max(box.minX - end.x, 0, end.x - box.maxX);
    const gapZ = Math.max(box.minZ - end.z, 0, end.z - box.maxZ);
    expect(Math.sqrt(gapX * gapX + gapZ * gapZ), "the chaser reaches the edge").toBeLessThan(1);
  });

  it("control: with no region set the same lane is unobstructed and the chaser reaches the player", () => {
    const boulder = region.obstacles.find((o) => o.id === "rock_deep_05" && o.blocksMovement);
    expect(boulder, "the authored region carries a blocking rock_deep_05").toBeDefined();
    const box = boulder!.aabb as Box;
    const centreZ = (box.minZ + box.maxZ) / 2;
    const scenario: Scenario = {
      playerX: box.maxX + 3,
      playerZ: centreZ,
      enemyX: box.minX - 8,
      enemyZ: centreZ,
      withRegion: false,
    };

    const end = driveChase(scenario, CHASE_TICKS, () => {});
    const dx = end.x - scenario.playerX;
    const dz = end.z - scenario.playerZ;
    expect(
      Math.sqrt(dx * dx + dz * dz),
      "without world geometry the chaser walks the whole lane",
    ).toBeLessThan(0.75);
  });
});
