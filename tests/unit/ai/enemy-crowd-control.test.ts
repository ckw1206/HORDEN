/**
 * `R-8.9` (Stun) and `R-8.3` (Freeze: "target cannot move or act") on enemies:
 * a stunned or frozen enemy neither moves nor starts an attack, and its wind-up
 * aborts (`06` §5.4). Also `bramble_sweep`'s `stunChance` roll (`04` §3.1 #3).
 * Each case has a control that moves or attacks, so a removed guard turns it red.
 */

import { describe, expect, it } from "vitest";
import { brambleSweep } from "@/content/abilities";
import { BOSS_DEFS } from "@/content/bosses";
import { startBossEncounter, type BossStore } from "@/sim/boss";
import { rollStun } from "@/sim/abilities/behaviors/sector-strike";
import { idx, type EntityHandle } from "@/core/ecs";
import type { EnemyDefId } from "@/core/ids";
import { STUN_BASE_DURATION_TICKS, type StatusStore } from "@/sim/combat";
import { aiRecordFor } from "@/sim/ai/enemy-ai-registry";
import { EnemyAttackSystem } from "@/sim/ai/enemy-attack-system";
import { EnemyAISystem } from "@/sim/ai/enemy-movement-system";
import { createSpawnRequestBuffer, drainSpawnRequests } from "@/sim/spawn";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim, type SimHarness } from "../../harness/make-sim";
import { drive, equip, newHarness, spawnDummy, tape } from "../abilities/ability-harness";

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

function positionOf(h: SimHarness, handle: EntityHandle): { x: number; z: number } {
  const store = h.sim.world.stores.byName.get("Transform") as unknown as {
    positionOf(i: number): { x: number; z: number } | undefined;
  };
  const at = store.positionOf(idx(handle))!;
  return { x: at.x, z: at.z };
}

function statuses(h: SimHarness): StatusStore {
  return h.sim.world.stores.byName.get("StatusEffects") as StatusStore;
}

/**
 * Run only the two enemy systems for `ticks` ticks, re-applying `lock` to
 * `handle` before each one. The full tick is not stepped: the player's starting
 * ability would kill the crawler and end the observation.
 */
function stepLocked(
  h: SimHarness,
  handle: EntityHandle,
  ticks: number,
  lock: "stun" | "freeze" | null,
): void {
  const world = h.sim.world;
  for (let i = 0; i < ticks; i += 1) {
    world.tick += 1;
    const c = statuses(h).containerFor(handle);
    if (lock === "stun") c.applyStun(world.tick, STUN_BASE_DURATION_TICKS);
    if (lock === "freeze" && c.countOf("Freeze") === 0) {
      c.applyStatus("Freeze", {
        sourceHandle: null,
        sourceDamage: 0,
        nowTick: world.tick,
        element: "Water",
      });
    }
    EnemyAISystem.run(h.sim, world.input);
    EnemyAttackSystem.run(h.sim, world.input);
  }
}

function travelled(lock: "stun" | "freeze" | null): number {
  const h = build();
  const crawler = spawnCrawler(h, 8, 0);
  const start = positionOf(h, crawler);
  stepLocked(h, crawler, 60, lock);
  const end = positionOf(h, crawler);
  return Math.hypot(end.x - start.x, end.z - start.z);
}

/** Ticks on which the crawler, placed in reach of the player, held a wind-up. */
function windupTicks(lock: "stun" | null): number {
  const h = build();
  const crawler = spawnCrawler(h, 1.2, 0);
  const record = aiRecordFor(h.sim.world, crawler)!;
  let ticks = 0;
  for (let i = 0; i < 180; i += 1) {
    stepLocked(h, crawler, 1, lock);
    if (record.windupTicksLeft > 0) ticks += 1;
  }
  return ticks;
}

describe("enemy crowd control (R-8.9, R-8.3)", () => {
  it("R-8.9: a stunned crawler does not move; the unlocked control chases", () => {
    expect(travelled(null)).toBeGreaterThan(0.5);
    expect(travelled("stun")).toBe(0);
  });

  it("R-8.3: a frozen crawler does not move", () => {
    expect(travelled("freeze")).toBe(0);
  });

  it("R-8.9: a stunned crawler in reach never winds up an attack; the control does", () => {
    expect(windupTicks(null)).toBeGreaterThan(0);
    expect(windupTicks("stun")).toBe(0);
  });

  it("06 §5.4: a stun landing mid-wind-up aborts it", () => {
    const h = build();
    const crawler = spawnCrawler(h, 1.2, 0);
    const record = aiRecordFor(h.sim.world, crawler)!;
    let guard = 0;
    while (record.windupTicksLeft === 0 && guard < 180) {
      stepLocked(h, crawler, 1, null);
      guard += 1;
    }
    expect(record.windupTicksLeft).toBeGreaterThan(1);
    stepLocked(h, crawler, 1, "stun");
    expect(record.windupTicksLeft).toBe(0);
  });

  it("R-8.9: the stun ends after STUN_BASE_DURATION_TICKS and takes the max on reapply", () => {
    const h = build();
    const crawler = spawnCrawler(h, 8, 0);
    const c = statuses(h).containerFor(crawler);
    c.applyStun(100, STUN_BASE_DURATION_TICKS);
    c.applyStun(100, 1);
    expect(c.isStunned(100 + STUN_BASE_DURATION_TICKS - 1)).toBe(true);
    expect(c.isStunned(100 + STUN_BASE_DURATION_TICKS)).toBe(false);
  });
});

describe("enemy crowd control on an engaged enemy (R-8.9)", () => {
  it("R-8.9: an enemy stunned after engaging starts no new attack while its cooldown runs out", () => {
    const h = build();
    const crawler = spawnCrawler(h, 1.2, 0);
    const record = aiRecordFor(h.sim.world, crawler)!;
    let guard = 0;
    while (record.windupTicksLeft === 0 && guard < 180) {
      stepLocked(h, crawler, 1, null);
      guard += 1;
    }
    expect(record.windupTicksLeft, "the control engaged and wound up").toBeGreaterThan(0);
    let windups = 0;
    for (let i = 0; i < 240; i += 1) {
      stepLocked(h, crawler, 1, "stun");
      if (record.windupTicksLeft > 0) windups += 1;
    }
    expect(record.cooldownTicksLeft, "the cooldown ran out during the stun").toBe(0);
    expect(record.aggro).not.toBe("IDLE");
    expect(windups).toBe(0);
  });
});

describe("bramble_sweep stunChance (04 §3.1 #3, R-8.9)", () => {
  function storeOf(h: ReturnType<typeof newHarness>): StatusStore {
    return h.sim.world.stores.byName.get("StatusEffects") as StatusStore;
  }

  it("R-8.9: a chance of 1 stuns without a draw; 0 neither stuns nor draws", () => {
    const h = newHarness();
    const unit = spawnDummy(h.sim, 0, 2);
    const stream = h.sim.world.rng.STREAM_COMBAT;
    const before = stream.nextFloat;
    let draws = 0;
    stream.nextFloat = () => {
      draws += 1;
      return before.call(stream);
    };
    rollStun(h.sim, unit, 0);
    expect(storeOf(h).peek(unit)?.isStunned(h.sim.world.tick) ?? false).toBe(false);
    rollStun(h.sim, unit, 1);
    expect(storeOf(h).peek(unit)!.isStunned(h.sim.world.tick)).toBe(true);
    expect(draws).toBe(0);
    rollStun(h.sim, unit, 0.25);
    expect(draws).toBe(1);
  });

  it("R-12.10: a boss is immune to the sweep's stun; a plain unit beside it is stunned", () => {
    const h = newHarness();
    const boss = spawnDummy(h.sim, 0, 2);
    const plain = spawnDummy(h.sim, 1, 2);
    const encounter = startBossEncounter(h.sim.world, BOSS_DEFS[0]!, 1, 1, boss);
    (h.sim.world.stores.byName.get("Boss") as BossStore).bind(boss, encounter);
    rollStun(h.sim, boss, 1);
    rollStun(h.sim, plain, 1);
    const tick = h.sim.world.tick;
    expect(storeOf(h).peek(boss)?.isStunned(tick) ?? false).toBe(false);
    expect(storeOf(h).peek(plain)!.isStunned(tick)).toBe(true);
  });

  it("R-8.9/R-16.1: the authored 0.25 sweep roll is seed-stable and lands on some seeds only", () => {
    expect(brambleSweep.stunChance).toBeGreaterThan(0);
    expect(brambleSweep.stunChance).toBeLessThan(1);
    const outcome = (seed: number): boolean => {
      const h = newHarness(seed);
      const unit = spawnDummy(h.sim, 0, 2);
      equip(h.sim, [brambleSweep]);
      drive(h, 4, tape(0));
      return storeOf(h).peek(unit)?.isStunned(h.sim.world.tick) ?? false;
    };
    const seen: boolean[] = [];
    for (let seed = 1; seed <= 40; seed += 1) seen.push(outcome(seed));
    expect(seen).toContain(true);
    expect(seen).toContain(false);
    expect(outcome(11)).toBe(outcome(11));
  });
});
