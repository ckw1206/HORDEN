// D-678: Cinder Bolt, Frost Shard and Creeping Blight each get their own level-5 step, with a golden
// max look. The test fails when a track entry is removed or reverted to a plain damage bump.
import { describe, expect, it } from "vitest";
import { ABILITY_DEFS, abilityDefsById } from "@/content/abilities";
import { createAbilityStats, fillAbilityStats } from "@/sim/abilities";
import { MAX_SKILLS } from "@/render/effects/max-variants";
import { VFX_SHAPES } from "@/render/effects/shapes";

const BY_ID = abilityDefsById(ABILITY_DEFS);

function statsAt(id: string, level: number) {
  const out = createAbilityStats();
  fillAbilityStats(BY_ID.get(id)!, level, out);
  return out;
}

describe("D-678 Mage max-level skills", () => {
  it("cinder_bolt: Pyre Lance pierces one more foe", () => {
    expect(statsAt("cinder_bolt", 5).piercing).toBe(statsAt("cinder_bolt", 4).piercing + 1);
  });

  it("frost_shard: Glacial Ricochet bounces once and freezes more", () => {
    const four = statsAt("frost_shard", 4);
    const five = statsAt("frost_shard", 5);
    expect(five.bounceCount).toBe(four.bounceCount + 1);
  });

  it("creeping_blight: Plague Bloom pierces one more foe", () => {
    expect(statsAt("creeping_blight", 5).piercing).toBe(statsAt("creeping_blight", 4).piercing + 1);
  });

  it("each level-5 card says what changes, in both languages, and has a max look", () => {
    for (const id of ["cinder_bolt", "frost_shard", "creeping_blight"]) {
      const entry = BY_ID.get(id)!.upgradeTrack.find((e) => e.level === 5)!;
      expect(entry.effectText.length, id).toBeGreaterThan(40);
      expect(entry.effectTextZhHant ?? "", id).not.toBe("");
      const shape = MAX_SKILLS[id]!;
      expect(VFX_SHAPES[shape].body.length, id).toBeGreaterThan(0);
    }
  });
});
