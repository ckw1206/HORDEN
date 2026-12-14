/**
 * `R-11.10`: a committed melee swing lands only if its target is still within
 * `attackRange + RANGE_EPSILON_M + ENEMY_MELEE_REACH_GRACE_M` when the wind-up ends, so a player
 * who steps away during the wind-up is missed. Each case has a control that is hit.
 */

import { describe, expect, it } from "vitest";
import { idx, type EntityHandle } from "@/core/ecs";
import type { EnemyDefId } from "@/core/ids";
import type { DamageInstance } from "@/sim/combat";
import { aiRecordFor } from "@/sim/ai/enemy-ai-registry";
import { EnemyAttackSystem } from "@/sim/ai/enemy-attack-system";
import { EnemyAISystem } from "@/sim/ai/enemy-movement-system";
import { createSpawnRequestBuffer, drainSpawnRequests } from "@/sim/spawn";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim, type SimHarness } from "../../harness/make-sim";

function build(): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: 7,
    mode: "classic",
    creatureId: "emberling",
    difficulty: "Normal",
    answerLevelUps: true,
  });
}

function spawnCrawler(h: SimHarness, x: number, z: number): EntityHandle {
  const records = h.sim.world.enemyAi.records;
  const before = new Set<number>();
  for (let s = 0; s < records.length; s += 1) if (records[s] !== undefined) before.add(s);
  const requests = createSpawnRequestBuffer();
  requests.archetypeIds[0] = "basic_crawler" as EnemyDefId;
  requests.xs[0] = x;
  requests.zs[0] = z;
  requests.ds[0] = 1;
  requests.count = 1;
  expect(drainSpawnRequests(h.sim.world, requests, h.sim.spawnDrainScratch)).toBe(1);
  for (let s = 0; s < records.length; s += 1) {
    if (records[s] !== undefined && !before.has(s)) return records[s]!.handle;
  }
  throw new Error("no AI record for the spawned crawler");
}

function playerIndex(h: SimHarness): number {
  const store = h.sim.world.stores.byName.get("Player") as unknown as {
    forEachRow(fn: (index: number) => void): void;
  };
  let found = -1;
  store.forEachRow((index) => {
    if (found < 0) found = index;
  });
  return found;
}

/** The player's body is the run's `playerX`/`playerZ` (it has no `Transform` row). */
function movePlayer(h: SimHarness, x: number, z: number): void {
  h.sim.world.progression.playerX = x;
  h.sim.world.progression.playerZ = z;
}

/** Melee instances the crawler queued against the player when its first wind-up resolved. */
function swingHits(stepAwayTo: number | null): number {
  const h = build();
  movePlayer(h, 0, 0);
  const crawler = spawnCrawler(h, 1.2, 0);
  const record = aiRecordFor(h.sim.world, crawler)!;
  const world = h.sim.world;
  const step = (): void => {
    world.tick += 1;
    EnemyAISystem.run(h.sim, world.input);
    EnemyAttackSystem.run(h.sim, world.input);
  };
  let guard = 0;
  while (record.windupTicksLeft === 0 && guard < 180) {
    step();
    guard += 1;
  }
  expect(record.windupTicksLeft, "the crawler wound up a swing").toBeGreaterThan(1);
  if (stepAwayTo !== null) movePlayer(h, stepAwayTo, 0);
  const hits: DamageInstance[] = [];
  world.queues.damage.drain(() => undefined);
  while (record.windupTicksLeft > 0) {
    step();
    world.queues.damage.drain((instance) => {
      if (instance.sourceHandle === crawler && idx(instance.targetHandle) === playerIndex(h)) {
        hits.push(instance);
      }
    });
  }
  return hits.length;
}

describe("R-11.10: the melee swing checks its reach when it lands", () => {
  it("a player who stays in reach is hit", () => {
    expect(swingHits(null)).toBe(1);
  });

  it("a player who steps out of reach during the wind-up is missed", () => {
    expect(swingHits(-4)).toBe(0);
  });
});
