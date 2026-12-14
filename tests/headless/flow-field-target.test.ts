/**
 * D-694: the shared flow field leads to one goal (the first player, or the goddess). An enemy
 * whose target is someone else (here the nearer co-op player) must not walk the field's way, or
 * it heads for the wrong player whenever a big solid stands between it and its own.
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
import { createCoPlayers } from "@/sim/player";

const SPEED = 3;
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
    return {
      desiredVelocity: { x: (dx / len) * SPEED, y: 0, z: (dz / len) * SPEED },
      facing: { x: dx / len, y: 0, z: dz / len },
      attack: null,
    };
  },
});

describe("an enemy follows the flow field only toward the field's goal (D-694)", () => {
  it("a chaser behind the Caldera ridge closes on the co-op player it targets, not the host's way", () => {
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
    stage.regionIndex = 2;
    stage.regionId = "region_ashen_caldera";
    // The ridge spans x 66..90, z -22..-18. The host is far to the south-west; the co-op player
    // stands just north of the ridge, so the chaser's straight line to it is blocked.
    sim.world.progression.playerX = -100;
    sim.world.progression.playerZ = -100;
    sim.world.progression.coPlayers = createCoPlayers(2);
    const co = sim.world.progression.coPlayers[0]!;
    co.playerX = 78;
    co.playerZ = -10;
    const from = { x: 78, z: -30 };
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
    Object.assign(record, { capsuleRadiusM: 0.4, capsuleHeightM: 1.2 });
    for (let t = 1; t <= 120; t += 1) {
      sim.world.tick = t;
      EnemyAISystem.run(sim, sim.world.input);
    }
    const p = store.positionOf(idx(handle))!;
    // Two seconds of walking: it gains on the co-op player (it started 20 m off) and has not set
    // off toward the host.
    expect(Math.hypot(p.x - co.playerX, p.z - co.playerZ)).toBeLessThan(16);
    expect(Math.hypot(p.x + 100, p.z + 100)).toBeGreaterThan(
      Math.hypot(from.x + 100, from.z + 100) - 2,
    );
  });
});
