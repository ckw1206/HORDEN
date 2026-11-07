/**
 * The allocation-free per-stat folds the sim reads each tick
 * (`sim/progression/derived-stats`) must equal `recomputeStatBlock`'s fold for the
 * same modifier list: `R-6.2` (one pool), `R-6.3` (crit clamps), `R-7.1`, `R-3.1`,
 * `R-7.10`. A drift here would make the per-tick readers disagree with the block
 * the rest of the sim (and `R-6.10`'s purity) is stated against.
 */
import { describe, expect, it } from "vitest";
import { applyHeal, createHealth, recomputeStatBlock, type StatModifier } from "@/sim/combat";
import {
  createRunProgression,
  runCritChance,
  runCritMultiplier,
  runDamageFlat,
  runDamagePctPool,
  runHealingEffectiveness,
  runMaxHealthFlat,
  runMaxHealthPct,
  runMoveSpeedPct,
} from "@/sim/progression";

function mod(
  id: number,
  stat: StatModifier["stat"],
  op: StatModifier["op"],
  value: number,
  stackGroup?: string,
): StatModifier {
  return {
    id,
    sourceKind: "runUpgrade",
    sourceId: `m${id}`,
    stat,
    op,
    value,
    ...(stackGroup === undefined ? {} : { stackGroup }),
  };
}

const SETS: readonly (readonly StatModifier[])[] = [
  [],
  [mod(1, "damagePct", "pctAdd", 0.06)],
  [
    mod(1, "damagePct", "pctAdd", 0.06),
    mod(2, "abilityPct", "pctAdd", 0.06),
    mod(3, "evolutionPct", "pctAdd", 0.25),
    mod(4, "damagePct", "pctAdd", 0.06),
    mod(5, "damageFlat", "flat", 3),
    mod(6, "critChance", "flat", 0.03),
    mod(7, "critChance", "flat", 0.03),
    mod(8, "critMultiplier", "flat", 0.5),
    mod(9, "maxHealthPct", "pctAdd", 0.08),
    mod(10, "maxHealthFlat", "flat", 10),
    mod(11, "moveSpeedPct", "pctAdd", 0.05),
    mod(12, "healingEffectiveness", "pctAdd", 0.25),
  ],
  [
    mod(1, "critChance", "flat", 0.8),
    mod(2, "critChance", "flat", 0.8),
    mod(3, "critMultiplier", "flat", 40),
    mod(4, "moveSpeedPct", "pctAdd", 0.1),
    mod(5, "moveSpeedPct", "pctAdd", 0.3, "slow"),
    mod(6, "moveSpeedPct", "pctAdd", 0.2, "slow"),
    mod(7, "moveSpeedPct", "pctAdd", 0.4, "haste"),
    mod(8, "damagePct", "pctAdd", 0.1, "g"),
    mod(9, "damagePct", "pctAdd", 0.3, "g"),
  ],
  [mod(1, "critChance", "flat", -0.5), mod(2, "critMultiplier", "flat", -3)],
];

describe("per-stat folds equal the stat block's fold", () => {
  SETS.forEach((modifiers, index) => {
    it(`R-6.2, R-6.3, R-7.1, R-3.1, R-7.10: modifier set ${index} folds identically`, () => {
      const run = createRunProgression();
      run.modifiers.push(...modifiers);
      const block = recomputeStatBlock({}, modifiers);

      expect(runDamagePctPool(run)).toBe(block.damagePctPool);
      expect(runDamageFlat(run)).toBe(block.damageFlat);
      expect(runCritChance(run)).toBe(block.critChance);
      expect(runCritMultiplier(run)).toBe(block.critMultiplier);
      expect(runMoveSpeedPct(run)).toBe(block.moveSpeedPct);
      expect(runHealingEffectiveness(run)).toBe(1 + block.healingEffectiveness);
      // R-7.1: the block's own maxHealth term is not the rule's formula, so check
      // the sums the rule's formula reads against the modifiers directly.
      const pct = modifiers
        .filter((m) => m.stat === "maxHealthPct" && m.op === "pctAdd")
        .reduce((sum, m) => sum + m.value, 0);
      const flat = modifiers
        .filter((m) => m.stat === "maxHealthFlat" && m.op === "flat")
        .reduce((sum, m) => sum + m.value, 0);
      expect(runMaxHealthPct(run)).toBe(pct);
      expect(runMaxHealthFlat(run)).toBe(flat);
    });
  });

  it("R-6.3: the clamps bite (the sets above reach both bounds)", () => {
    const over = createRunProgression();
    over.modifiers.push(...SETS[3]!);
    expect(runCritChance(over)).toBe(1);
    expect(runCritMultiplier(over)).toBe(10);
    const under = createRunProgression();
    under.modifiers.push(...SETS[4]!);
    expect(runCritChance(under)).toBe(0);
    expect(runCritMultiplier(under)).toBe(1);
  });

  it("R-8.8: a stack group contributes its strongest member once", () => {
    const run = createRunProgression();
    run.modifiers.push(...SETS[3]!);
    // 0.1 + max(0.3, 0.2) + 0.4
    expect(runMoveSpeedPct(run)).toBeCloseTo(0.1 + 0.3 + 0.4, 12);
    // pool: 1 + max(0.1, 0.3)
    expect(runDamagePctPool(run)).toBeCloseTo(1.3, 12);
  });
});

describe("R-7.10 applyHeal effectiveness", () => {
  it("R-7.10: the default effectiveness of 1 leaves a heal unscaled", () => {
    const record = createHealth();
    record.maxHealth = 100;
    record.health = 10;
    applyHeal(record, 20);
    expect(record.health).toBe(30);
  });

  it("R-7.10: effectiveness scales the amount, then the heal clamps to maxHealth", () => {
    const record = createHealth();
    record.maxHealth = 100;
    record.health = 10;
    applyHeal(record, 20, 1.5);
    expect(record.health).toBe(40);
    applyHeal(record, 1000, 1.5);
    expect(record.health).toBe(100);
  });
});
