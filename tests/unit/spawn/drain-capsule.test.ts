/**
 * The spawn drain writes each archetype's `R-11.2` capsule onto the enemy's AI record, where
 * the movement sweep reads it (`06` §4.4, `R-2.7`). Archetypes with different capsules are
 * realised together, so a constant or a borrowed capsule fails.
 */

import { describe, expect, it } from "vitest";
import type { EnemyDefId } from "@/core/ids";
import { archetypeStatRow } from "@/content/enemies";
import { createSpawnRequestBuffer, drainSpawnRequests } from "@/sim/spawn";
import { makeSim } from "../../harness/make-sim";
import { createFixtureSpec } from "../../harness/content-fixture";

const ARCHETYPES = ["basic_crawler", "fast_skitter", "tank_bulwark"] as const;

describe("the spawn drain authors the R-11.2 capsule onto the AI record", () => {
  it("each realised enemy carries its own archetype's capsule radius and height", () => {
    const h = makeSim({
      content: createFixtureSpec().build(),
      runSeed: 7,
      mode: "classic",
      creatureId: "emberling",
      difficulty: "Normal",
    });
    const requests = createSpawnRequestBuffer();
    for (let n = 0; n < ARCHETYPES.length; n += 1) {
      requests.archetypeIds[n] = ARCHETYPES[n] as EnemyDefId;
      requests.xs[n] = 10 + n * 3;
      requests.zs[n] = 0;
      requests.ds[n] = 1;
    }
    requests.count = ARCHETYPES.length;
    drainSpawnRequests(h.sim.world, requests, h.sim.spawnDrainScratch);

    const records = h.sim.world.enemyAi.records.filter((r) => r !== undefined);
    expect(records).toHaveLength(ARCHETYPES.length);
    const radii = new Set<number>();
    for (let n = 0; n < ARCHETYPES.length; n += 1) {
      const capsule = archetypeStatRow(ARCHETYPES[n]! as EnemyDefId).capsule;
      radii.add(capsule.radius);
      expect(records[n]!.capsuleRadiusM, ARCHETYPES[n]).toBe(capsule.radius);
      expect(records[n]!.capsuleHeightM, ARCHETYPES[n]).toBe(capsule.height);
    }
    // The archetypes differ, so a single shared value cannot satisfy every row.
    expect(radii.size).toBeGreaterThan(1);
  });
});
