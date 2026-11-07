/**
 * `R-11.6` stat scaling at realisation, `R-11.18` elite HP scaling, `R-11.22` round
 * factor, `R-11.5` difficulty scalar.
 *
 * The director stamps each request with the `D` that funded it and the drain
 * scales the enemy it realises by `R-11.6`'s coefficients. These tests drive the
 * real director and the real drain and read the real `Health` and AI records, so
 * deleting the scaling in the drain (or the `D` stamp in the director) fails them.
 */

import { describe, expect, it } from "vitest";
import { ENEMY_SPEED_CAP_MPS } from "@/content/balance";
import { ARCHETYPE_STATS, ENEMY_DEFS } from "@/content/enemies";
import { ELITE_DEFS } from "@/content/enemies/elites";
import { createRngStreams } from "@/core/rng";
import { aiRecordFor } from "@/sim/ai/enemy-movement-system";
import {
  createSpawnDirectorScratch,
  createSpawnDirectorState,
  drainSpawnRequests,
  Promotion,
  stepSpawnDirector,
  type SpawnDirectorWorld,
} from "@/sim/spawn";
import { damageScaleOf, difficulty, healthScaleOf, roundWaveOf } from "@/sim/spawn/difficulty";
import { healthStoreFor } from "@/sim/systems/health-system";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim, type SimHarness } from "../../harness/make-sim";

function liveSim(): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: 0x5ca1e,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty: "Normal",
  });
}

/** Realise one request made under `d`; return `{ maxHealth, damage, moveSpeed }`. */
function realise(id: string, promotion: number, d: number) {
  const h = liveSim();
  const requests = h.sim.spawnScratch.requests;
  requests.count = 1;
  requests.archetypeIds[0] = id as never;
  requests.xs[0] = 12;
  requests.ys[0] = 0;
  requests.zs[0] = 0;
  requests.costs[0] = 1;
  requests.promotions[0] = promotion;
  requests.usedAnchor[0] = false;
  requests.ds[0] = d;
  expect(drainSpawnRequests(h.sim.world, requests, h.sim.spawnDrainScratch)).toBe(1);
  const enemies = h.sim.world.stores.byName.get("Enemy") as { slots(): Iterable<number> };
  const slot = [...enemies.slots()][0]!;
  const handle = h.sim.world.handles.handleAt(slot);
  const record = aiRecordFor(h.sim.world, handle)!;
  return {
    maxHealth: healthStoreFor(h.sim.world).recordFor(handle).maxHealth,
    health: healthStoreFor(h.sim.world).recordFor(handle).health,
    damage: record.damage as number,
    moveSpeed: record.moveSpeed,
  };
}

function baseStats(id: string) {
  const def = ENEMY_DEFS.find((d) => (d.id as string) === id)!;
  return {
    maxHealth: def.stats.maxHealth,
    moveSpeed: def.stats.moveSpeed,
    damage: ARCHETYPE_STATS.get(def.id)!.damage,
  };
}

const CLASSIC = {
  runTimeS: 0,
  regionIndex: 1,
  playerLevel: 1,
  setting: "normal" as const,
};

describe("R-11.6 — the drain scales health, damage and speed by D", () => {
  it("R-11.6: at D = 1 the enemy is its R-11.2 row", () => {
    const base = baseStats("basic_crawler");
    const got = realise("basic_crawler", Promotion.None, 1);
    expect(got.maxHealth).toBe(base.maxHealth);
    expect(got.damage).toBe(base.damage);
    expect(got.moveSpeed).toBe(base.moveSpeed);
  });

  it("R-11.6: health x (1 + 0.6 (D-1)), damage x (1 + 0.35 (D-1)), speed x (1 + 0.05 (D-1))", () => {
    const base = baseStats("basic_crawler");
    const d = 2.5;
    const got = realise("basic_crawler", Promotion.None, d);
    expect(got.maxHealth).toBeCloseTo(base.maxHealth * (1 + 0.6 * 1.5), 9);
    expect(got.health).toBe(got.maxHealth);
    expect(got.damage).toBeCloseTo(base.damage * (1 + 0.35 * 1.5), 9);
    expect(got.moveSpeed).toBeCloseTo(base.moveSpeed * (1 + 0.05 * 1.5), 9);
  });

  it("R-11.6: speed never exceeds ENEMY_SPEED_CAP_MPS", () => {
    const got = realise("fast_skitter", Promotion.None, 1000);
    expect(got.moveSpeed).toBe(ENEMY_SPEED_CAP_MPS);
  });

  it("R-11.22/R-11.6: an enemy realised at wave 5 has more HP and damage than at wave 1, by exactly the formula", () => {
    const d1 = difficulty({ ...CLASSIC, roundWave: 1 });
    const d5 = difficulty({ ...CLASSIC, roundWave: 5 });
    expect(d5).toBeGreaterThan(d1);
    const base = baseStats("basic_crawler");
    const w1 = realise("basic_crawler", Promotion.None, d1);
    const w5 = realise("basic_crawler", Promotion.None, d5);
    expect(w5.maxHealth).toBeGreaterThan(w1.maxHealth);
    expect(w5.damage).toBeGreaterThan(w1.damage);
    // The round factor at wave 5 is 1 + 0.05 x 4 = 1.2 (R-11.22), D = 1.2 here.
    expect(d5).toBeCloseTo(1.2, 12);
    expect(w5.maxHealth).toBeCloseTo(base.maxHealth * (1 + 0.6 * 0.2), 9);
    expect(w5.damage).toBeCloseTo(base.damage * (1 + 0.35 * 0.2), 9);
    expect(w5.maxHealth / w1.maxHealth).toBeCloseTo(healthScaleOf(d5) / healthScaleOf(d1), 12);
    expect(w5.damage / w1.damage).toBeCloseTo(damageScaleOf(d5) / damageScaleOf(d1), 12);
  });
});

describe("R-11.18 — an elite's health scales with D on top of its multiplier", () => {
  it("elite_alpha: base x ELITE_STAT_MULT x R-11.6 health scale; damage the same way", () => {
    const alpha = ELITE_DEFS.find((d) => (d.id as string) === "elite_alpha")!;
    const base = baseStats(alpha.baseArchetypeId as string);
    const d = 1.4;
    const got = realise("elite_alpha", Promotion.Alpha, d);
    expect(got.maxHealth).toBeCloseTo(base.maxHealth * alpha.statMultiplier * healthScaleOf(d), 9);
    expect(got.damage).toBeCloseTo(base.damage * alpha.statMultiplier * damageScaleOf(d), 9);
  });

  it("elite_stormshell: absolute override x R-11.6 scale (R-11.20)", () => {
    const def = ELITE_DEFS.find((e) => (e.id as string) === "elite_stormshell")!;
    const d = 1.4;
    const got = realise("elite_stormshell", Promotion.Stormshell, d);
    expect(got.maxHealth).toBeCloseTo(def.baseStatOverride!.maxHealth! * healthScaleOf(d), 9);
    expect(got.damage).toBeCloseTo(def.baseStatOverride!.damage! * damageScaleOf(d), 9);
  });
});

/** A director world that funds spawns of one cheap archetype. */
function directorWorld(overrides: Partial<SpawnDirectorWorld>): SpawnDirectorWorld {
  return {
    runTimeS: 0,
    playerLevel: 1,
    difficultySetting: "normal",
    concurrentEnemiesAlive: 0,
    livePooledEnemies: 0,
    playerX: 0,
    playerZ: 0,
    surface: {
      bounds: { minX: -100, maxX: 100, minZ: -100, maxZ: 100 },
      obstacles: [],
      anchors: [],
    },
    candidates: [{ id: "basic_crawler" as never, spawnCost: 1, unlockAtRunTimeS: 0 }],
    registryHas: () => true,
    ...overrides,
  };
}

/** Step the director one tick at a time until it makes a request; return its stamped D. */
function stampedD(mode: "classic" | "survival", world: SpawnDirectorWorld): number {
  const state = createSpawnDirectorState(mode, mode === "classic" ? 1 : 0);
  const scratch = createSpawnDirectorScratch();
  const rng = createRngStreams(7).STREAM_SIM;
  for (let tick = 0; tick < 600; tick += 1) {
    if (stepSpawnDirector(state, world, 1, rng, scratch) > 0) return scratch.requests.ds[0]!;
  }
  throw new Error("the director made no request");
}

describe("R-11.22/R-11.5 — the director stamps the funding D on each request", () => {
  it("a Classic wave-5 request carries the wave-5 D; wave 1 carries the wave-1 D", () => {
    const wave = (n: number) =>
      stampedD("classic", directorWorld({ stageState: "WAVE_ACTIVE", stageWaveIndex: n }));
    expect(wave(1)).toBeCloseTo(difficulty({ ...CLASSIC, roundWave: 1 }), 12);
    expect(wave(5)).toBeCloseTo(difficulty({ ...CLASSIC, roundWave: 5 }), 12);
    expect(wave(5)).toBeGreaterThan(wave(1));
  });

  it("a Survival request has no round factor, whatever wave the stage reports", () => {
    expect(roundWaveOf("survival", "WAVE_ACTIVE", 5)).toBe(0);
    const d = stampedD("survival", directorWorld({ stageState: "WAVE_ACTIVE", stageWaveIndex: 5 }));
    const expected = difficulty({
      runTimeS: 0,
      regionIndex: 0,
      playerLevel: 1,
      setting: "normal",
      roundWave: 0,
    });
    expect(d).toBeCloseTo(expected, 12);
    expect(d).toBeLessThan(
      stampedD("classic", directorWorld({ stageState: "WAVE_ACTIVE", stageWaveIndex: 5 })),
    );
  });
});
