/**
 * `R-16.1`/`R-16.2` — kill drops draw from `STREAM_LOOT`, never `STREAM_SIM`: an
 * elite kill's heal-globe roll (`R-9.3`) must not shift the stream that places
 * spawns.
 */

import { describe, expect, it } from "vitest";

import { ENEMY_DEFS, basicCrawler } from "@/content/enemies";
import { ELITE_DEFS } from "@/content/enemies/elites";
import { STREAM_COMBAT, STREAM_LOOT, STREAM_SIM } from "@/core/rng";
import { createSim, type Sim, type SimDeps } from "@/sim";
import { createRngStreams } from "@/core/rng";
import {
  enterDying,
  encodeArchetypeCode,
  type HealthStore,
  type TransformStore,
} from "@/sim/combat";
import { ENEMY_FACTION_HOSTILE, type EnemyStore } from "@/sim/combat/enemy-store";
import { RewardSystem } from "@/sim/systems/reward-system";
import type { EntityHandle } from "@/core/ecs";
import { idx } from "@/core/ecs";

import { createFixedClock } from "../harness/clock-fixture";
import { createFixtureSpec } from "../harness/content-fixture";

function liveSim(): Sim {
  const deps: SimDeps = {
    rng: { create: (seed: number) => createRngStreams(seed) },
    clock: createFixedClock(),
    content: createFixtureSpec().build(),
    events: { emit: () => undefined },
    config: {
      mode: "classic",
      difficulty: "Normal",
      creatureId: "emberling",
      runSeed: 12345,
      metaStats: {},
    },
  };
  const sim = createSim(deps);
  sim.world.run.phase = "RUN_ACTIVE";
  return sim;
}

/** Seed a dying enemy whose `archetypeId` column is `code`. */
function seedDying(sim: Sim, code: number): EntityHandle {
  const handle = sim.world.handles.alloc();
  const slot = idx(handle);
  (sim.world.stores.byName.get("Enemy") as EnemyStore).set(slot, {
    archetypeId: code,
    faction: ENEMY_FACTION_HOSTILE,
    spawnAnchorIdx: 0,
    tier: 0,
  });
  (sim.world.stores.byName.get("Transform") as TransformStore).place(slot, { x: 30, z: 40 }, 0);
  const record = (sim.world.stores.byName.get("Health") as HealthStore).recordFor(handle);
  record.health = 0;
  record.maxHealth = 100;
  enterDying(record, sim.world.tick);
  return handle;
}

/** Count `nextFloat` calls on one stream of the sim's own RNG set. */
function countDraws(sim: Sim, name: typeof STREAM_SIM | typeof STREAM_LOOT | typeof STREAM_COMBAT) {
  const stream = sim.world.rng[name];
  const counter = { draws: 0 };
  const original = stream.nextFloat.bind(stream);
  stream.nextFloat = (): number => {
    counter.draws += 1;
    return original();
  };
  return counter;
}

describe("R-16.1/R-16.2: kill drops use STREAM_LOOT", () => {
  it("an elite kill draws STREAM_LOOT once (the heal-globe roll) and STREAM_SIM zero times", () => {
    const sim = liveSim();
    const baseCode = ENEMY_DEFS.indexOf(basicCrawler);
    const eliteIndex = ELITE_DEFS.findIndex((d) => d.tier === "elite");
    expect(eliteIndex).toBeGreaterThanOrEqual(0);
    seedDying(sim, encodeArchetypeCode(baseCode, eliteIndex));
    const loot = countDraws(sim, STREAM_LOOT);
    const simDraws = countDraws(sim, STREAM_SIM);

    RewardSystem.run(sim, sim.world.input);

    expect(loot.draws).toBe(1);
    expect(simDraws.draws).toBe(0);
  });

  it("a plain kill draws neither stream (essence chance 1.0 consumes no draw)", () => {
    const sim = liveSim();
    seedDying(sim, ENEMY_DEFS.indexOf(basicCrawler));
    const loot = countDraws(sim, STREAM_LOOT);
    const simDraws = countDraws(sim, STREAM_SIM);

    RewardSystem.run(sim, sim.world.input);

    expect(loot.draws).toBe(0);
    expect(simDraws.draws).toBe(0);
  });
});
