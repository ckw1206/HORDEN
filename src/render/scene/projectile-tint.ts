/**
 * `render/scene/projectile-tint` — the colour of a player projectile's body (`09` §10.9, `22`).
 * L4, headless.
 *
 * The render snapshot's tint lane of a projectile row carries the emitting skill's row in the
 * ability table plus one (`0` for none). {@link PROJECTILE_TINT_LINEAR} turns that number into
 * the primary colour of the skill's effect set (`R-25.2`), so the body is drawn in the skill's
 * colour; a skill with no set, and an unknown row, stay untinted white.
 */

import { ABILITY_DEFS } from "@/content/abilities";
import {
  SET_ATTACHED,
  VFX_COLOURS,
  VFX_COLOUR_TOKENS,
  VFX_SETS,
  vfxSetIndex,
} from "@/render/effects";
import { srgbToLinear } from "./palette";

/** Linear RGB per published tint value (`0` = none, then ability row + 1), three floats each. */
export const PROJECTILE_TINT_LINEAR: Float32Array = (() => {
  const out = new Float32Array((ABILITY_DEFS.length + 1) * 3).fill(1);
  ABILITY_DEFS.forEach((def, row) => {
    const set = vfxSetIndex(def.id);
    if (set < 0) return;
    const token = VFX_SETS[set]!.colour;
    if (!VFX_COLOUR_TOKENS.includes(token)) return;
    const hex = VFX_COLOURS[token].primary;
    out[(row + 1) * 3] = srgbToLinear(((hex >> 16) & 255) / 255);
    out[(row + 1) * 3 + 1] = srgbToLinear(((hex >> 8) & 255) / 255);
    out[(row + 1) * 3 + 2] = srgbToLinear((hex & 255) / 255);
  });
  return out;
})();

/**
 * `R-32.2`: the effect set slot whose body rides a projectile row, by published tint value
 * (`0` = none, then ability row + 1), or `-1` for a row with no attached body (the generic bolt draws).
 */
export const PROJECTILE_SET_OF_TINT: Int16Array = (() => {
  const out = new Int16Array(ABILITY_DEFS.length + 1).fill(-1);
  ABILITY_DEFS.forEach((def, row) => {
    const set = vfxSetIndex(def.id);
    if (set >= 0 && SET_ATTACHED[set] === 1) out[row + 1] = set;
  });
  return out;
})();

/** Write the body colour for published tint `value` into `out[offset..offset+2]`; a no-op for `0` or out of range. */
export function writeProjectileTint(out: Float32Array, offset: number, value: number): void {
  const base = value * 3;
  if (!(value >= 1) || base + 2 >= PROJECTILE_TINT_LINEAR.length) return;
  out[offset] = PROJECTILE_TINT_LINEAR[base]!;
  out[offset + 1] = PROJECTILE_TINT_LINEAR[base + 1]!;
  out[offset + 2] = PROJECTILE_TINT_LINEAR[base + 2]!;
}
