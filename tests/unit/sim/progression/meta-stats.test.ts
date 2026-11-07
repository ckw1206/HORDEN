/**
 * `R-15.13` / `R-15.9`: `metaStatsFromLevels` computes each meta stat from the five upgrade levels
 * and the authored R-15.5 numbers, clamps each at `META_STAT_MULT_CAP - 1`, and adds two upgrades
 * on one stat before the clamp.
 */
import { describe, expect, it } from "vitest";
import { META_STAT_MULT_CAP, META_UPGRADE_DEFS } from "@/content/meta";
import type { MetaStatKey, MetaUpgradeId } from "@/core/contracts";
import { metaStatsFromLevels, resolveMetaStats } from "@/sim/progression";

const CAP = META_STAT_MULT_CAP - 1;
const LEVELS = [1, 5, 6, 7, 8, 9, 10] as const;

function allAt(id: MetaUpgradeId, level: number) {
  return { [id]: level } as Partial<Record<MetaUpgradeId, number>>;
}

/** The expected clamp of R-15.9, computed from the R-15.5 numbers on the records. */
function expectedFor(id: MetaUpgradeId, level: number): number {
  const def = META_UPGRADE_DEFS.find((d) => d.id === id)!;
  return Math.min(CAP, def.effectPerLevel * level);
}

/** The first tested level at which the unclamped sum exceeds the cap, or `null`. */
function firstBindingLevel(id: MetaUpgradeId): number | null {
  const def = META_UPGRADE_DEFS.find((d) => d.id === id)!;
  for (let level = 1; level <= def.levelMax; level += 1) {
    if (def.effectPerLevel * level > CAP) return level;
  }
  return null;
}

describe("R-15.13 + R-15.9: metaStatsFromLevels", () => {
  for (const def of META_UPGRADE_DEFS) {
    for (const level of LEVELS) {
      it(`R-15.13: ${def.id} at level ${level} feeds ${def.stat} with the R-15.9 clamp`, () => {
        const stats = metaStatsFromLevels(allAt(def.id, level));
        expect(stats[def.stat]).toBeCloseTo(expectedFor(def.id, level), 12);
        for (const key of Object.keys(stats) as MetaStatKey[]) {
          if (key !== def.stat) expect(stats[key]).toBe(0);
        }
      });
    }
  }

  it("R-15.9: the clamp first binds at vitality 7, power 9, recovery 6, never agility or precision", () => {
    expect(firstBindingLevel("vitality")).toBe(7);
    expect(firstBindingLevel("power")).toBe(9);
    expect(firstBindingLevel("recovery")).toBe(6);
    expect(firstBindingLevel("agility")).toBeNull();
    expect(firstBindingLevel("precision")).toBeNull();
    // The function itself: one level below the binding level is the raw sum, the binding level
    // is exactly the cap.
    expect(metaStatsFromLevels({ vitality: 6 }).maxHealthPct).toBeCloseTo(0.24, 12);
    expect(metaStatsFromLevels({ vitality: 7 }).maxHealthPct).toBe(CAP);
    expect(metaStatsFromLevels({ vitality: 10 }).maxHealthPct).toBe(CAP);
    expect(metaStatsFromLevels({ power: 8 }).damagePct).toBeCloseTo(0.24, 12);
    expect(metaStatsFromLevels({ power: 9 }).damagePct).toBe(CAP);
    expect(metaStatsFromLevels({ recovery: 5 }).healingEffectivenessPct).toBeCloseTo(CAP, 12);
    expect(metaStatsFromLevels({ recovery: 6 }).healingEffectivenessPct).toBe(CAP);
    expect(metaStatsFromLevels({ agility: 10 }).moveSpeedPct).toBeCloseTo(0.2, 12);
    expect(metaStatsFromLevels({ precision: 10 }).critChance).toBeCloseTo(0.15, 12);
  });

  it("R-15.13: an empty level record gives every term zero (a fresh profile)", () => {
    const stats = metaStatsFromLevels({});
    expect(Object.values(stats)).toEqual([0, 0, 0, 0, 0]);
    expect(resolveMetaStats(stats).isEmpty).toBe(true);
  });

  it("R-15.13: levels above the cap level read as the cap level and negative levels as zero", () => {
    expect(metaStatsFromLevels({ agility: 99 }).moveSpeedPct).toBeCloseTo(0.2, 12);
    expect(metaStatsFromLevels({ agility: -3 }).moveSpeedPct).toBe(0);
  });

  it("R-15.13: two upgrades feeding one stat add before the clamp", () => {
    // The authored records feed one stat each, so two synthetic feeders of `maxHealthPct` stand in:
    // each alone is below the cap, together their sum is above it.
    const base = META_UPGRADE_DEFS[0]!;
    const a = { ...base, id: "vitality" as const, effectPerLevel: 0.15, levelMax: 10 };
    const b = {
      ...base,
      id: "power" as const,
      stat: "maxHealthPct" as const,
      effectPerLevel: 0.15,
    };
    expect(metaStatsFromLevels({ vitality: 1 }, [a, b]).maxHealthPct).toBeCloseTo(0.15, 12);
    expect(metaStatsFromLevels({ power: 1 }, [a, b]).maxHealthPct).toBeCloseTo(0.15, 12);
    expect(metaStatsFromLevels({ vitality: 1, power: 1 }, [a, b]).maxHealthPct).toBe(CAP);
    // Below the cap the two add: 0.15 + 0.05.
    const c = { ...b, effectPerLevel: 0.05 };
    expect(metaStatsFromLevels({ vitality: 1, power: 1 }, [a, c]).maxHealthPct).toBeCloseTo(
      0.2,
      12,
    );
  });

  it("R-15.13: resolveMetaStats reads an omitted or invalid key as zero and freezes the record", () => {
    const resolved = resolveMetaStats({ damagePct: 0.1, critChance: Number.NaN });
    expect(resolved.damagePct).toBe(0.1);
    expect(resolved.critChance).toBe(0);
    expect(resolved.maxHealthPct).toBe(0);
    expect(resolved.vector).toEqual([0, 0.1, 0, 0, 0]);
    expect(resolved.isEmpty).toBe(false);
    expect(Object.isFrozen(resolved)).toBe(true);
    expect(Object.isFrozen(resolved.vector)).toBe(true);
  });
});
