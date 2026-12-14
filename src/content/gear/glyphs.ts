/**
 * `content/gear/glyphs` — the glyph traits and a weapon's socket count (`R-23.40`). The stat
 * lines glyphs give are `glyphStatEntries` in `stats.ts`. Pure.
 */

import { GLYPH_SOCKETS_BASE } from "./constants";
import type { BuildStatKey } from "./types";

/**
 * `R-23.40` — the traits a glyph may carry, ascending id: every build stat key but `elementPct`
 * (an element line needs an element a glyph does not roll).
 */
export const GLYPH_TRAITS: readonly BuildStatKey[] = [
  "areaDamagePct",
  "basicAttackDamagePct",
  "basicAttackSpeedPct",
  "critChance",
  "critMultiplier",
  "damagePct",
  "damageReduction",
  "dashRechargePct",
  "evadeChance",
  "healthRegenPerSecond",
  "maxHealthFlat",
  "maxHealthPct",
  "moveSpeedPct",
  "pickupRadiusPct",
  "skillCooldownPct",
];

/** Whether `trait` is a glyph trait (`R-23.40`). */
export function isGlyphTrait(trait: string): trait is BuildStatKey {
  return (GLYPH_TRAITS as readonly string[]).includes(trait);
}

/** `R-23.40` — the glyph sockets of a weapon at `awakening` stars. */
export function glyphSocketsOf(awakening = 0): number {
  return GLYPH_SOCKETS_BASE + Math.max(0, Math.floor(awakening));
}
