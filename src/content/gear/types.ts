/**
 * `content/gear/types` — the gear records (`20-equipment.md` §2–§4, `R-23.1`–`R-23.5`).
 */

import type { ClassId, GearRarity, GearSlot, UpgradeStatKey } from "@/content/keys";
import type { WeaponType } from "@/content/classes";
import type { Element } from "@/core/content-enums";

/** `R-22.5` — the stat keys a gear line (and a tree node) may carry. */
export type BuildStatKey =
  | "damagePct"
  | "maxHealthPct"
  | "maxHealthFlat"
  | "moveSpeedPct"
  | "critChance"
  | "critMultiplier"
  | "basicAttackDamagePct"
  | "basicAttackSpeedPct"
  | "skillCooldownPct"
  | "areaDamagePct"
  | "elementPct"
  | "damageReduction"
  | "healthRegenPerSecond"
  | "pickupRadiusPct"
  | "evadeChance"
  | "dashRechargePct";

/** The material kinds (`R-23.6`). */
export type MaterialId = "ember_shard" | "aether_core";

/** One stat line of an item or a tree node: a stat key, its mode and its value. */
export interface BuildEntry {
  readonly stat: UpgradeStatKey;
  readonly mode: "flat" | "pct";
  readonly value: number;
  /** Set for `elementPct` only (`R-22.5`: one element per line). */
  readonly element?: Element;
}

/** A stat key plus, for `elementPct`, the element it applies to (`20` §4). */
export interface GearStat {
  readonly stat: BuildStatKey;
  readonly element?: Element;
}

/** One base item (`20` §2): one per (slot, class, weapon type) (`R-23.11`). */
export interface BaseItemDef {
  readonly id: string;
  readonly displayName: string;
  readonly nameZhHant: string;
  readonly slot: GearSlot;
  /** `undefined` for a universal slot (any class). */
  readonly classId?: ClassId;
  /** Set on a weapon only. */
  readonly weaponType?: WeaponType;
}

/** One affix (`20` §4): a stat plus a display word, rollable on the listed slots. */
export interface AffixDef {
  readonly id: string;
  readonly displayName: string;
  readonly nameZhHant: string;
  readonly stat: BuildStatKey;
  readonly element?: Element;
  readonly slots: readonly GearSlot[];
}

/** One rolled affix on an item (`R-23.5`): the id and the quality never change after the drop. */
export interface AffixRoll {
  readonly affixId: string;
  /** In `[GEAR_AFFIX_ROLL_MIN, 1]`. */
  readonly q: number;
}

/** What an item is before it has a uid or an upgrade history: the drop (`R-23.5`). */
export interface GearRoll {
  readonly baseId: string;
  readonly rarity: GearRarity;
  readonly affixes: readonly AffixRoll[];
}

/** The fields the stat and cost formulas read (`R-23.4`, `R-23.6`). */
export interface GearLevelled extends GearRoll {
  readonly upgradeLevel: number;
  /** `R-23.35` — awakening stars; absent means ★0. Each raises the level cap. */
  readonly awakening?: number;
  /** `R-23.26` — a broken item gives no stat lines until it is repaired. */
  readonly broken?: boolean;
  /** `R-23.40` — a weapon's socketed glyphs, in socket order; absent means none. */
  readonly glyphs?: readonly GlyphRoll[];
}

/** `R-23.43` — a weapon base's signature trait id (`SIGNATURE_TRAITS`). */
export type SignatureTraitId = "gale_volley" | "ember_bloom" | "rooted_guard" | "daybreak_cleave";

/** `R-23.40`, `R-23.43` — a glyph's main trait: a `GLYPH_TRAITS` key or a signature trait. */
export type GlyphTraitId = BuildStatKey | SignatureTraitId;

/** `R-23.43` — one weapon base's signature trait: the two stats its budget points go to. */
export interface SignatureTraitDef {
  readonly id: SignatureTraitId;
  readonly baseId: string;
  readonly displayName: string;
  readonly nameZhHant: string;
  readonly stats: readonly [BuildStatKey, BuildStatKey];
}

/** `R-23.40` — one glyph as the stat formula reads it: a main trait at a level, and a sub-trait. */
export interface GlyphRoll {
  /** A `GLYPH_TRAITS` key, or a signature trait (`R-23.43`) that counts only on its own base. */
  readonly trait: GlyphTraitId;
  /** `1..GLYPH_LEVEL_MAX`. */
  readonly level: number;
  readonly sub: BuildStatKey;
}

export interface MaterialDef {
  readonly id: MaterialId;
  readonly displayName: string;
  readonly nameZhHant: string;
}
