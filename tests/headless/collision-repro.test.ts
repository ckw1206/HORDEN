/**
 * Collision repros: a body must never end up on the far side of an authored solid.
 *
 * Every scenario is data (a seed, a region id and positions) and every assertion has one shape:
 * the body's trace never reaches the far side of, or inside, solid X. `driveEnemy` and
 * `driveProjectile` are the only code that knows the collision system; the file runs every
 * scenario twice, once on the custom system and once with the engine's static world installed
 * behind the enemy-move seam (`DECISIONS.md` D-528). The custom run keeps its `it.fails` marks;
 * the engine run asserts every scenario plainly except PLATFORM, which stays an expected failure on
 * both backends (D-529: enemies ignore a platform's side).
 *
 * `it.fails` marks a scenario that reproduces a bug present today: the test passes while the
 * bug exists and starts failing once it is fixed, at which point drop the `.fails`.
 *   - SPAWN_MARGIN, SPAWN_CENTRE  : an enemy placed within its capsule radius of a solid, or
 *     inside it, walks through (`sim/world/sweep.ts` ignores a box the mover already overlaps).
 *   - DIRECTOR_SPAWN              : was a bug (the director was fed a stub surface with no
 *     obstacles); fixed, so it is a plain test now.
 *   - PLATFORM                    : an enemy crosses a raised platform at y = 0 (`enemySolidsFor`
 *     drops platforms and no enemy y is written).
 *   - PROJECTILE                  : was a bug (`worldHit` was hard-coded false); fixed, a plain
 *     test now.
 * LEGAL_START and DIRECTOR_SPAWN pass today and guard against regressions.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { idx, type EntityHandle } from "@/core/ecs";
import { makeSim } from "../harness/make-sim";
import { createFixtureSpec } from "../harness/content-fixture";
import { aiRecordsFor, attachEnemy } from "@/sim/ai/enemy-ai-registry";
import { EnemyAISystem } from "@/sim/ai/enemy-movement-system";
import { healthStoreFor } from "@/sim/systems/health-system";
import { ProjectileSystem, projectileStoreFor } from "@/sim/systems/projectile-system";
import { createSpawnTemplate } from "@/sim/combat/projectile-store";
import type {
  BehaviourFactory,
  BehaviourInstance,
  BehaviourIntent,
  BehaviourSpawnCtx,
} from "@/sim/ai/behaviours/behaviour";
import { MAP_DEFS, requireRegion } from "@/content/maps";
import { MAX_STEP_HEIGHT_M } from "@/content/hazards";
import { enemyMoveBackend, setEnemyMoveBackend } from "@/sim/world";
import { EngineEnemyMoveBackend, initPhysics } from "@/sim/physics";

/** Which collision system the scenarios below run on; set by the backend loop at the end of the file. */
let engineOn = false;
const engineBackend = new EngineEnemyMoveBackend();

// --- scenario data --------------------------------------------------------------------------

interface Xz {
  readonly x: number;
  readonly z: number;
}

/** A body that starts at `from` and heads for `to` through `solidId`. */
interface WalkScenario {
  readonly name: string;
  readonly seed: number;
  readonly regionId: string;
  readonly solidId: string;
  readonly from: Xz;
  readonly to: Xz;
  readonly radiusM: number;
  readonly speedMps: number;
  readonly ticks: number;
  /** Ticks the body may spend overlapping the solid before it counts (a start inside the capsule margin, or inside the solid). */
  readonly graceTicks?: number;
  /** Judge against the solid grown by `radiusM` (true, the default) or the solid's own footprint. */
  readonly inflated?: boolean;
}

interface Box {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly minZ: number;
  readonly maxZ: number;
}

const SEED = 999;
const RADIUS_M = 0.4;
const HEIGHT_M = 1.2;
// The regions as played: the authored record plus the colliders of its big props.
const regions = MAP_DEFS.flatMap((m) =>
  m.regionOrder.map((id) => ({
    region: requireRegion(id),
    regionIndex: m.regionOrder.indexOf(id) + 1,
  })),
);

function blockers(region: (typeof regions)[number]["region"]): { id: string; box: Box }[] {
  return region.obstacles
    .filter((o) => o.blocksMovement && o.aabb.maxY - region.floorY > MAX_STEP_HEIGHT_M)
    .map((o) => ({ id: o.id, box: o.aabb as Box }));
}

function inBounds(region: (typeof regions)[number]["region"], p: Xz): boolean {
  const b = region.bounds;
  return p.x > b.minX + 1 && p.x < b.maxX - 1 && p.z > b.minZ + 1 && p.z < b.maxZ - 1;
}

/** West-to-east and south-to-north crossings of a blocker, starting `startOffsetM` outside the near face. */
function crossings(
  tag: string,
  startOffsetM: number,
  pick: (all: { id: string; box: Box }[]) => { id: string; box: Box }[],
  speedMps: number,
  extra: Partial<WalkScenario> = {},
): { regionId: string; scenarios: WalkScenario[] }[] {
  return regions.map(({ region }) => {
    const all = blockers(region);
    const scenarios: WalkScenario[] = [];
    for (const { id, box } of pick(all)) {
      const cx = (box.minX + box.maxX) / 2;
      const cz = (box.minZ + box.maxZ) / 2;
      const legs: [Xz, Xz][] = [
        [
          { x: box.minX - startOffsetM, z: cz },
          { x: box.maxX + 4, z: cz },
        ],
        [
          { x: cx, z: box.minZ - startOffsetM },
          { x: cx, z: box.maxZ + 4 },
        ],
      ];
      for (const [from, to] of legs) {
        if (!inBounds(region, from) || !inBounds(region, to)) continue;
        // a start or goal that sits in another blocker would test that blocker, not this one
        const clutter = all.some(
          (o) =>
            o.id !== id &&
            [from, to].some(
              (p) =>
                p.x > o.box.minX - 1 &&
                p.x < o.box.maxX + 1 &&
                p.z > o.box.minZ - 1 &&
                p.z < o.box.maxZ + 1,
            ),
        );
        if (clutter) continue;
        scenarios.push({
          name: `${tag} ${id} from (${from.x}, ${from.z})`,
          seed: SEED,
          regionId: region.id,
          solidId: id,
          from,
          to,
          radiusM: RADIUS_M,
          speedMps,
          ticks: 700,
          ...extra,
        });
      }
    }
    return { regionId: region.id, scenarios };
  });
}

// --- the adapter: the only code that touches the current sim --------------------------------

interface Trace {
  /** Position of the body after each tick. */
  readonly positions: { x: number; y: number; z: number }[];
}

const spawnCtx: BehaviourSpawnCtx = {
  def: {} as BehaviourSpawnCtx["def"],
  params: {},
  world: { isAlive: () => true, positionOf: () => ({ x: 0, y: 0, z: 0 }), tick: 0 },
  rng: { nextFloat: () => 0.5 },
};

const chaser =
  (speed: number): BehaviourFactory =>
  (): BehaviourInstance => ({
    kind: "pursue_melee",
    init(): void {},
    exit(): void {},
    think(_h: EntityHandle, input): BehaviourIntent {
      const dx = input.playerPos.x - input.selfPos.x;
      const dz = input.playerPos.z - input.selfPos.z;
      const len = Math.sqrt(dx * dx + dz * dz);
      if (len < 1e-9)
        return {
          desiredVelocity: { x: 0, y: 0, z: 0 },
          facing: { x: 1, y: 0, z: 0 },
          attack: null,
        };
      return {
        desiredVelocity: { x: (dx / len) * speed, y: 0, z: (dz / len) * speed },
        facing: { x: dx / len, y: 0, z: dz / len },
        attack: null,
      };
    },
  });

function simIn(seed: number, regionId: string) {
  const entry = regions.find((r) => r.region.id === regionId)!;
  const h = makeSim({
    content: createFixtureSpec().build(),
    runSeed: seed,
    mode: "classic",
    creatureId: "emberling",
    difficulty: "Normal",
    answerLevelUps: true,
  });
  const stage = h.sim.world.stage as unknown as { regionIndex: number; regionId: string };
  stage.regionIndex = entry.regionIndex;
  stage.regionId = regionId;
  return h;
}

/** Walk one enemy chaser from `from` toward `to` (the player stands at `to`) through the real EnemyAISystem. */
function driveEnemy(s: WalkScenario): Trace {
  const h = simIn(s.seed, s.regionId);
  const sim = h.sim;
  sim.world.progression.playerX = s.to.x;
  sim.world.progression.playerZ = s.to.z;
  const handle = sim.world.handles.alloc();
  healthStoreFor(sim.world).recordFor(handle).health = 20;
  (
    sim.world.stores.byName.get("Velocity") as {
      set(i: number, row: { vx: number; vy: number; vz: number; grounded: number }): void;
    }
  ).set(idx(handle), { vx: 0, vy: 0, vz: 0, grounded: 0 });
  const store = sim.world.stores.byName.get("Transform") as unknown as {
    place(i: number, p: Xz, rotY: number): void;
    get(i: number): Record<string, number> | undefined;
  };
  store.place(idx(handle), s.from, 0);
  const record = attachEnemy(
    sim.world,
    handle,
    s.from.x,
    s.from.z,
    s.speedMps,
    chaser(s.speedMps),
    spawnCtx,
  );
  Object.assign(record, { capsuleRadiusM: s.radiusM, capsuleHeightM: HEIGHT_M });
  const positions: Trace["positions"] = [];
  for (let t = 1; t <= s.ticks; t += 1) {
    sim.world.tick = t;
    EnemyAISystem.run(sim, sim.world.input);
    const row = store.get(idx(handle))!;
    positions.push({ x: row["x"]!, y: row["y"] ?? 0, z: row["z"]! });
  }
  return { positions };
}

/** The engine adapter for a straight shot: a swept 0.15 m sphere per tick against the static world, stopping at the first hit. */
function driveProjectileEngine(s: WalkScenario): Trace {
  const region = requireRegion(s.regionId as Parameters<typeof requireRegion>[0]);
  const world = engineBackend.worldFor(region, region.bounds);
  const shotHeight = Math.min(1, obstacleBox(s).maxY / 2);
  const dx = s.to.x - s.from.x;
  const dz = s.to.z - s.from.z;
  const len = Math.sqrt(dx * dx + dz * dz);
  const stepX = ((dx / len) * s.speedMps) / 60;
  const stepZ = ((dz / len) * s.speedMps) / 60;
  const positions: Trace["positions"] = [];
  let x = s.from.x;
  let z = s.from.z;
  for (let t = 1; t <= s.ticks; t += 1) {
    if (world.castSphere(x, shotHeight, z, x + stepX, z + stepZ, 0.15)) break;
    x += stepX;
    z += stepZ;
    positions.push({ x, y: shotHeight, z });
  }
  return { positions };
}

/** Fire one player projectile from `from` toward `to`; the trace is where it is each tick until it despawns. */
function driveProjectile(s: WalkScenario): Trace {
  if (engineOn) return driveProjectileEngine(s);
  const h = simIn(s.seed, s.regionId);
  const sim = h.sim;
  const store = projectileStoreFor(sim.world);
  // fired at chest height, or at half the solid's height when it is lower (a low rock is shot over)
  const shotHeight = Math.min(1, obstacleBox(s).maxY / 2);
  const dx = s.to.x - s.from.x;
  const dz = s.to.z - s.from.z;
  const len = Math.sqrt(dx * dx + dz * dz);
  const owner = sim.world.handles.alloc();
  const spawn = createSpawnTemplate();
  Object.assign(spawn, {
    ownerHandle: owner,
    ownerFaction: "player",
    behaviorKind: "straight",
    position: { x: s.from.x, y: shotHeight, z: s.from.z },
    velocity: { x: (dx / len) * s.speedMps, y: 0, z: (dz / len) * s.speedMps },
    lifetimeTicks: s.ticks,
    pierceRemaining: 0,
    homingTarget: null,
    ballistic: false,
    damage: { baseDamage: 1, element: "Physical", critEligible: false, bypassShield: false },
  });
  const projectile = store.spawn(spawn);
  const positions: Trace["positions"] = [];
  if (projectile === null) throw new Error("projectile pool refused the spawn");
  for (let t = 1; t <= s.ticks; t += 1) {
    sim.world.tick = t;
    ProjectileSystem.run(sim, sim.world.input);
    let alive = false;
    store.forEachLive((p) => {
      if (p === projectile) {
        alive = true;
        positions.push({ x: p.position.x, y: p.position.y, z: p.position.z });
      }
    });
    if (!alive) break;
  }
  return { positions };
}

// --- the one assertion shape ----------------------------------------------------------------

/** First tick at which the trace is inside the solid grown by `radiusM` (or, for a straight flight, beyond its far face); -1 if never. */
function firstOnOrPastSolid(
  trace: Trace,
  box: Box,
  s: WalkScenario,
  ignoreY = false,
  useFarSide = false,
): number {
  const alongX = Math.abs(s.to.x - s.from.x) >= Math.abs(s.to.z - s.from.z);
  for (let i = 0; i < trace.positions.length; i += 1) {
    const p = trace.positions[i]!;
    const r = s.inflated === false ? 0 : s.radiusM;
    // The engine's capsule is round: at a box corner it sits inside the square-inflated footprint
    // without touching the box. Judge the engine run by the true capsule-to-box distance (5 mm
    // tolerance); the custom sweep is axis-aligned and keeps the square test.
    const ex = Math.max(box.minX - p.x, 0, p.x - box.maxX);
    const ez = Math.max(box.minZ - p.z, 0, p.z - box.maxZ);
    const rr = r - 0.005;
    const squareInside =
      p.x > box.minX - r + 1e-9 &&
      p.x < box.maxX + r - 1e-9 &&
      p.z > box.minZ - r + 1e-9 &&
      p.z < box.maxZ + r - 1e-9;
    const inside =
      i >= (s.graceTicks ?? 0) &&
      (engineOn && r > 0 && !useFarSide ? ex * ex + ez * ez < rr * rr : squareInside);
    const farSide = alongX
      ? s.to.x > s.from.x
        ? p.x >= box.maxX
        : p.x <= box.minX
      : s.to.z > s.from.z
        ? p.z >= box.maxZ
        : p.z <= box.minZ;
    const belowTop = ignoreY || p.y < box.maxY - 0.01;
    // a chaser may legitimately walk round a solid and stand on its far side; only a straight
    // flight (a projectile) is judged by the far side as well as by being inside
    if ((inside || (useFarSide && farSide)) && belowTop) return i;
  }
  return -1;
}

function expectNeverPast(
  scenarios: WalkScenario[],
  drive: (s: WalkScenario) => Trace,
  boxOf: (s: WalkScenario) => Box,
  ignoreY = false,
  useFarSide = false,
): void {
  expect(scenarios.length, "the scenario set is not empty").toBeGreaterThan(0);
  const bad: string[] = [];
  for (const s of scenarios) {
    const tick = firstOnOrPastSolid(drive(s), boxOf(s), s, ignoreY, useFarSide);
    if (tick >= 0)
      bad.push(`${s.regionId}: ${s.name} reaches or crosses ${s.solidId} at tick ${tick + 1}`);
  }
  expect(bad, bad.slice(0, 6).join("\n")).toEqual([]);
}

const obstacleBox = (s: WalkScenario): Box =>
  regions.find((r) => r.region.id === s.regionId)!.region.obstacles.find((o) => o.id === s.solidId)!
    .aabb as Box;
const elevationBox = (s: WalkScenario): Box =>
  regions.find((r) => r.region.id === s.regionId)!.region.elevation.find((p) => p.id === s.solidId)!
    .aabb as Box;

const BACKENDS = [
  { name: "custom", engine: false },
  { name: "engine", engine: true },
] as const;

for (const backend of BACKENDS) {
  describe(`collision repros on the ${backend.name} backend`, () => {
    const installed = enemyMoveBackend();
    beforeAll(async () => {
      engineOn = backend.engine;
      await initPhysics();
      // The engine run uses the engine mover; the custom run installs none, so the stock slide runs.
      setEnemyMoveBackend(backend.engine ? engineBackend : null);
    });
    afterAll(() => {
      setEnemyMoveBackend(installed);
      engineOn = false;
    });
    /** A scenario that reproduces a bug on the custom system today passes plainly on the engine. */
    const failsToday = (name: string, fn: () => void): void => {
      if (backend.engine) it(name, fn);
      else it.fails(name, fn);
    };

    // --- scenarios ------------------------------------------------------------------------------

    describe("LEGAL_START: an enemy that starts clear of a solid never reaches it (passes today)", () => {
      for (const { regionId, scenarios } of crossings("3 m clear", 3, (all) => all, 8)) {
        it(`${regionId}`, () => expectNeverPast(scenarios, driveEnemy, obstacleBox));
      }
    });

    describe("SPAWN_MARGIN: an enemy 0.1 m outside a face (inside its capsule radius) never gets its centre into the solid (fails today)", () => {
      for (const { regionId, scenarios } of crossings("0.1 m from face", 0.1, (all) => all, 4, {
        inflated: false,
        graceTicks: 1,
      })) {
        failsToday(`${regionId}`, () => expectNeverPast(scenarios, driveEnemy, obstacleBox));
      }
    });

    describe("SPAWN_CENTRE: an enemy placed inside a solid is out of it within 30 ticks (fails today)", () => {
      for (const { region } of regions) {
        const scenarios: WalkScenario[] = blockers(region)
          .map(({ id, box }) => {
            const c = { x: (box.minX + box.maxX) / 2, z: (box.minZ + box.maxZ) / 2 };
            return {
              name: `centre of ${id}`,
              seed: SEED,
              regionId: region.id,
              solidId: id,
              from: { x: box.minX + 0.5, z: c.z },
              to: { x: box.maxX + 4, z: c.z },
              radiusM: RADIUS_M,
              speedMps: 4,
              ticks: 500,
              inflated: false,
              graceTicks: 30,
            };
          })
          .filter((s) => inBounds(region, s.to));
        failsToday(`${region.id}`, () => expectNeverPast(scenarios, driveEnemy, obstacleBox));
      }
    });

    describe("PLATFORM: an enemy does not walk through a raised platform at floor height (passes)", () => {
      for (const { region } of regions) {
        const scenarios: WalkScenario[] = region.elevation
          .filter((p) => !p.isRamp && p.aabb.maxY > MAX_STEP_HEIGHT_M)
          .map((p) => {
            const cz = (p.aabb.minZ + p.aabb.maxZ) / 2;
            return {
              name: `across ${p.id}`,
              seed: SEED,
              regionId: region.id,
              solidId: p.id,
              from: { x: p.aabb.minX - 3, z: cz },
              to: { x: p.aabb.maxX + 3, z: cz },
              radiusM: 0,
              speedMps: 4,
              ticks: 900,
            };
          })
          .filter((s) => inBounds(region, s.from) && inBounds(region, s.to));
        // below the platform top inside its footprint is "through"; standing on top (y at the top) is allowed
        // An enemy sees a platform's side on both backends, so it walks round a tall platform; a hero
        // standing on one stays hittable through the attack-range rule (enemy-vs-tall-solids test).
        it(`${region.id}`, () => expectNeverPast(scenarios, driveEnemy, elevationBox));
      }
    });

    describe("PROJECTILE: a player projectile stops at a blocking obstacle (passes: walls block shots, R-5.11)", () => {
      for (const { regionId, scenarios } of crossings(
        "shot from 3 m",
        3,
        (all) => all.filter((b) => !b.id.startsWith("pond_")),
        30,
      )) {
        it(`${regionId}`, () =>
          expectNeverPast(scenarios, driveProjectile, obstacleBox, true, true));
      }
    });

    describe("DIRECTOR_SPAWN: no enemy the live director spawns starts within its radius of a solid (passes: the director places on the region's surface)", () => {
      const SEEDS = [3, 4, 999];
      for (const { region } of regions) {
        const solids = blockers(region);
        it(`${region.id}`, () => {
          const bad: string[] = [];
          for (const seed of SEEDS) {
            const h = simIn(seed, region.id);
            h.sim.world.progression.playerX = region.playerStart.x;
            h.sim.world.progression.playerZ = region.playerStart.z;
            const transform = h.sim.world.stores.byName.get("Transform") as unknown as {
              positionOf(i: number): Xz | undefined;
            };
            const enemy = h.sim.world.stores.byName.get("Enemy") as { slots(): Iterable<number> };
            const seen = new Set<number>();
            for (let t = 0; t < 3000; t += 1) {
              h.step(1);
              const records = aiRecordsFor(h.sim.world);
              for (const slot of enemy.slots()) {
                const p = transform.positionOf(slot);
                if (p === undefined) continue;
                const r = records[slot]?.capsuleRadiusM ?? RADIUS_M;
                const first = !seen.has(slot);
                seen.add(slot);
                if (!first) continue; // a reused slot is a new spawn only if absent a tick; first sight is enough here
                const hit = solids.find(
                  (o) =>
                    p.x > o.box.minX - r &&
                    p.x < o.box.maxX + r &&
                    p.z > o.box.minZ - r &&
                    p.z < o.box.maxZ + r,
                );
                if (hit !== undefined)
                  bad.push(
                    `seed ${seed} tick ${t}: slot ${slot} spawned at (${p.x.toFixed(2)}, ${p.z.toFixed(2)}) within ${r} m of ${hit.id}`,
                  );
              }
            }
          }
          expect(bad, bad.slice(0, 6).join("\n")).toEqual([]);
        });
      }
    });
  });
}
