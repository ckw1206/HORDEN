/**
 * `DECISIONS.md` D-453 in `EnemyAISystem`: an enemy within a live `verdant_maw` guardian's
 * `radiusM` moves toward the guardian instead of the player; an enemy outside every reach still
 * chases the player. Each case has a control, so removing the hook turns it red.
 */

import { describe, expect, it } from "vitest";
import { verdantMaw } from "@/content/abilities";
import { idx, type EntityHandle } from "@/core/ecs";
import type { AbilityDefId, EnemyDefId } from "@/core/ids";
import type { SummonStore } from "@/sim/combat";
import { EnemyAISystem } from "@/sim/ai/enemy-movement-system";
import { AI_THINK_INTERVAL_TICKS, ENEMY_DETECT_RADIUS_M } from "@/sim/ai/enemy-ai-core";
import { aiRecordFor } from "@/sim/ai/enemy-ai-registry";
import { playerHandleOf } from "@/sim/player";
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

/** Place a live `verdant_maw` guardian at `(x, z)`, as the summon behaviour does. */
function spawnGuardian(h: SimHarness, x: number, z: number): void {
  const world = h.sim.world;
  const handle = world.handles.alloc();
  const transform = world.stores.byName.get("Transform") as unknown as {
    set(index: number, row: Record<string, number>): void;
  };
  transform.set(idx(handle), {
    x,
    y: 0,
    z,
    rotY: 0,
    facingX: 0,
    facingZ: 1,
    prevX: x,
    prevZ: z,
    prevRotY: 0,
  });
  (world.stores.byName.get("Summon") as SummonStore).spawn({
    ownerHandle: playerHandleOf(world)!,
    summonHandle: handle,
    purpose: verdantMaw.id as AbilityDefId,
    lifetimeTicks: 10_000,
  });
}

function positionOf(h: SimHarness, handle: EntityHandle): { x: number; z: number } {
  const store = h.sim.world.stores.byName.get("Transform") as unknown as {
    positionOf(i: number): { x: number; z: number } | undefined;
  };
  const at = store.positionOf(idx(handle))!;
  return { x: at.x, z: at.z };
}

/** Run only `EnemyAISystem` (the full tick's starting ability would kill the crawlers). */
function stepAi(h: SimHarness, ticks: number): void {
  for (let i = 0; i < ticks; i += 1) {
    h.sim.world.tick += 1;
    EnemyAISystem.run(h.sim, h.sim.world.input);
  }
}

/** Crawlers at `(9, 0)` (in the guardian's reach) and `(0, -8)` (outside it). */
function run(guardian: boolean): { near: { x: number; z: number }; far: { x: number; z: number } } {
  const h = build();
  const { playerX, playerZ } = h.sim.world.progression;
  expect([playerX, playerZ]).toEqual([0, 0]);
  const near = spawnCrawler(h, 9, 0);
  const far = spawnCrawler(h, 0, -8);
  if (guardian) spawnGuardian(h, 11, 0);
  stepAi(h, 60);
  return { near: positionOf(h, near), far: positionOf(h, far) };
}

describe("guardian taunt in enemy movement (D-453)", () => {
  it("an enemy within the guardian's radiusM moves toward it, away from the player", () => {
    expect(2).toBeLessThan(verdantMaw.radiusM);
    expect(run(false).near.x, "control: no guardian, the crawler chases the player").toBeLessThan(
      8.5,
    );
    expect(run(true).near.x, "taunted: the crawler moves toward the guardian").toBeGreaterThan(9.5);
  });

  it("an enemy outside every guardian's reach still chases the player", () => {
    const control = run(false).far;
    const taunted = run(true).far;
    expect(taunted.z).toBeGreaterThan(-7.5);
    expect(taunted).toEqual(control);
  });

  it("each enemy's think target is reset: one thinking after a taunted enemy on the same tick chases the player", () => {
    const followers = (guardian: boolean) => {
      const h = build();
      const near = spawnCrawler(h, 9, 0);
      const out: EntityHandle[] = [];
      for (let i = 0; i < 12; i += 1) out.push(spawnCrawler(h, -12 + 2 * i, -10 - (i % 3)));
      if (guardian) spawnGuardian(h, 11, 0);
      // Enemies in the taunted one's stagger slot, after it in the walk: they think on the
      // same tick and read the target it was handed (`R-11.7`, `R-2.11`).
      const slot = idx(near) % AI_THINK_INTERVAL_TICKS;
      const sharing = out.filter(
        (e) => idx(e) > idx(near) && idx(e) % AI_THINK_INTERVAL_TICKS === slot,
      );
      stepAi(h, 60);
      return { sharing: sharing.length, positions: out.map((e) => positionOf(h, e)) };
    };
    const control = followers(false);
    const taunted = followers(true);
    expect(taunted.sharing).toBeGreaterThanOrEqual(2);
    expect(taunted.positions).toEqual(control.positions);
  });

  it("the aggro distance is measured to the guardian: one beyond detection range of the player engages", () => {
    const aggro = (guardian: boolean): string => {
      const h = build();
      const crawler = spawnCrawler(h, 40, 0);
      if (guardian) spawnGuardian(h, 42, 0);
      stepAi(h, 60);
      return aiRecordFor(h.sim.world, crawler)!.aggro;
    };
    expect(40).toBeGreaterThan(ENEMY_DETECT_RADIUS_M);
    expect(aggro(false), "control: beyond detection range, no guardian").toBe("IDLE");
    expect(aggro(true), "taunted: within the guardian's reach").not.toBe("IDLE");
  });
});
