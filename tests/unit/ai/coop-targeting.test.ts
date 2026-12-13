/**
 * D-680 stage 3: an enemy thinks toward the nearest player. A crawler far beyond the first
 * player's detection range but beside a co-op player engages and walks toward it; without the
 * co-op player it stays idle.
 */
import { describe, expect, it } from "vitest";
import { idx, type EntityHandle } from "@/core/ecs";
import type { EnemyDefId } from "@/core/ids";
import { EnemyAISystem } from "@/sim/ai/enemy-movement-system";
import { ENEMY_DETECT_RADIUS_M } from "@/sim/ai/enemy-ai-core";
import { aiRecordFor } from "@/sim/ai/enemy-ai-registry";
import { createCoPlayers } from "@/sim/player";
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

function trial(coop: boolean): { aggro: string; x: number } {
  const h = build();
  const crawler = spawnCrawler(h, 40, 0);
  if (coop) {
    h.sim.world.progression.coPlayers = createCoPlayers(2);
    const co = h.sim.world.progression.coPlayers[0]!;
    co.playerX = 44;
    co.playerZ = 0;
  }
  for (let i = 0; i < 60; i += 1) {
    h.sim.world.tick += 1;
    EnemyAISystem.run(h.sim, h.sim.world.input);
  }
  const store = h.sim.world.stores.byName.get("Transform") as unknown as {
    positionOf(i: number): { x: number; z: number } | undefined;
  };
  return {
    aggro: aiRecordFor(h.sim.world, crawler)!.aggro,
    x: store.positionOf(idx(crawler))!.x,
  };
}

describe("enemy targeting with co-op players (D-680)", () => {
  it("engages and walks toward a co-op player the first player is too far to be seen by", () => {
    expect(40).toBeGreaterThan(ENEMY_DETECT_RADIUS_M);
    const solo = trial(false);
    const duo = trial(true);
    expect(solo.aggro).toBe("IDLE");
    expect(duo.aggro).not.toBe("IDLE");
    expect(duo.x).toBeGreaterThan(solo.x + 1);
  });
});
