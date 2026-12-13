/**
 * D-680 co-op rules: down and revive, the run ending when the last player up falls, the
 * per-player scaling of enemy health, and the ability-less solo path staying out of it all.
 */
import { describe, expect, it } from "vitest";
import { createSim, stepSimulation, type Sim } from "@/sim";
import { createDamageInstance } from "@/sim/combat";
import type { EntityHandle } from "@/core/ecs";
import {
  COOP_ENEMY_HEALTH_PER_EXTRA_PLAYER,
  COOP_REVIVE_HEALTH_FRACTION,
  COOP_REVIVE_TICKS,
  coopMultiplier,
} from "@/content/balance";
import { createRngStreams, type RngStreams } from "@/core/rng";
import type { EnemyDefId } from "@/core/ids";
import type { InputFrame } from "@/core/input";
import { playerHandleOf } from "@/sim/player";
import { createSpawnRequestBuffer, drainSpawnRequests } from "@/sim/spawn";
import { createFixtureSpec } from "../harness/content-fixture";
import { createFixedClock } from "../harness/clock-fixture";

const NEUTRAL: InputFrame = {
  move: { x: 0, y: 0 },
  aimYaw: 0,
  aimPitch: 0,
  buttons: 0,
  pressed: 0,
  seq: 0,
};

function make(playerCount: number): Sim {
  const sim = createSim({
    rng: { create: (seed: number): RngStreams => createRngStreams(seed) },
    clock: createFixedClock(),
    content: createFixtureSpec().build(),
    events: { emit: () => undefined },
    config: {
      mode: "classic",
      difficulty: "Normal",
      creatureId: "fix_creature",
      runSeed: 0x5eed0048,
      playerCount,
    },
  });
  stepSimulation(sim, 5, NEUTRAL);
  return sim;
}

function healthOf(sim: Sim, handle: number): { health: number; maxHealth: number } {
  const store = sim.world.stores.byName.get("Health") as {
    peek(h: number): { health: number; maxHealth: number };
  };
  return store.peek(handle);
}

function strike(sim: Sim, target: number, amount: number): void {
  const hit = createDamageInstance();
  hit.sourceHandle = 0 as EntityHandle;
  hit.targetHandle = target as EntityHandle;
  hit.tick = sim.world.tick;
  hit.baseDamage = amount;
  hit.pctPool = 1;
  hit.critEligible = false;
  hit.bypassShield = true;
  hit.ignoresAttackerPools = false;
  sim.world.queues.damage.enqueue(hit);
}

describe("co-op down and revive", () => {
  it("downs a player with a teammate up, and a teammate in range revives it", () => {
    const sim = make(2);
    const co = sim.world.progression.coPlayers[0]!;
    strike(sim, co.handle, 1e6);
    stepSimulation(sim, 2, NEUTRAL);
    expect(sim.world.progression.coDown[1]).toBeGreaterThanOrEqual(0);
    expect(healthOf(sim, co.handle).health).toBeGreaterThan(0);
    expect(sim.world.run.phase).toBe("RUN_ACTIVE");
    // The lead stands 1.5 m from the downed player, inside the revive radius.
    for (let i = 0; i < COOP_REVIVE_TICKS + 2; i += 1) stepSimulation(sim, 1, NEUTRAL);
    expect(sim.world.progression.coDown[1]).toBe(-1);
    const h = healthOf(sim, co.handle);
    expect(h.health).toBeCloseTo(h.maxHealth * COOP_REVIVE_HEALTH_FRACTION, 5);
  });

  it("does not revive when no teammate is near", () => {
    const sim = make(2);
    const co = sim.world.progression.coPlayers[0]!;
    co.playerX = 80;
    co.playerZ = 80;
    strike(sim, co.handle, 1e6);
    for (let i = 0; i < COOP_REVIVE_TICKS + 30; i += 1) stepSimulation(sim, 1, NEUTRAL);
    expect(sim.world.progression.coDown[1]).toBe(0);
  });

  it("ends the run when the last player up falls", () => {
    const sim = make(2);
    const lead = playerHandleOf(sim.world)!;
    const co = sim.world.progression.coPlayers[0]!;
    co.playerX = 80;
    co.playerZ = 80;
    strike(sim, co.handle, 1e6);
    stepSimulation(sim, 2, NEUTRAL);
    expect(sim.world.run.phase).toBe("RUN_ACTIVE");
    strike(sim, lead, 1e6);
    for (let i = 0; i < 400 && sim.world.run.phase === "RUN_ACTIVE"; i += 1) {
      stepSimulation(sim, 1, NEUTRAL);
    }
    expect(sim.world.run.phase).toBe("RUN_RESULTS");
    expect(sim.world.run.outcome).toBe("lost");
  });

  it("downs the lead too, and a solo player simply dies", () => {
    const duo = make(2);
    strike(duo, playerHandleOf(duo.world)!, 1e6);
    stepSimulation(duo, 2, NEUTRAL);
    expect(duo.world.progression.coDown[0]).toBeGreaterThanOrEqual(0);
    expect(duo.world.run.phase).toBe("RUN_ACTIVE");

    const solo = make(1);
    expect(solo.world.progression.coDown).toEqual([]);
    strike(solo, playerHandleOf(solo.world)!, 1e6);
    for (let i = 0; i < 400 && solo.world.run.phase === "RUN_ACTIVE"; i += 1) {
      stepSimulation(solo, 1, NEUTRAL);
    }
    expect(solo.world.run.phase).toBe("RUN_RESULTS");
  });
});

describe("co-op scaling", () => {
  it("multiplies enemy health per extra player and leaves solo exact", () => {
    const hp = (players: number): number => {
      const sim = make(players);
      const requests = createSpawnRequestBuffer();
      requests.archetypeIds[0] = "basic_crawler" as EnemyDefId;
      requests.xs[0] = 20;
      requests.zs[0] = 20;
      requests.ds[0] = 1;
      requests.count = 1;
      drainSpawnRequests(sim.world, requests, sim.spawnDrainScratch);
      const records = sim.world.enemyAi.records;
      const handle = records.find((r) => r !== undefined)!.handle;
      return healthOf(sim, handle).maxHealth;
    };
    const solo = hp(1);
    expect(hp(2)).toBeCloseTo(solo * coopMultiplier(2, COOP_ENEMY_HEALTH_PER_EXTRA_PLAYER), 8);
    expect(hp(3)).toBeCloseTo(solo * 2, 8);
  });
});
