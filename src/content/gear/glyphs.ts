/**
 * `content/gear/glyphs` — the glyph traits and a weapon's socket count (`R-23.40`). The stat
 * lines glyphs give are `glyphStatEntries` in `stats.ts`. Pure.
 */

import { GLYPH_SOCKETS_BASE, MASTERY_RANK_VICTORIES } from "./constants";
import type { BuildStatKey, GlyphTraitId, SignatureTraitDef, SignatureTraitId } from "./types";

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

/**
 * `R-23.44` — each weapon base's signature trait (`R-23.43`), ascending base id. Its glyph's main
 * trait gives its budget points to both stats, on that base only.
 */
export const SIGNATURE_TRAITS: readonly SignatureTraitDef[] = [
  {
    id: "daybreak_cleave",
    baseId: "dawnsplitter_greatsword",
    displayName: "Daybreak Cleave",
    nameZhHant: "破曉斬",
    stats: ["critMultiplier", "damagePct"],
  },
  {
    id: "ember_bloom",
    baseId: "emberwood_staff",
    displayName: "Ember Bloom",
    nameZhHant: "燼火綻放",
    stats: ["areaDamagePct", "skillCooldownPct"],
  },
  {
    id: "rooted_guard",
    baseId: "ironroot_sword_shield",
    displayName: "Rooted Guard",
    nameZhHant: "根盾不移",
    stats: ["damageReduction", "maxHealthPct"],
  },
  {
    id: "gale_volley",
    baseId: "windthread_longbow",
    displayName: "Gale Volley",
    nameZhHant: "疾風連射",
    stats: ["basicAttackSpeedPct", "critChance"],
  },
];

/** `R-23.43` — the signature trait with `id`, or `undefined`. */
export function signatureTraitById(id: string): SignatureTraitDef | undefined {
  return SIGNATURE_TRAITS.find((def) => def.id === id);
}

/** `R-23.43` — the signature trait of weapon base `baseId`, or `undefined`. */
export function signatureTraitOf(baseId: string): SignatureTraitDef | undefined {
  return SIGNATURE_TRAITS.find((def) => def.baseId === baseId);
}

/** Whether `trait` is a signature trait (`R-23.43`). */
export function isSignatureTrait(trait: string): trait is SignatureTraitId {
  return signatureTraitById(trait) !== undefined;
}

/** Whether `trait` may be a glyph's main trait: a glyph trait or a signature trait (`R-23.43`). */
export function isGlyphMainTrait(trait: string): trait is GlyphTraitId {
  return isGlyphTrait(trait) || isSignatureTrait(trait);
}

/** `R-23.43` — the mastery rank `victories` reach: how many `MASTERY_RANK_VICTORIES` they meet. */
export function masteryRankOf(victories: number): number {
  return MASTERY_RANK_VICTORIES.filter((needed) => victories >= needed).length;
}
