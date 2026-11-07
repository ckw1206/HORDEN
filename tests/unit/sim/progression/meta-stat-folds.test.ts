/**
 * `R-15.13`, `R-6.2` (amended), `R-7.1`, `R-7.10`, `R-3.1`, `R-6.3`, `R-18.15`: the meta term is
 * its own last factor after every in-run modifier, frozen at run start.
 *
 * Scaled stats read `(in-run result) x (1 + m)`; crit reads `in-run + m`. An empty `metaStats`
 * reproduces a run with no permanent upgrades exactly.
 */
import { describe, expect, it } from "vitest";
import { createSim, stepSimulation, type Sim } from "@/sim";
import { createRngStreams, type RngStreams } from "@/core/rng";
import type { MetaStats } from "@/core/contracts";
import type { EventSink } from "@/core/contracts";
import { PLAYER_MAX_SPEED_CAP_MPS } from "@/content/player";
import { PLAYER_BASE_HEALTH, type HealthStore, type StatModifier } from "@/sim/combat";
import { createDamageInstance } from "@/sim/combat/damage-instance";
import { healPlayer, playerHandleOf, syncPlayerMaxHealth } from "@/sim/player";
import {
  metaStatsFromLevels,
  runCritChance,
  runDamagePctPool,
  runHealingEffectiveness,
  runMaxHealthFlat,
  runMaxHealthMeta,
  runMaxHealthPct,
  runMoveSpeedFactor,
} from "@/sim/progression";
import { stampPlayerDamage } from "@/sim/systems/ability-damage";
import { createFixtureSpec } from "../../../harness/content-fixture";
import { createFixedClock } from "../../../harness/clock-fixture";

const sink: EventSink = { emit: () => {} };

function simWith(metaStats: MetaStats, runSeed = 77): Sim {
  return createSim({
    rng: { create: (seed: number): RngStreams => createRngStreams(seed) },
    clock: createFixedClock(),
    content: createFixtureSpec().build(),
    events: sink,
    config: {
      mode: "classic",
      difficulty: "Normal",
      creatureId: "fix_creature",
      runSeed,
      metaStats,
    },
  });
}

function healthOf(sim: Sim) {
  const handle = playerHandleOf(sim.world)!;
  const store = sim.world.stores.byName.get("Health") as HealthStore;
  return store.peek(handle)!;
}

function inRun(id: number, stat: StatModifier["stat"], op: StatModifier["op"], value: number) {
  return { id, sourceKind: "runUpgrade", sourceId: `m${id}`, stat, op, value } as StatModifier;
}

describe("R-15.13: the meta term on max health (R-7.1, R-18.15)", () => {
  it("a vitality-only metaStats raises spawn max health by exactly its value", () => {
    const m = metaStatsFromLevels({ vitality: 5 }).maxHealthPct;
    expect(healthOf(simWith({})).maxHealth).toBe(PLAYER_BASE_HEALTH);
    const sim = simWith({ maxHealthPct: m });
    expect(healthOf(sim).maxHealth).toBeCloseTo(PLAYER_BASE_HEALTH * (1 + m), 9);
    expect(healthOf(sim).health).toBe(healthOf(sim).maxHealth);
  });

  it("an in-run max-health apply multiplies by the unchanged meta term and does not heal", () => {
    const m = 0.2;
    const sim = simWith({ maxHealthPct: m });
    const run = sim.world.progression;
    const record = healthOf(sim);
    record.health = 30;
    run.modifiers.push(
      inRun(1, "maxHealthPct", "pctAdd", 0.1),
      inRun(2, "maxHealthFlat", "flat", 10),
    );
    syncPlayerMaxHealth(
      sim.world,
      runMaxHealthPct(run),
      runMaxHealthFlat(run),
      runMaxHealthMeta(run),
    );
    expect(record.maxHealth).toBeCloseTo((PLAYER_BASE_HEALTH * 1.1 + 10) * (1 + m), 9);
    expect(record.health).toBe(30);
    expect(run.metaStats.maxHealthPct).toBe(m);
  });
});

describe("R-15.13: the meta term on damage (R-6.2 amended)", () => {
  it("the damage pool is (in-run pool) x (1 + m), and in-run entries never contain the meta term", () => {
    const m = 0.27;
    const sim = simWith({ damagePct: m });
    const run = sim.world.progression;
    expect(runDamagePctPool(run)).toBeCloseTo(1 + m, 12);
    run.modifiers.push(inRun(1, "damagePct", "pctAdd", 0.5));
    expect(runDamagePctPool(run)).toBeCloseTo(1.5 * (1 + m), 12);
    // The in-run term is 1.5, not 1.5 + m: the two pools multiply.
    expect(runDamagePctPool(run)).not.toBeCloseTo(1.5 + m, 6);
    expect(runDamagePctPool(run, 0.2)).toBeCloseTo(1.7 * (1 + m), 12);
    expect(run.metaStats.damagePct).toBe(m);
  });

  it("every player damage instance carries the meta factor through the shared stamp", () => {
    const m = 0.1;
    const plain = simWith({});
    const meta = simWith({ damagePct: m });
    const a = createDamageInstance();
    const b = createDamageInstance();
    stampPlayerDamage(plain, a, "Fire", 0, null);
    stampPlayerDamage(meta, b, "Fire", 0, null);
    expect(a.pctPool).toBe(1);
    expect(b.pctPool).toBeCloseTo(1 + m, 12);
  });
});

describe("R-15.13: the meta term on move speed (R-3.1)", () => {
  it("the factor is (1 + sum) x (1 + m)", () => {
    const sim = simWith({ moveSpeedPct: 0.2 });
    const run = sim.world.progression;
    run.modifiers.push(inRun(1, "moveSpeedPct", "pctAdd", 0.1));
    expect(runMoveSpeedFactor(run)).toBeCloseTo(1.1 * 1.2, 12);
  });

  it("two runs differing only in metaStats cover different ground, and the cap still binds", () => {
    const distance = (metaStats: MetaStats): number => {
      const sim = simWith(metaStats);
      for (let i = 0; i < 30; i += 1) {
        stepSimulation(sim, 1, {
          move: { x: 1, y: 0 },
          aimYaw: 0,
          aimPitch: 0,
          buttons: 0,
          pressed: 0,
          seq: i,
        });
      }
      const run = sim.world.progression;
      return Math.hypot(run.playerX, run.playerZ);
    };
    const base = distance({});
    const fast = distance({ moveSpeedPct: 0.2 });
    expect(base).toBeGreaterThan(0);
    expect(fast).toBeGreaterThan(base);
    // A product above the cap is clamped by R-3.1: a huge meta term cannot exceed the cap's reach.
    const capped = distance({ moveSpeedPct: 50 });
    const atCap = (PLAYER_MAX_SPEED_CAP_MPS * 30) / 60;
    expect(capped).toBeLessThanOrEqual(atCap + 1e-6);
  });
});

describe("R-15.13: the meta term on healing effectiveness (R-7.10)", () => {
  it("effectiveness is (1 + sum) x (1 + m) and a heal lands scaled by it", () => {
    const m = 0.3;
    const sim = simWith({ healingEffectivenessPct: m });
    const run = sim.world.progression;
    run.modifiers.push(inRun(1, "healingEffectiveness", "pctAdd", 0.25));
    expect(runHealingEffectiveness(run)).toBeCloseTo(1.25 * (1 + m), 12);
    const record = healthOf(sim);
    record.health = 10;
    healPlayer(sim.world, 10, runHealingEffectiveness(run));
    expect(record.health).toBeCloseTo(10 + 10 * 1.25 * (1 + m), 9);
  });
});

describe("R-15.13: the meta term on crit chance is additive (R-6.3)", () => {
  it("crit chance is the in-run sum plus m, then clamped", () => {
    const sim = simWith({ critChance: 0.15 });
    const run = sim.world.progression;
    expect(runCritChance(run)).toBeCloseTo(0.15, 12);
    run.modifiers.push(inRun(1, "critChance", "flat", 0.1));
    // Additive: 0.25, not 0.1 x 1.15 = 0.115.
    expect(runCritChance(run)).toBeCloseTo(0.25, 12);
    run.modifiers.push(inRun(2, "critChance", "flat", 5));
    expect(runCritChance(run)).toBeLessThanOrEqual(1);
  });
});

describe("R-18.15: an empty metaStats is a run with no permanent upgrades", () => {
  it("every fold reads as the in-run value alone", () => {
    const sim = simWith({});
    const run = sim.world.progression;
    run.modifiers.push(
      inRun(1, "damagePct", "pctAdd", 0.5),
      inRun(2, "moveSpeedPct", "pctAdd", 0.1),
      inRun(3, "critChance", "flat", 0.1),
      inRun(4, "healingEffectiveness", "pctAdd", 0.25),
    );
    expect(runDamagePctPool(run)).toBe(1.5);
    expect(runMoveSpeedFactor(run)).toBe(1.1);
    expect(runCritChance(run)).toBe(0.1);
    expect(runHealingEffectiveness(run)).toBe(1.25);
    expect(runMaxHealthMeta(run)).toBe(0);
  });
});
