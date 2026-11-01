import { describe, expect, it } from "vitest";
import {
  FORTUNE_WEIGHT_COEF,
  normalizeTierWeights,
  RARITY_BASE_COMMON,
  RARITY_BASE_EPIC,
  RARITY_BASE_LEGENDARY,
  RARITY_BASE_RARE,
  RARITY_LEVEL_EPIC,
  RARITY_LEVEL_LEGENDARY,
  RARITY_LEVEL_RARE,
  SYNERGY_WEIGHT_MULT,
  synergyMultiplier,
  tierRawWeight,
  TIER_ORDER,
} from "@/sim/upgrades";
import type { Rarity } from "@/core/content-enums";

/**
 * `R-10.3` base/level weights and `R-10.4` fortune, tested in **both
 * directions** (`AGENTS.md` §6): raising `L`/`fortune` must move a non-common
 * weight up, lowering must move it down, and `w_c` must not move at all. A test
 * that only checked one direction would pass on an implementation that ignored
 * the term entirely (trap 5 in the brief).
 */
describe("sim/upgrades rarity weights (R-10.3, R-10.4)", () => {
  const ALL_TIERS: readonly Rarity[] = TIER_ORDER;

  it("R-10.3 matches the base weights at level 0, fortune 0", () => {
    expect(tierRawWeight("Common", 0, 0)).toBe(RARITY_BASE_COMMON);
    expect(tierRawWeight("Rare", 0, 0)).toBe(RARITY_BASE_RARE);
    expect(tierRawWeight("Epic", 0, 0)).toBe(RARITY_BASE_EPIC);
    expect(tierRawWeight("Legendary", 0, 0)).toBe(RARITY_BASE_LEGENDARY);
  });

  it("R-10.3 adds each tier's level term, and leaves Common unchanged", () => {
    const L = 10;
    // Non-common: base + levelTerm × L.
    expect(tierRawWeight("Rare", L, 0)).toBeCloseTo(RARITY_BASE_RARE + RARITY_LEVEL_RARE * L, 12);
    expect(tierRawWeight("Epic", L, 0)).toBeCloseTo(RARITY_BASE_EPIC + RARITY_LEVEL_EPIC * L, 12);
    expect(tierRawWeight("Legendary", L, 0)).toBeCloseTo(
      RARITY_BASE_LEGENDARY + RARITY_LEVEL_LEGENDARY * L,
      12,
    );
    // Common's level term is constant: unchanged by L (R-10.3's table).
    expect(tierRawWeight("Common", L, 0)).toBe(tierRawWeight("Common", 0, 0));
  });

  it("R-10.3 raises each non-common weight with L and lowers it as L drops", () => {
    for (const tier of ["Rare", "Epic", "Legendary"] as const) {
      expect(tierRawWeight(tier, 10, 0)).toBeGreaterThan(tierRawWeight(tier, 0, 0));
      expect(tierRawWeight(tier, 0, 0)).toBeLessThan(tierRawWeight(tier, 10, 0));
    }
  });

  it("R-10.4 multiplies only non-common weights by (1 + FORTUNE_WEIGHT_COEF × fortune)", () => {
    const fortune = 10;
    const factor = 1 + FORTUNE_WEIGHT_COEF * fortune;

    // Common: unchanged by fortune.
    expect(tierRawWeight("Common", 0, fortune)).toBe(tierRawWeight("Common", 0, 0));
    // Non-common: scaled by exactly the factor.
    expect(tierRawWeight("Rare", 0, fortune)).toBeCloseTo(RARITY_BASE_RARE * factor, 12);
    expect(tierRawWeight("Epic", 0, fortune)).toBeCloseTo(RARITY_BASE_EPIC * factor, 12);
    expect(tierRawWeight("Legendary", 0, fortune)).toBeCloseTo(RARITY_BASE_LEGENDARY * factor, 12);
  });

  it("R-10.4 raises non-common weights for positive fortune and lowers them for negative", () => {
    for (const tier of ["Rare", "Epic", "Legendary"] as const) {
      expect(tierRawWeight(tier, 0, 10)).toBeGreaterThan(tierRawWeight(tier, 0, 0));
      expect(tierRawWeight(tier, 0, -5)).toBeLessThan(tierRawWeight(tier, 0, 0));
    }
    // Common does not move in either direction.
    expect(tierRawWeight("Common", 0, 10)).toBe(tierRawWeight("Common", 0, -5));
  });

  it("R-10.4 clamps weights to ≥ 0 — the only clamp stated — at deep negative fortune", () => {
    // A multiplier below zero would make a non-common raw weight negative
    // without the clamp; the clamp floors it at 0.
    for (const tier of ["Rare", "Epic", "Legendary"] as const) {
      expect(tierRawWeight(tier, 0, -100)).toBe(0);
    }
    // Common is never scaled by fortune, so it stays positive (R-10.4).
    expect(tierRawWeight("Common", 0, -100)).toBe(RARITY_BASE_COMMON);
  });

  it("R-10.4 normalizes the tier vector to a probability vector summing to 1", () => {
    const present = new Set<Rarity>(ALL_TIERS);
    const vector = normalizeTierWeights(present, 3, 0);
    const total = vector.reduce((sum, t) => sum + t.p, 0);
    expect(total).toBeCloseTo(1, 12);
    expect(vector.map((t) => t.tier)).toEqual(ALL_TIERS);
  });

  it("R-10.3/R-10.4 normalize over present tiers only; absent tiers contribute 0", () => {
    const vector = normalizeTierWeights(new Set<Rarity>(["Common", "Legendary"]), 0, 0);
    const byTier = new Map(vector.map((t) => [t.tier, t.p]));

    expect(byTier.get("Rare")).toBe(0);
    expect(byTier.get("Epic")).toBe(0);
    // Common:Legendary = 60:3 over the present set.
    expect(byTier.get("Common")! + byTier.get("Legendary")!).toBeCloseTo(1, 12);
    expect(byTier.get("Common")! / byTier.get("Legendary")!).toBeCloseTo(
      RARITY_BASE_COMMON / RARITY_BASE_LEGENDARY,
      12,
    );
  });

  it("R-10.4 yields an all-zero vector when every present weight clamps to 0", () => {
    const vector = normalizeTierWeights(new Set<Rarity>(["Rare", "Epic"]), 0, -100);
    expect(vector.every((t) => t.p === 0)).toBe(true);
  });

  it("R-10.13 applies SYNERGY_WEIGHT_MULT on a tag match and 1 otherwise", () => {
    const owned = new Set(["crit"]);
    expect(synergyMultiplier(["crit"], owned)).toBe(SYNERGY_WEIGHT_MULT);
    expect(synergyMultiplier(["crit", "area"], owned)).toBe(SYNERGY_WEIGHT_MULT);
    expect(synergyMultiplier(["area"], owned)).toBe(1);
    expect(synergyMultiplier([], owned)).toBe(1);
  });
});
