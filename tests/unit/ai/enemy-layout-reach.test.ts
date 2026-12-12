/**
 * A chaser reaches the player through each region's chokepoints and up its
 * ramps, and never ends a tick inside a blocker (`R-11.8`, `R-3.10`, `07` §4.4,
 * `DECISIONS.md` D-451). The harness is `enemy-world-collision.test.ts`'s: one
 * `basic_crawler` capsule driven by a straight-line pursuer through the real
 * `EnemyAISystem`, against the authored region.
 */

import { describe, expect, it } from "vitest";
import { idx, type EntityHandle } from "@/core/ecs";
import { makeSim } from "../../harness/make-sim";
import { createFixtureSpec } from "../../harness/content-fixture";
import { attachEnemy } from "@/sim/ai/enemy-ai-registry";
import { EnemyAISystem } from "@/sim/ai/enemy-movement-system";
import { healthStoreFor } from "@/sim/systems/health-system";
import type {
  BehaviourFactory,
  BehaviourInstance,
  BehaviourIntent,
  BehaviourSpawnCtx,
} from "@/sim/ai/behaviours/behaviour";
import { enemyDefsById } from "@/content/enemies";
import { MAP_DEF, requireRegion, type VerdantRegionId } from "@/content/maps/verdant_wilds";
import { MAX_STEP_HEIGHT_M } from "@/content/hazards";
import { BOSS_DEFS } from "@/content/bosses";
import { createBossFsmState, stepBossMovement, stopDistanceFor } from "@/sim/boss";
import type { BossMoveEnv, BossTransformView } from "@/sim/boss";
import { solidsFor } from "@/sim/player";

const def = enemyDefsById().get("basic_crawler");
if (def === undefined) throw new Error("the fixture content carries no basic_crawler row");
const RADIUS = def.stats.capsule.radius;
const HEIGHT = def.stats.capsule.height;
const SPEED = def.stats.moveSpeed;

/** Pursuit budget in ticks: long enough to walk round a wall at `SPEED`. */
const CHASE_TICKS = 1800;
/** How close the chaser must end to the player, metres. */
const REACH_M = 1.0;

const spawnCtx: BehaviourSpawnCtx = {
  def: {} as BehaviourSpawnCtx["def"],
  params: {},
  world: { isAlive: () => true, positionOf: () => ({ x: 0, y: 0, z: 0 }), tick: 0 },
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

interface Case {
  readonly name: string;
  readonly regionId: VerdantRegionId;
  readonly player: { x: number; z: number };
  readonly enemy: { x: number; z: number };
  /** The authored solid the straight line runs into, so the case cannot pass vacuously. */
  readonly through: string;
}

const CASES: readonly Case[] = [
  {
    name: "round a root-ring wall north into the start clearing",
    regionId: "region_verdant_deep" as VerdantRegionId,
    player: { x: 0, z: 0 },
    enemy: { x: 8, z: 20 },
    through: "root_wall_deep_n1",
  },
  {
    name: "round a root-ring wall east into the start clearing",
    regionId: "region_verdant_deep" as VerdantRegionId,
    player: { x: 0, z: 0 },
    enemy: { x: 26, z: -12 },
    through: "root_wall_deep_e2",
  },
  {
    name: "round a root-ring wall south into the start clearing",
    regionId: "region_verdant_deep" as VerdantRegionId,
    player: { x: 0, z: 0 },
    enemy: { x: -12, z: -24 },
    through: "root_wall_deep_s2",
  },
  {
    name: "up the west ramp to the west ledge",
    regionId: "region_verdant_deep" as VerdantRegionId,
    player: { x: -52, z: 4 },
    enemy: { x: -25, z: 4 },
    through: "ramp_deep_west",
  },
];

type Box = { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number };

function boxOf(regionId: VerdantRegionId, id: string): Box | undefined {
  const r = requireRegion(regionId);
  return (r.obstacles.find((o) => o.id === id)?.aabb ??
    r.elevation.find((p) => p.id === id)?.aabb) as Box | undefined;
}

function segmentHitsBox(
  a: { x: number; z: number },
  b: { x: number; z: number },
  box: Box,
): boolean {
  for (let i = 0; i <= 200; i += 1) {
    const t = i / 200;
    const x = a.x + (b.x - a.x) * t;
    const z = a.z + (b.z - a.z) * t;
    if (x > box.minX && x < box.maxX && z > box.minZ && z < box.maxZ) return true;
  }
  return false;
}

function blockers(regionId: VerdantRegionId): Box[] {
  const r = requireRegion(regionId);
  return r.obstacles
    .filter((o) => o.blocksMovement && o.aabb.maxY - r.floorY > MAX_STEP_HEIGHT_M)
    .map((o) => o.aabb as Box);
}

function drive(c: Case): { end: { x: number; z: number }; inside: string[] } {
  const h = makeSim({
    content: createFixtureSpec().build(),
    runSeed: 999,
    mode: "classic",
    creatureId: "emberling",
    difficulty: "Normal",
    answerLevelUps: true,
  });
  const sim = h.sim;
  const stage = sim.world.stage as unknown as { regionIndex: number; regionId: string | undefined };
  stage.regionIndex = MAP_DEF.regionOrder.indexOf(c.regionId) + 1;
  stage.regionId = c.regionId as never;
  sim.world.progression.playerX = c.player.x;
  sim.world.progression.playerZ = c.player.z;

  const handle = sim.world.handles.alloc();
  healthStoreFor(sim.world).recordFor(handle).health = 20;
  (
    sim.world.stores.byName.get("Velocity") as {
      set(i: number, row: { vx: number; vy: number; vz: number; grounded: number }): void;
    }
  ).set(idx(handle), { vx: 0, vy: 0, vz: 0, grounded: 0 });
  const store = sim.world.stores.byName.get("Transform") as unknown as {
    place(index: number, position: { x: number; z: number }, rotY: number): void;
    positionOf(index: number): { x: number; z: number } | undefined;
  };
  store.place(idx(handle), { x: c.enemy.x, z: c.enemy.z }, 0);
  const record = attachEnemy(sim.world, handle, c.enemy.x, c.enemy.z, SPEED, chaser, spawnCtx);
  Object.assign(record, { capsuleRadiusM: RADIUS, capsuleHeightM: HEIGHT });

  const boxes = blockers(c.regionId);
  const inside: string[] = [];
  let end = { x: c.enemy.x, z: c.enemy.z };
  for (let t = 1; t <= CHASE_TICKS; t += 1) {
    sim.world.tick = t;
    EnemyAISystem.run(sim, sim.world.input);
    const at = store.positionOf(idx(handle));
    if (at === undefined) throw new Error("the enemy lost its transform row");
    end = { x: at.x, z: at.z };
    for (const b of boxes) {
      // The capsule is round: at a box corner its centre sits inside the square-inflated footprint
      // without touching the box, so the test is the true capsule-to-box distance (5 mm tolerance).
      const ex = Math.max(b.minX - end.x, 0, end.x - b.maxX);
      const ez = Math.max(b.minZ - end.z, 0, end.z - b.maxZ);
      if (inside.length < 4 && ex * ex + ez * ez < (RADIUS - 0.005) * (RADIUS - 0.005)) {
        inside.push(`tick ${t}: (${end.x.toFixed(2)}, ${end.z.toFixed(2)})`);
      }
    }
  }
  return { end, inside };
}

describe("enemies reach the player across the authored layouts (07 §4.4, D-451)", () => {
  for (const c of CASES) {
    it(`${c.regionId}: ${c.name}`, () => {
      const box = boxOf(c.regionId, c.through);
      expect(box, `${c.through} is authored`).toBeDefined();
      expect(segmentHitsBox(c.enemy, c.player, box!), "the straight line meets the feature").toBe(
        true,
      );
      const { end, inside } = drive(c);
      expect(inside, `the chaser entered a blocker:\n${inside.join("\n")}`).toEqual([]);
      let d = Math.sqrt((end.x - c.player.x) ** 2 + (end.z - c.player.z) ** 2);
      // A player on a tall platform is reached at its edge (an enemy walks round it, and the attack
      // range is measured to the footprint's edge; see enemy-vs-tall-solids.test.ts).
      for (const p of requireRegion(c.regionId).elevation) {
        const a = p.aabb as Box;
        if (p.isRamp || a.maxY <= MAX_STEP_HEIGHT_M) continue;
        if (c.player.x < a.minX || c.player.x > a.maxX) continue;
        if (c.player.z < a.minZ || c.player.z > a.maxZ) continue;
        const ex = Math.max(a.minX - end.x, 0, end.x - a.maxX);
        const ez = Math.max(a.minZ - end.z, 0, end.z - a.maxZ);
        d = Math.min(d, Math.sqrt(ex * ex + ez * ez));
      }
      expect(d, `the chaser ended at (${end.x.toFixed(2)}, ${end.z.toFixed(2)})`).toBeLessThan(
        REACH_M,
      );
    });
  }
});

describe.each([
  ["on the stock sweep", false],
  ["on the engine's feelers and slide (D-529)", true],
])(
  "a boss walks into the root ring's clearing from every spawn anchor (R-12.14 (5)) %s",
  (_name, engine) => {
    const deep = requireRegion("region_verdant_deep" as VerdantRegionId);
    const env: BossMoveEnv = engine
      ? { solids: solidsFor(deep), bounds: deep.bounds, region: deep }
      : { solids: solidsFor(deep), bounds: deep.bounds };
    for (const def of BOSS_DEFS) {
      it(`${def.id} reaches playerStart`, () => {
        const stuck: string[] = [];
        for (const a of deep.spawnAnchors) {
          const pos = { x: a.x, z: a.z };
          const view: BossTransformView = {
            xzOf: (_i, out) => {
              out.x = pos.x;
              out.z = pos.z;
              return true;
            },
            moveTo: (_i, nx, nz) => {
              pos.x = nx;
              pos.z = nz;
            },
            setFacing: () => {},
          };
          const fsm = createBossFsmState(def, 1000);
          fsm.state = "ACTIVE";
          const reach = stopDistanceFor(def, 1);
          const target = deep.playerStart;
          for (let t = 0; t < 6000; t += 1) {
            if (Math.hypot(target.x - pos.x, target.z - pos.z) <= reach + 1e-6) break;
            stepBossMovement(view, 1, def, fsm, target.x, target.z, 1, env);
          }
          const d = Math.hypot(target.x - pos.x, target.z - pos.z);
          if (d > reach + 0.5)
            stuck.push(`from (${a.x}, ${a.z}) stuck at (${pos.x.toFixed(1)}, ${pos.z.toFixed(1)})`);
        }
        expect(stuck).toEqual([]);
      });
    }
  },
);
