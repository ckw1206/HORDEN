import { BLOOM_SETTING_DEFAULT } from "@/core/contracts";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FX_CORE_GAIN, FX_CORE_WHITE } from "@/render/effects";
import { NUMBER_ATLAS_CELL_PX } from "@/render/feedback";
import { EMISSIVE_GAIN } from "@/render/materials";
import { PRES_RIM_STRENGTH, PRES_TOON_RAMP } from "@/render/models";
import {
  BLOOM_RADIUS,
  BLOOM_STRENGTH,
  BLOOM_THRESHOLD,
  FOG_CONFIG,
  LIGHT_CONFIG,
  LOOT_LIGHT_GAIN,
  POST_MSAA_SAMPLES,
  SHADOW_BLEND_EXP,
  VIGNETTE_INNER,
  VIGNETTE_STRENGTH,
} from "@/render/scene";
import { LIMITS } from "../../../browser/glow-limits";

/**
 * R-29.12 pins every constant of the R-29 table to the rulebook, so a value changed in `src`
 * (or in the pixel spec's limits) without the rulebook, or the other way round, fails here.
 */

const RULES = readFileSync("docs/design/01-core-rules.md", "utf8");
const START = RULES.indexOf("## 29. Output pipeline and lighting grade");
const SECTION = RULES.slice(START, START + RULES.slice(START).search(/\n## (?!29\.)/));
const ROWS = new Map(
  [...SECTION.matchAll(/^\| `([A-Z_ /`]+)` \| ([^|]+) \|/gm)].map(
    (m) => [m[1]!.replaceAll("`", "").replaceAll(" / ", "/"), m[2]!.trim()] as const,
  ),
);

/** What the code holds for each table row, as the table writes it. */
const CODE: Readonly<Record<string, number | string | readonly number[]>> = {
  POST_MSAA_SAMPLES,
  BLOOM_THRESHOLD,
  BLOOM_STRENGTH,
  BLOOM_RADIUS,
  VIGNETTE_STRENGTH,
  VIGNETTE_INNER,
  FX_CORE_GAIN,
  FX_CORE_WHITE,
  EMISSIVE_GAIN,
  LOOT_LIGHT_GAIN,
  KEY_INTENSITY: LIGHT_CONFIG.keyIntensity,
  HEMISPHERE_INTENSITY: LIGHT_CONFIG.hemisphereIntensity,
  AMBIENT_SKY_HEX: `#${LIGHT_CONFIG.hemisphereSkyHex.toString(16)}`,
  "TOON_RAMP_SHADOW/_MID/_LIT": PRES_TOON_RAMP,
  RIM_STRENGTH: PRES_RIM_STRENGTH,
  KEY_DIR_DEFAULT: LIGHT_CONFIG.keyDirDefault,
  "FOG_NEAR_FRAC/FOG_FAR_FRAC": [FOG_CONFIG.nearFraction, FOG_CONFIG.farFraction],
  EXPOSURE_DEFAULT: LIGHT_CONFIG.exposureDefault,
  NUMBER_ATLAS_CELL_PX,
  FX_HUE_SHIFT_MAX_DEG: LIMITS.hueShiftMaxDeg,
  FX_SAT_RETAIN_MIN: LIMITS.satRetainMin,
  FX_WHITE_MAX_FRAC: LIMITS.whiteMaxFrac,
  FX_PLAYER_CONTRAST_RETAIN_MIN: LIMITS.playerContrastRetainMin,
  GRADE_ASHEN_LUMA_RETAIN_MIN: LIMITS.ashenLumaRetainMin,
  SHADOW_BLEND_EXP,
  AMBIENT_LUMA_FLOOR: LIGHT_CONFIG.ambientLumaFloor,
  BLOOM_SETTING_DEFAULT: String(BLOOM_SETTING_DEFAULT),
};

/** The numbers in a table cell, in order: `0.3 / 0.65 / 1.0` or `(−30, −60, −20)` or `0.15 for ...`. */
function numbers(cell: string): number[] {
  return [...cell.replaceAll("−", "-").matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
}

describe("R-29.12 constants", () => {
  it("R-29.12: the table lists every constant the pin knows, and no other", () => {
    expect([...ROWS.keys()].sort()).toEqual(Object.keys(CODE).sort());
  });

  it.each(Object.keys(CODE))("R-29.12: %s equals the rulebook's value", (name) => {
    const cell = ROWS.get(name)!;
    const code = CODE[name]!;
    if (typeof code === "string") {
      expect(cell.replaceAll("`", "")).toBe(code);
    } else if (typeof code === "number") {
      // The first number of the cell: a cell may add a note after it.
      expect(numbers(cell)[0]).toBeCloseTo(code, 12);
    } else {
      expect(numbers(cell)).toEqual(Array.from(code));
    }
  });
});

describe("lowEffectsFor (D-666)", () => {
  it("lets ?fx= beat the setting, and the setting beat the GPU probe", async () => {
    const { lowEffectsFor } = await import("@/render/scene/create-run-renderer");
    expect(lowEffectsFor("low", "high", false)).toBe(true);
    expect(lowEffectsFor("high", "low", true)).toBe(false);
    expect(lowEffectsFor(null, "low", false)).toBe(true);
    expect(lowEffectsFor(null, "high", true)).toBe(false);
    expect(lowEffectsFor(null, "auto", true)).toBe(true);
    expect(lowEffectsFor(null, "auto", false)).toBe(false);
  });
});
