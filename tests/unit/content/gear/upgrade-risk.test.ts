/**
 * Upgrade risk in `content/gear` (R-23.4, R-23.24, R-23.26): the stat multiplier per level, the
 * outcome odds per attempt, and a broken item's empty stat lines, through `itemStatEntries` and
 * the run-start fold that reads it.
 */
import { describe, expect, it } from "vitest";
import {
  GEAR_UPGRADE_ODDS,
  GEAR_UPGRADE_RISK_FROM,
  GEAR_UPGRADE_RISK_MULT,
  REPAIR_SIGILS,
  itemBudgetBp,
  itemStatEntries,
  upgradeBudgetMult,
  upgradeOdds,
  type GearLevelled,
} from "@/content/gear";
import { foldEquippedGear } from "@/sim/build";

const GLOVES: GearLevelled = {
  baseId: "wildgrip_gloves",
  rarity: "epic",
  upgradeLevel: 7,
  affixes: [
    { affixId: "honed", q: 0.9 },
    { affixId: "fierce", q: 1 },
    { affixId: "sweeping", q: 0.85 },
  ],
};

describe("R-23.28 constants of the upgrade-risk rules", () => {
  it("R-23.28, R-23.36: match the rulebook's tables", () => {
    expect(GEAR_UPGRADE_RISK_FROM).toBe(5);
    expect(GEAR_UPGRADE_ODDS).toEqual([
      [75, 22, 2, 1],
      [65, 28, 5, 2],
      [55, 33, 8, 4],
      [45, 37, 12, 6],
      [35, 40, 16, 9],
      [34, 46, 10, 10],
      [33, 47, 10, 10],
      [32, 48, 10, 10],
      [31, 49, 10, 10],
      [30, 50, 10, 10],
      [30, 50, 10, 10],
      [28, 52, 10, 10],
      [28, 52, 10, 10],
      [26, 54, 10, 10],
      [26, 54, 10, 10],
      [24, 56, 10, 10],
      [24, 56, 10, 10],
    ]);
    expect(GEAR_UPGRADE_RISK_MULT).toEqual([
      1.52, 1.64, 1.76, 1.92, 2.1, 2.15, 2.2, 2.25, 2.3, 2.35, 2.4, 2.45, 2.5, 2.55, 2.6, 2.65, 2.7,
    ]);
    expect(REPAIR_SIGILS).toBe(1);
  });
});

describe("R-23.4 / R-23.24 the budget multiplier per level", () => {
  it("R-23.4: +0..+5 keep 1 + 0.08 × level, so no item at those levels changes", () => {
    expect([0, 1, 2, 3, 4, 5].map(upgradeBudgetMult)).toEqual([1, 1.08, 1.16, 1.24, 1.32, 1.4]);
  });

  it("R-23.24: +6..+10 pay the risky levels' multipliers", () => {
    expect([6, 7, 8, 9, 10].map(upgradeBudgetMult)).toEqual([1.52, 1.64, 1.76, 1.92, 2.1]);
  });

  it("R-23.4: the item budget scales by the level's multiplier", () => {
    expect(itemBudgetBp("gloves", "epic", 10) / itemBudgetBp("gloves", "epic", 0)).toBeCloseTo(
      2.1,
      12,
    );
    expect(itemBudgetBp("gloves", "epic", 5)).toBeCloseTo(15 * 1.4, 12);
  });
});

describe("R-23.24 outcome odds", () => {
  it("R-23.24: attempts from +0..+4 always succeed; risk starts on the attempt from +5", () => {
    expect(GEAR_UPGRADE_RISK_FROM).toBe(5);
    for (const level of [0, 1, 2, 3, 4]) expect(upgradeOdds(level)).toBeNull();
    expect(upgradeOdds(5)).toEqual([75, 22, 2, 1]);
  });

  it("R-23.24: the table matches the rulebook, row by row, and each row sums to 100", () => {
    expect([5, 6, 7, 8, 9].map(upgradeOdds)).toEqual([
      [75, 22, 2, 1],
      [65, 28, 5, 2],
      [55, 33, 8, 4],
      [45, 37, 12, 6],
      [35, 40, 16, 9],
    ]);
    for (const row of GEAR_UPGRADE_ODDS) expect(row.reduce((a, b) => a + b, 0)).toBe(100);
  });
});

describe("R-23.26 a broken item gives no stats", () => {
  it("R-23.26: itemStatEntries is empty for a broken item and full for the same item repaired", () => {
    expect(itemStatEntries(GLOVES)).toHaveLength(4);
    expect(itemStatEntries({ ...GLOVES, broken: false })).toHaveLength(4);
    expect(itemStatEntries({ ...GLOVES, broken: true })).toEqual([]);
  });

  it("R-23.26, R-23.15: a broken equipped item adds no build entry to the run", () => {
    expect(foldEquippedGear("archer", [GLOVES]).buildEntries.length).toBeGreaterThan(0);
    expect(foldEquippedGear("archer", [{ ...GLOVES, broken: true }]).buildEntries).toEqual([]);
  });
});
