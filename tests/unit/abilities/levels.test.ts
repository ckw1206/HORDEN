import { describe, expect, it } from "vitest";
import {
  ABILITY_DEFS,
  brambleSweep,
  cinderBolt,
  flameNova,
  frostShard,
  stoneEruption,
  tideLance,
  umbralDarts,
  voltaicArc,
} from "@/content/abilities";
import { secondsToTicks } from "@/core/time";
import { DELIVERY_KINDS } from "@/content/keys";
import { UPGRADE_DEFS } from "@/content/upgrades";
import {
  IMPLEMENTED_DELIVERY_KINDS,
  PRODUCTION_BEHAVIOR_TABLE,
  applyAbilityStatuses,
  createAbilityInstance,
  createAbilityStats,
  fillAbilityStats,
  statusChanceAddAt,
} from "@/sim/abilities";
import { createDamageInstance } from "@/sim/combat";
import { upgradeIsDeliverable } from "@/sim/upgrades";
import { damageEvents, drive, equip, newHarness, spawnDummy, tape } from "./ability-harness";

/**
 * `04` §6.1/§6.3, `R-10.7`: a level applies the track's cumulative deltas on every
 * delivery path. The expected values below are the tracks' own numbers.
 */

const stats = (def: Parameters<typeof fillAbilityStats>[0], level: number) =>
  fillAbilityStats(def, level, createAbilityStats());

describe("level-scaled stats equal the track's exact values (04 §6.1)", () => {
  it("cinder_bolt: L5 = damage x1.05 x1.1 and one extra bolt from L4", () => {
    expect(stats(cinderBolt, 1).baseDamage).toBe(28);
    expect(stats(cinderBolt, 1).projectileCount).toBe(1);
    expect(stats(cinderBolt, 3).projectileCount).toBe(1);
    expect(stats(cinderBolt, 5).projectileCount).toBe(2);
    expect(stats(cinderBolt, 5).baseDamage).toBeCloseTo(28 * 1.05 * 1.1, 10);
  });

  it("flame_nova: L3 radius +1, L5 damage x1.1 x1.15 and radius +1, cooldown x0.85 from L4", () => {
    expect(stats(flameNova, 2).radiusM).toBe(6);
    expect(stats(flameNova, 3).radiusM).toBe(7);
    expect(stats(flameNova, 5).baseDamage).toBeCloseTo(26 * 1.1 * 1.15, 10);
    expect(stats(flameNova, 5).radiusM).toBe(8);
    expect(createAbilityInstance(flameNova, 0, 3).cadenceTicks).toBe(360);
    expect(createAbilityInstance(flameNova, 0, 4).cadenceTicks).toBe(306);
    const grown = createAbilityInstance(flameNova, 0, 1);
    grown.applyLevel(4);
    expect(grown.cadenceTicks).toBe(306);
  });

  it("stone_eruption: L3 radius +0.75, L4 duration +1 s", () => {
    expect(stats(stoneEruption, 3).radiusM).toBe(4.25);
    expect(stats(stoneEruption, 3).areaDurationS).toBe(3);
    expect(stats(stoneEruption, 4).areaDurationS).toBe(4);
  });

  it("voltaic_arc: L3 chainCount +1, L4 chainRangeM +1.5", () => {
    expect(stats(voltaicArc, 2).chainCount).toBe(3);
    expect(stats(voltaicArc, 3).chainCount).toBe(4);
    expect(stats(voltaicArc, 3).chainRangeM).toBe(5);
    expect(stats(voltaicArc, 4).chainRangeM).toBe(6.5);
  });

  it("bramble_sweep: L3 angle +15, L4 knockback +2, L5 damage x1.25 x1.4", () => {
    expect(stats(brambleSweep, 3).angleDeg).toBe(85);
    expect(stats(brambleSweep, 4).knockback).toBe(8);
    expect(stats(brambleSweep, 5).baseDamage).toBeCloseTo(18 * 1.25 * 1.4, 10);
  });

  it("tide_lance, umbral_darts: pierce, count and crit bonus", () => {
    expect(stats(tideLance, 3).piercing).toBe(3);
    expect(stats(umbralDarts, 3).projectileCount).toBe(4);
    expect(stats(umbralDarts, 3).critChanceBonus).toBe(0);
    expect(stats(umbralDarts, 4).critChanceBonus).toBeCloseTo(0.05, 12);
  });

  it("status chance adds follow the track (cinder L3 +0.15, frost L3 +0.1)", () => {
    expect(statusChanceAddAt(cinderBolt, 2, 0)).toBe(0);
    expect(statusChanceAddAt(cinderBolt, 3, 0)).toBeCloseTo(0.15, 12);
    expect(statusChanceAddAt(frostShard, 3, 0)).toBeCloseTo(0.1, 12);
  });

  it("the status roll uses the level-scaled chance (R-8: bonus lifts a miss into a hit)", () => {
    const calls: string[] = [];
    const ctx = {
      lookup: () => cinderBolt,
      rng: { nextU32: () => 0, nextFloat: () => 0.45 }, // 0.45 >= 0.35 misses; < 0.5 hits
      nowTick: 0,
      applyStatus: (_t: number, kind: string) => {
        calls.push(kind);
      },
    };
    const inst = createDamageInstance();
    inst.abilityId = "cinder_bolt" as never;
    expect(applyAbilityStatuses(inst, ctx as never)).toBe(0);
    const boosted = { ...ctx, chanceBonus: () => 0.15 };
    expect(applyAbilityStatuses(inst, boosted as never)).toBe(1);
  });
});

describe("a level changes what the sim does (R-10.7)", () => {
  it("a level-5 cinder_bolt fires two bolts and each hits for the L5 damage; level 1 fires one", () => {
    const run = (level: number) => {
      const h = newHarness();
      const unit = spawnDummy(h.sim, 5, 0);
      equip(h.sim, [cinderBolt], null, [level]);
      drive(h, 70, tape());
      return damageEvents(h.drainEvents(), unit).filter((e) => e.tick < 60);
    };
    const l1 = run(1);
    const l5 = run(5);
    expect(l1).toHaveLength(1);
    expect(l1[0]!.amount).toBe(28);
    expect(l5).toHaveLength(2);
    for (const e of l5) expect(e.amount).toBeCloseTo(28 * 1.05 * 1.1, 6);
  });

  it("a level-5 flame_nova hits harder and sooner again (damage and cadence)", () => {
    const run = (level: number) => {
      const h = newHarness();
      const unit = spawnDummy(h.sim, 3, 0);
      equip(h.sim, [flameNova], null, [level]);
      drive(h, secondsToTicks(flameNova.impactDelayS!) + 3, tape());
      return damageEvents(h.drainEvents(), unit)[0]!.amount;
    };
    expect(run(1)).toBe(26);
    expect(run(5)).toBeCloseTo(26 * 1.1 * 1.15, 6);
  });
});

describe("the offer filter admits every authored ability (D-50)", () => {
  it("every delivery kind is implemented and has a real factory", () => {
    expect([...IMPLEMENTED_DELIVERY_KINDS].sort()).toEqual([...DELIVERY_KINDS].sort());
    for (const kind of DELIVERY_KINDS) {
      expect(typeof PRODUCTION_BEHAVIOR_TABLE[kind]).toBe("function");
    }
  });

  it("every shipped upgrade passes the deliverable filter", () => {
    const blocked = UPGRADE_DEFS.filter((d) => !upgradeIsDeliverable(d)).map((d) => d.id);
    expect(blocked).toEqual([]);
    expect(ABILITY_DEFS.length).toBeGreaterThan(0);
  });
});
