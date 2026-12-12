/**
 * A tall rock or platform is a wall to an enemy (it walks round, not over), and a hero standing
 * on one stays hittable: the attack's reach is measured to the support's edge.
 */

import { beforeAll, describe, expect, it } from "vitest";
import { requireRegion } from "@/content/maps";
import { idx, type EntityHandle } from "@/core/ecs";
import type { EnemyDefId } from "@/core/ids";
import { aiRecordFor } from "@/sim/ai/enemy-ai-registry";
import { EnemyAttackSystem } from "@/sim/ai/enemy-attack-system";
import { EnemyAISystem } from "@/sim/ai/enemy-movement-system";
import { createSpawnRequestBuffer, drainSpawnRequests } from "@/sim/spawn";
import { SEES_ENEMY, StaticWorld, initPhysics } from "@/sim/physics";
import { slideXZ, solidsFor } from "@/sim/world";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim, type SimHarness } from "../../harness/make-sim";

type RegionId = Parameters<typeof requireRegion>[0];
const REGION = "region_verdant_outer" as RegionId;
// plat_outer_east: x 40..56, z -15..3, top 2.4 m
const PLATFORM = { minX: 40, maxX: 56, z: -6, top: 2.4 };

beforeAll(async () => {
  await initPhysics();
});

describe("enemies and tall solids", () => {
  it("the engine slide stops an enemy at a tall platform's side", () => {
    const region = requireRegion(REGION);
    const world = new StaticWorld(solidsFor(region), region.bounds, region.elevation.length);
    const out = { x: 0, z: 0 };
    let x = PLATFORM.minX - 4;
    for (let i = 0; i < 200; i += 1) {
      world.slide(region.bounds, SEES_ENEMY, x, PLATFORM.z, x + 0.1, PLATFORM.z, 0.4, 1, out);
      x = out.x;
    }
    expect(x).toBeLessThanOrEqual(PLATFORM.minX - 0.4 + 1e-6);
    world.dispose();
  });

  it("the fallback slide (no engine) stops an enemy at the same side", () => {
    const region = requireRegion(REGION);
    const solids = solidsFor(region);
    const out = { x: 0, z: 0 };
    let x = PLATFORM.minX - 4;
    for (let i = 0; i < 200; i += 1) {
      slideXZ(solids, region.bounds, x, PLATFORM.z, x + 0.1, PLATFORM.z, 0.4, 1, out);
      x = out.x;
    }
    expect(x).toBeLessThanOrEqual(PLATFORM.minX - 0.4 + 1e-6);
  });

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
    throw new Error("no AI record");
  }

  /** Whether a crawler pressed against the platform's side starts an attack on the hero. */
  function attacks(heroY: number): boolean {
    const h = build();
    const world = h.sim.world;
    (world.stage as { regionId?: string }).regionId = REGION;
    world.progression.playerX = 48;
    world.progression.playerZ = PLATFORM.z;
    world.progression.playerY = heroY;
    const crawler = spawnCrawler(h, PLATFORM.minX - 0.4, PLATFORM.z);
    const store = world.stores.byName.get("Transform") as unknown as {
      positionOf(i: number): { x: number; z: number } | undefined;
    };
    expect(store.positionOf(idx(crawler))).toBeDefined();
    const record = aiRecordFor(world, crawler)!;
    for (let i = 0; i < 60; i += 1) {
      world.tick += 1;
      EnemyAISystem.run(h.sim, world.input);
      EnemyAttackSystem.run(h.sim, world.input);
      if (record.windupTicksLeft > 0) return true;
    }
    return false;
  }

  it("a hero standing on a tall platform is attacked by an enemy at its side", () => {
    expect(attacks(PLATFORM.top)).toBe(true);
  });

  it("control: a hero on the ground, equally far from the enemy, is not", () => {
    expect(attacks(0)).toBe(false);
  });
});
