// D-652: each Warrior and Archer skill's level 5 is its own upgrade, not a damage bump alone. The
// test fails when a track entry is removed or reverted to a plain +35%.
import { describe, expect, it } from "vitest";
import { ABILITY_DEFS, abilityDefsById } from "@/content/abilities";
import { createAbilityStats, fillAbilityStats } from "@/sim/abilities";

const BY_ID = abilityDefsById(ABILITY_DEFS);

function statsAt(id: string, level: number) {
  const def = BY_ID.get(id)!;
  const out = createAbilityStats();
  fillAbilityStats(def, level, out);
  return out;
}

describe("D-652 Warrior and Archer max-level skills", () => {
  it("cleave: Earthrend widens the arc and lengthens the reach", () => {
    const four = statsAt("cleave", 4);
    const five = statsAt("cleave", 5);
    expect(five.angleDeg).toBe(four.angleDeg + 30);
    expect(five.range).toBeGreaterThan(four.range);
    expect(five.baseDamage).toBeGreaterThan(four.baseDamage);
  });

  it("cleaving_wave: pierces six more foes and flies farther", () => {
    const four = statsAt("cleaving_wave", 4);
    const five = statsAt("cleaving_wave", 5);
    expect(five.piercing).toBe(four.piercing + 2);
    expect(five.range).toBe(four.range + 1);
  });

  it("wheeling_blade: one more blade", () => {
    const four = statsAt("wheeling_blade", 4);
    const five = statsAt("wheeling_blade", 5);
    expect(five.projectileCount).toBe(four.projectileCount + 1);
  });

  it("thornstorm_flurry: a wider, longer sweep", () => {
    const four = statsAt("thornstorm_flurry", 4);
    const five = statsAt("thornstorm_flurry", 5);
    expect(five.angleDeg).toBe(four.angleDeg + 40);
    expect(five.range).toBeGreaterThan(four.range);
  });

  it("thornline_eruption: a wider line", () => {
    const four = statsAt("thornline_eruption", 4);
    const five = statsAt("thornline_eruption", 5);
    expect(five.radiusM).toBeCloseTo(four.radiusM + 0.4, 5);
  });

  it("swiftshot: arrows pierce and crit more", () => {
    const four = statsAt("swiftshot", 4);
    const five = statsAt("swiftshot", 5);
    expect(five.piercing).toBe(four.piercing + 1);
    expect(five.critChanceBonus).toBeCloseTo(four.critChanceBonus + 0.05, 5);
  });

  it("skyfall_volley: a wider, longer volley", () => {
    const four = statsAt("skyfall_volley", 4);
    const five = statsAt("skyfall_volley", 5);
    expect(five.radiusM).toBe(four.radiusM + 1);
    expect(five.areaDurationS).toBeCloseTo(four.areaDurationS + 0.5, 5);
  });

  it("every level-5 card says what changes, in both languages", () => {
    for (const id of [
      "cleave",
      "cleaving_wave",
      "wheeling_blade",
      "thornstorm_flurry",
      "thornline_eruption",
      "swiftshot",
      "skyfall_volley",
    ]) {
      const entry = BY_ID.get(id)!.upgradeTrack.find((e) => e.level === 5)!;
      expect(entry.effectText.length, id).toBeGreaterThan(40);
      expect(entry.effectTextZhHant ?? "", id).not.toBe("");
    }
  });
});
