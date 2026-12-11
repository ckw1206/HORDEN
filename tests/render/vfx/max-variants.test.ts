// D-652: a skill marked maxed draws its own max-level set, shape and reach; unmarking restores it.
import { afterEach, describe, expect, it } from "vitest";
import {
  SET_REACH,
  VFX_SETS,
  VFX_SHAPES,
  baseSetIndex,
  clearSkillsMaxed,
  liveSetIndex,
  setSkillMaxed,
  vfxSetIndex,
} from "@/render/effects";
import { MAX_SKILLS } from "@/render/effects/max-variants";

afterEach(() => clearSkillsMaxed());

describe("D-652 max-level effect sets", () => {
  it("every max skill has its own set with its own shape, and it differs from the base look", () => {
    for (const [skillId, shapeKey] of Object.entries(MAX_SKILLS)) {
      const base = vfxSetIndex(skillId);
      const max = vfxSetIndex(`${skillId}_max`);
      expect(base, skillId).toBeGreaterThanOrEqual(0);
      expect(max, skillId).toBeGreaterThan(base);
      expect(VFX_SETS[max]!.variantOf).toBe(skillId);
      expect(VFX_SETS[max]!.shape).toBe(shapeKey);
      expect(VFX_SETS[max]!.shape).not.toBe(VFX_SETS[base]!.shape);
      expect(JSON.stringify(VFX_SHAPES[VFX_SETS[max]!.shape].body)).not.toBe(
        JSON.stringify(VFX_SHAPES[VFX_SETS[base]!.shape].body),
      );
      expect(baseSetIndex(max)).toBe(base);
    }
  });

  it("marking a skill maxed redirects its set lookup, and unmarking restores it", () => {
    const base = vfxSetIndex("cleave");
    const max = vfxSetIndex("cleave_max");
    setSkillMaxed("cleave", true);
    expect(vfxSetIndex("cleave")).toBe(max);
    expect(liveSetIndex(base)).toBe(max);
    expect(vfxSetIndex("cleaving_wave")).not.toBe(vfxSetIndex("cleave_max"));
    setSkillMaxed("cleave", false);
    expect(vfxSetIndex("cleave")).toBe(base);
    setSkillMaxed("cleave", true);
    clearSkillsMaxed();
    expect(vfxSetIndex("cleave")).toBe(base);
  });

  it("a skill with no max look is ignored", () => {
    const i = vfxSetIndex("ember_mote");
    setSkillMaxed("ember_mote", true);
    expect(vfxSetIndex("ember_mote")).toBe(i);
  });

  it("the max Skyfall Volley spans the radius its track grows to", () => {
    expect(SET_REACH[vfxSetIndex("skyfall_volley_max")]).toBeCloseTo(
      SET_REACH[vfxSetIndex("skyfall_volley")]! + 1 + 1.5,
      5,
    );
  });
});
