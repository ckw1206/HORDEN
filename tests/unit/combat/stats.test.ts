/**
 * `sim/combat/stats` tests (task 21). Every test name contains the `R-*` it
 * asserts.
 */
import { describe, expect, it } from "vitest";
import {
  CRIT_CHANCE_CAP,
  CRIT_MULT_CAP,
  DR_CAP,
  RESIST_CAP,
  RESIST_FLOOR,
  recomputeStatBlock,
  type StatModifier,
} from "@/sim/combat";

function mod(
  id: number,
  stat: StatModifier["stat"],
  op: StatModifier["op"],
  value: number,
): StatModifier {
  return { id, sourceKind: "runUpgrade", sourceId: `m${id}`, stat, op, value };
}

describe("stat recompute (03 §4)", () => {
  it("R-6.2: percentage bonuses form ONE pool — each pctAdd adds to the sum, evaluated once", () => {
    // Three distinct percentage bonuses accumulate additively inside the pool:
    // 1 + 0.30 + 0.20 + 0.15 = 1.65, not 1.30 × 1.20 × 1.15.
    const block = recomputeStatBlock({}, [
      mod(1, "damagePct", "pctAdd", 0.3),
      mod(2, "damagePct", "pctAdd", 0.2),
      mod(3, "damagePct", "pctAdd", 0.15),
    ]);
    expect(block.damagePctPool).toBeCloseTo(1.65, 12);
  });

  it("R-6.2: flat adds are summed before the pool (05 §4 assembly order is id-ordered)", () => {
    const block = recomputeStatBlock({ damageFlat: 5 }, [mod(1, "damageFlat", "flat", 5)]);
    expect(block.damageFlat).toBeCloseTo(10, 12);
  });

  it("R-6.3: critChance and critMultiplier are clamped to [0, 1.0] and [1.0, 10.0]", () => {
    const high = recomputeStatBlock({}, [
      mod(1, "critChance", "flat", 5),
      mod(2, "critMultiplier", "flat", 100),
    ]);
    expect(high.critChance).toBe(CRIT_CHANCE_CAP);
    expect(high.critMultiplier).toBe(CRIT_MULT_CAP);

    const low = recomputeStatBlock({}, [
      mod(1, "critChance", "flat", -5),
      mod(2, "critMultiplier", "flat", -5),
    ]);
    expect(low.critChance).toBe(0);
    expect(low.critMultiplier).toBe(1.0);
  });

  it("R-6.4: damageReduction is clamped to [0, DR_CAP]", () => {
    expect(recomputeStatBlock({}, [mod(1, "damageReduction", "flat", 5)]).damageReduction).toBe(
      DR_CAP,
    );
    expect(recomputeStatBlock({}, [mod(1, "damageReduction", "flat", -5)]).damageReduction).toBe(0);
  });

  it("R-6.5: resistance is clamped per element to [RESIST_FLOOR, RESIST_CAP]", () => {
    const block = recomputeStatBlock({}, [
      { ...mod(1, "resistance", "flat", 5), element: "Fire" },
      { ...mod(2, "resistance", "flat", -5), element: "Water" },
    ]);
    expect(block.resistance.Fire).toBe(RESIST_CAP);
    expect(block.resistance.Water).toBe(RESIST_FLOOR);
  });

  it("R-6.2: elementPct forms its own per-element pool; a foreign element's modifier is ignored", () => {
    const block = recomputeStatBlock({}, [
      { ...mod(1, "elementPct", "pctAdd", 0.5), element: "Fire" },
      { ...mod(2, "elementPct", "pctAdd", 0.5), element: "Water" },
    ]);
    expect(block.elementPctPool.Fire).toBeCloseTo(1.5, 12);
    expect(block.elementPctPool.Water).toBeCloseTo(1.5, 12);
    expect(block.elementPctPool.Earth).toBeCloseTo(1.0, 12);
  });

  it("R-6.10: reassembly is a pure function of (base, modifiers) — two calls agree bit-for-bit", () => {
    const mods = [
      mod(1, "damagePct", "pctAdd", 0.2),
      mod(2, "damagePct", "pctAdd", 0.1),
      mod(3, "damageFlat", "flat", 7),
    ];
    const a = recomputeStatBlock({ damageFlat: 3 }, mods);
    const b = recomputeStatBlock({ damageFlat: 3 }, mods);
    expect(a).toEqual(b);
  });

  it("R-16.4: the fold consumes the input array in ascending id, unsorted input is a loud failure", () => {
    // The fold no longer copies and sorts the list (that was a per-tick
    // allocation on the update hot path, AGENTS.md §4). R-16.4 fixes ascending
    // id as the accumulation order and the one insertion site
    // (`addStatModifier`) upholds it, so an out-of-order list is a caller defect
    // and must throw rather than silently diverge the float accumulation.
    const ascending = [mod(1, "damagePct", "pctAdd", 0.1), mod(2, "damagePct", "pctAdd", 0.2)];
    const shuffled = [ascending[1]!, ascending[0]!];
    expect(recomputeStatBlock({}, ascending).damagePctPool).toBeCloseTo(1.3, 12);
    expect(() => recomputeStatBlock({}, shuffled)).toThrow(/ascending id order/);
  });

  it("R-16.4: equal ids are allowed (a stable order is not required) — only descending is rejected", () => {
    const block = recomputeStatBlock({}, [
      mod(1, "damagePct", "pctAdd", 0.1),
      mod(1, "damagePct", "pctAdd", 0.2),
    ]);
    expect(block.damagePctPool).toBeCloseTo(1.3, 12);
  });

  it("R-8.8 (stacking seam): a stackGroup contributes its maximum value once, not the sum", () => {
    const block = recomputeStatBlock({}, [
      { ...mod(1, "poise", "flat", 3), stackGroup: "slow" },
      { ...mod(2, "poise", "flat", 5), stackGroup: "slow" },
    ]);
    // strongest-wins: max(3, 5) = 5, not 8
    expect(block.poise).toBeCloseTo(5, 12);
  });

  it("R-16.4: recomputeStatBlock sorts nothing — no copy+sort on the update hot path (AGENTS.md §4)", () => {
    // The defect this pins: the fold previously did `[...modifiers].sort(...)`
    // on every call, and `ExperienceSystem` calls it per tick while an orb
    // exists. A reviewer measured 10 sorts / 10 ticks with orbs vs 0 without.
    // Instrumenting `Array.prototype.sort` is a deterministic, allocation-free
    // way to assert the copy+sort is gone: the fold consumes the ascending list
    // as given.
    const ascending = [mod(1, "damagePct", "pctAdd", 0.1), mod(2, "damagePct", "pctAdd", 0.2)];
    const originalSort = Array.prototype.sort;
    let sortCalls = 0;
    Array.prototype.sort = function (this: unknown[], ...args: unknown[]) {
      sortCalls += 1;
      return (originalSort as (...a: unknown[]) => unknown[]).apply(this, args);
    } as typeof Array.prototype.sort;
    try {
      recomputeStatBlock({}, ascending);
    } finally {
      Array.prototype.sort = originalSort;
    }
    expect(sortCalls, "recomputeStatBlock must not sort its input (R-16.4)").toBe(0);
  });
});
