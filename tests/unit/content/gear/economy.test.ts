import { describe, expect, it } from "vitest";
import * as gear from "@/content/gear";
import { upgradeCost } from "@/content/gear";
import { expectedUpgradeGold } from "../../../harness/upgrade-gold";

describe("R-23.16 constants of the gear section", () => {
  it("R-23.16: match the rulebook's table", () => {
    expect([
      gear.GEAR_AFFIX_COUNT.common,
      gear.GEAR_AFFIX_COUNT.rare,
      gear.GEAR_AFFIX_COUNT.epic,
      gear.GEAR_AFFIX_COUNT.ultimate,
    ]).toEqual([1, 2, 3, 4]);
    expect(Object.values(gear.GEAR_RARITY_BP)).toEqual([6, 10, 15, 22]);
    expect([gear.GEAR_SLOT_MULT.weapon, gear.GEAR_SLOT_MULT.robe, gear.GEAR_SLOT_MULT.hat]).toEqual(
      [1.5, 2.0, 1.0],
    );
    expect([gear.GEAR_UPGRADE_BP_PCT, gear.GEAR_IMPLICIT_SHARE, gear.GEAR_AFFIX_ROLL_MIN]).toEqual([
      0.08, 0.4, 0.8,
    ]);
    expect(Object.values(gear.GEAR_UPGRADE_MAX)).toEqual([10, 10, 10, 10]);
    expect([
      gear.UPGRADE_SHARD_BASE,
      gear.UPGRADE_SHARD_STEP,
      gear.UPGRADE_CORE_FROM_LEVEL,
      gear.GOLD_UPGRADE_BASE,
    ]).toEqual([3, 2, 5, 14]);
    expect(Object.values(gear.GEAR_RARITY_COST_MULT)).toEqual([1, 1.5, 2, 3]);
    expect(Object.values(gear.GEAR_SALVAGE_SHARDS)).toEqual([2, 5, 10, 20]);
    expect(Object.values(gear.GEAR_SALVAGE_CORES)).toEqual([0, 0, 1, 3]);
    expect([
      gear.SALVAGE_UPGRADE_REFUND_PCT,
      gear.SALVAGE_GOLD_REFUND_PCT,
      gear.INVENTORY_CAPACITY,
      gear.MATERIAL_STACK_MAX,
    ]).toEqual([0.5, 0.25, 60, 99999]);
    expect([gear.ROUND_GEAR_CHANCE, gear.ROUND_SHARDS_BASE, gear.ROUND_SHARDS_EVERY]).toEqual([
      0.3, 2, 2,
    ]);
    expect([
      gear.ROUND_CORE_CHANCE_BASE,
      gear.ROUND_CORE_CHANCE_STEP,
      gear.ROUND_CORE_CHANCE_MAX,
    ]).toEqual([0.04, 0.01, 0.25]);
    expect([
      gear.ELITE_GEAR_CHANCE,
      gear.ELITE_SHARDS,
      gear.GUARDIAN_GEAR_COUNT,
      gear.GUARDIAN_CORES,
      gear.FINAL_BOSS_GEAR_COUNT,
      gear.FINAL_BOSS_CORES,
    ]).toEqual([0.08, 1, 1, 1, 2, 3]);
    expect(Object.values(gear.LOOT_GEAR_CHANCE_MULT)).toEqual([0.8, 1.0, 1.25]);
    expect(Object.values(gear.LOOT_QTY_MULT)).toEqual([0.75, 1.0, 1.5]);
    expect(Object.values(gear.GEAR_RARITY_WEIGHT)).toEqual([60, 28, 10, 2]);
    expect([
      gear.GEAR_RARITY_ROUND_STEP,
      gear.GEAR_RARITY_ROUND_MULT_MAX,
      gear.LOOT_SCATTER_RADIUS_M,
      gear.LOOT_PICKUP_LIVE_MAX,
    ]).toEqual([0.04, 2.0, 1.5, 24]);
    expect(Object.values(gear.GEAR_RARITY_DIFFICULTY_MULT)).toEqual([0.8, 1.0, 1.4]);
  });
});

describe("R-23.22 constants of the gold rules", () => {
  it("R-23.22: match the rulebook's table", () => {
    expect(gear.GOLD_BALANCE_MAX).toBe(9_999_999);
    expect([
      gear.GOLD_KILL_CHANCE,
      gear.GOLD_KILL_AMOUNT_LIGHT,
      gear.GOLD_KILL_AMOUNT_HEAVY,
    ]).toEqual([0.2, 1, 2]);
    expect([
      gear.GOLD_TREASURE_IMP,
      gear.GOLD_ELITE,
      gear.GOLD_GUARDIAN,
      gear.GOLD_FINAL_BOSS,
      gear.GOLD_ROUND_BASE,
      gear.GOLD_ROUND_STEP,
    ]).toEqual([30, 8, 60, 150, 10, 4]);
    expect(Object.values(gear.GOLD_DIFFICULTY_MULT)).toEqual([0.8, 1.0, 1.4]);
    expect([gear.GOLD_MERGE_RADIUS_M, gear.GOLD_PICKUP_LIVE_MAX]).toEqual([1.0, 48]);
    expect([gear.GOLD_REROLL_BASE, gear.GOLD_REROLL_DOUBLINGS_MAX, gear.REROLL_SHARDS]).toEqual([
      150, 4, 5,
    ]);
    expect([
      gear.GOLD_RUNS_TO_MAX_TARGET,
      gear.GOLD_RUNS_TO_MAX_MIN,
      gear.GOLD_RUNS_TO_MAX_MAX,
    ]).toEqual([30, 24, 39]);
    // R-23.34: the economy medians need at least this many victories.
    expect(gear.ECONOMY_MIN_VICTORIES).toBe(15);
  });
});

describe("R-23.23 economy model and R-23.21 anti-inflation curve", () => {
  const model = (): number => {
    const rounds = (): number => {
      let g = 0;
      for (let r = 1; r <= 10; r += 1) g += gear.GOLD_ROUND_BASE + gear.GOLD_ROUND_STEP * r;
      return g;
    };
    const kills = gear.GOLD_MODEL_KILLS * gear.GOLD_KILL_CHANCE * gear.GOLD_MODEL_KILL_AMOUNT_MEAN;
    const elites = 20 * gear.GOLD_ELITE;
    const imps = 2.25 * gear.GOLD_TREASURE_IMP;
    return rounds() + gear.GOLD_GUARDIAN + gear.GOLD_FINAL_BOSS + elites + imps + kills;
  };
  it("a modelled Classic victory earns about 1,017 gold (R-23.23)", () => {
    expect(gear.GOLD_MODEL_KILLS).toBe(1000);
    expect(gear.GOLD_MODEL_KILL_AMOUNT_MEAN).toBe(1.3);
    expect(Math.floor(model())).toBe(1017);
  });
  it("one Ultimate's price path from +0 to +10 sums to 9,240 gold (R-23.6)", () => {
    let gold = 0;
    for (let l = 0; l < gear.GEAR_UPGRADE_MAX.ultimate; l += 1)
      gold += upgradeCost("ultimate", l)!.gold;
    expect(gold).toBe(9240);
  });
  it("the modelled figure: maxing one Ultimate under R-23.24's odds costs about 27,733 expected gold, 27.3 modelled runs (R-23.23)", () => {
    // The modelled figure only. R-23.21's band is held against the measured bot median in
    // tests/headless/economy-pacing.test.ts, not against this model.
    const gold = expectedUpgradeGold("ultimate");
    // Exact solve: a risk-free path would be 9,240, so this cannot pass with the odds ignored.
    expect(Math.round(gold)).toBe(27733);
    expect(Math.round((gold / model()) * 10) / 10).toBe(27.3);
  });
  it("upgrade prices grow with the square of the level (R-23.21)", () => {
    const g = (l: number): number => upgradeCost("ultimate", l)!.gold;
    expect([0, 1, 2, 3].map(g)).toEqual([42, 126, 252, 420]);
    expect(g(9) / g(4)).toBeGreaterThan(3);
  });
});
