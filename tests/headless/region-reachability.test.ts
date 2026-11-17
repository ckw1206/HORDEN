/**
 * `07` §4.4, `06` §4.4, D-451, D-524: every region stays traversable with its prop colliders.
 * A chaser starting at each spawn anchor reaches the player start through the real
 * `EnemyAISystem`; a boss walks from each anchor to the player start through the real boss
 * movement. A blocking prop that walled an anchor off, or a pocket round the start, fails here.
 */

import { describe, expect, it } from "vitest";
import { idx, type EntityHandle } from "@/core/ecs";
import { makeSim } from "../harness/make-sim";
import { createFixtureSpec } from "../harness/content-fixture";
import { attachEnemy } from "@/sim/ai/enemy-ai-registry";
import { EnemyAISystem } from "@/sim/ai/enemy-movement-system";
import { healthStoreFor } from "@/sim/systems/health-system";
import type {
  BehaviourFactory,
  BehaviourInstance,
  BehaviourIntent,
  BehaviourSpawnCtx,
} from "@/sim/ai/behaviours/behaviour";
import { BOSS_DEFS } from "@/content/bosses";
import { MAP_DEFS, requireRegion } from "@/content/maps";
import { createBossFsmState, stepBossMovement, stopDistanceFor } from "@/sim/boss";
import type { BossMoveEnv, BossTransformView } from "@/sim/boss";
import { solidsFor } from "@/sim/player";

const SPEED = 3;
const RADIUS_M = 0.4;
const CHASE_TICKS = 2400;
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
  think(_h: EntityHandle, input): BehaviourIntent {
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

function chase(
  regionId: string,
  regionIndex: number,
  from: { x: number; z: number },
  to: { x: number; z: number },
): number {
  const h = makeSim({
    content: createFixtureSpec().build(),
    runSeed: 7,
    mode: "classic",
    creatureId: "emberling",
    difficulty: "Normal",
    answerLevelUps: true,
  });
  const sim = h.sim;
  const stage = sim.world.stage as unknown as { regionIndex: number; regionId: string };
  stage.regionIndex = regionIndex;
  stage.regionId = regionId;
  sim.world.progression.playerX = to.x;
  sim.world.progression.playerZ = to.z;
  const handle = sim.world.handles.alloc();
  healthStoreFor(sim.world).recordFor(handle).health = 20;
  (
    sim.world.stores.byName.get("Velocity") as {
      set(i: number, row: { vx: number; vy: number; vz: number; grounded: number }): void;
    }
  ).set(idx(handle), { vx: 0, vy: 0, vz: 0, grounded: 0 });
  const store = sim.world.stores.byName.get("Transform") as unknown as {
    place(i: number, p: { x: number; z: number }, rotY: number): void;
    positionOf(i: number): { x: number; z: number } | undefined;
  };
  store.place(idx(handle), from, 0);
  const record = attachEnemy(sim.world, handle, from.x, from.z, SPEED, chaser, spawnCtx);
  Object.assign(record, { capsuleRadiusM: RADIUS_M, capsuleHeightM: 1.2 });
  let nearest = Infinity;
  for (let t = 1; t <= CHASE_TICKS; t += 1) {
    sim.world.tick = t;
    EnemyAISystem.run(sim, sim.world.input);
    const p = store.positionOf(idx(handle))!;
    nearest = Math.min(nearest, Math.hypot(p.x - to.x, p.z - to.z));
    if (nearest <= REACH_M) break;
  }
  return nearest;
}

describe("a chaser from every spawn anchor reaches the player start (07 §4.4)", () => {
  for (const map of MAP_DEFS) {
    for (const id of map.regionOrder) {
      const region = requireRegion(id);
      const regionIndex = map.regionOrder.indexOf(id) + 1;
      it(`${id}`, () => {
        expect(region.spawnAnchors.length).toBeGreaterThan(0);
        const stuck: string[] = [];
        for (const a of region.spawnAnchors) {
          const nearest = chase(id, regionIndex, a, region.playerStart);
          if (nearest > REACH_M)
            stuck.push(`(${a.x}, ${a.z}) got no nearer than ${nearest.toFixed(1)} m`);
        }
        expect(stuck).toEqual([]);
      });
    }
  }
});

describe("a boss walks from every spawn anchor to the player start (R-12.14)", () => {
  for (const map of MAP_DEFS) {
    for (const id of map.regionOrder) {
      const region = requireRegion(id);
      const env: BossMoveEnv = { solids: solidsFor(region), bounds: region.bounds };
      for (const def of BOSS_DEFS) {
        // BOSS_POCKET (open, reported in D-524): once a prop deflects its path, the final boss
        // from the north-east anchor of Verdant Deep ends in the pocket between `rock_deep_08` and
        // `root_wall_deep_e1` and never leaves it (feeler steering, D-504). Drop `.fails` when fixed.
        const knownOpen = id === "region_verdant_deep" && def.id === "finalboss_rootheart";
        (knownOpen ? it.fails : it)(`${id}: ${def.id}`, () => {
          const stuck: string[] = [];
          for (const a of region.spawnAnchors) {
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
            const target = region.playerStart;
            for (let t = 0; t < 6000; t += 1) {
              if (Math.hypot(target.x - pos.x, target.z - pos.z) <= reach + 1e-6) break;
              stepBossMovement(view, 1, def, fsm, target.x, target.z, 1, env);
            }
            const d = Math.hypot(target.x - pos.x, target.z - pos.z);
            if (d > reach + 0.5) {
              stuck.push(
                `from (${a.x}, ${a.z}) stuck at (${pos.x.toFixed(1)}, ${pos.z.toFixed(1)})`,
              );
            }
          }
          expect(stuck).toEqual([]);
        });
      }
    }
  }
});
