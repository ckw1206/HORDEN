/**
 * `content/gear/stats` — pure formulas over gear records: the item budget and stat lines
 * (`R-23.4`), the upgrade, reroll and salvage costs (`R-23.6`, `R-23.7`, `R-23.20`) and the
 * registry lookups. No clock, no randomness, no state.
 */

import type { GearSlot, UpgradeStatKey } from "@/content/keys";
import {
  BP_WEIGHT,
  GEAR_AFFIX_COUNT,
  GEAR_IMPLICIT_SHARE,
  GEAR_RARITY_BP,
  GEAR_RARITY_COST_MULT,
  GEAR_SLOT_MULT,
  GEAR_UPGRADE_BP_PCT,
  GEAR_AWAKEN_CAPS,
  GEAR_AWAKEN_COST,
  GEAR_AWAKEN_MAX,
  GEAR_AWAKEN_SEALS,
  GEAR_UPGRADE_ODDS,
  GLYPH_BP_PER_LEVEL,
  GLYPH_SUB_BP,
  GLYPH_TRAIT_CAP_BP,
  GEAR_UPGRADE_RISK_FROM,
  GEAR_UPGRADE_RISK_MULT,
  GOLD_REROLL_BASE,
  GOLD_REROLL_DOUBLINGS_MAX,
  GOLD_UPGRADE_BASE,
  UPGRADE_CORE_FROM_LEVEL,
  UPGRADE_SHARD_BASE,
  UPGRADE_SHARD_STEP,
} from "./constants";
import { AFFIXES, IMPLICIT_OVERRIDES, IMPLICIT_STAT } from "./affixes";
import { BASE_ITEMS } from "./bases";
import { GLYPH_TRAITS, isGlyphTrait, signatureTraitById } from "./glyphs";
import type {
  AffixDef,
  BaseItemDef,
  BuildEntry,
  BuildStatKey,
  GearLevelled,
  GearRoll,
  GearStat,
  GlyphRoll,
} from "./types";

/** The base item for `id`, or `undefined`. */
export function baseItemById(id: string): BaseItemDef | undefined {
  for (const base of BASE_ITEMS) if (base.id === id) return base;
  return undefined;
}

/** The affix for `id`, or `undefined`. */
export function affixById(id: string): AffixDef | undefined {
  for (const affix of AFFIXES) if (affix.id === id) return affix;
  return undefined;
}

/** `20` §3 — the implicit stat of `base`: its override, else its slot's. */
export function implicitOf(base: BaseItemDef): GearStat {
  for (const o of IMPLICIT_OVERRIDES) if (o.baseId === base.id) return o.implicit;
  return IMPLICIT_STAT[base.slot];
}

/** `R-22.5`/`R-22.8` — the entry mode of each stat key: chance and flat-unit keys add flat. */
export function entryModeOf(stat: BuildStatKey): "flat" | "pct" {
  switch (stat) {
    case "maxHealthFlat":
    case "healthRegenPerSecond":
    case "critChance":
    case "critMultiplier":
    case "damageReduction":
    case "evadeChance":
      return "flat";
    default:
      return "pct";
  }
}

/** `R-22.8` — a chance key (clamped to `[0, PERMANENT_BUILD_CHANCE_MAX]`). */
export function isChanceStat(stat: UpgradeStatKey): boolean {
  return stat === "critChance" || stat === "evadeChance";
}

/**
 * `R-23.4`, `R-23.24` — the budget multiplier at `level`: `1 + GEAR_UPGRADE_BP_PCT × level` up to
 * `GEAR_UPGRADE_RISK_FROM`, then the risky levels' own multipliers.
 */
export function upgradeBudgetMult(level: number): number {
  if (level <= GEAR_UPGRADE_RISK_FROM) return 1 + GEAR_UPGRADE_BP_PCT * level;
  return GEAR_UPGRADE_RISK_MULT[level - GEAR_UPGRADE_RISK_FROM - 1] as number;
}

/** `R-23.4` — the item's budget in BP at its level. */
export function itemBudgetBp(
  slot: GearSlot,
  rarity: GearLevelled["rarity"],
  level: number,
): number {
  return GEAR_RARITY_BP[rarity] * GEAR_SLOT_MULT[slot] * upgradeBudgetMult(level);
}

/**
 * `R-23.24` — the percent outcome weights of the attempt from `level`, or `null` when the attempt
 * always succeeds (below `GEAR_UPGRADE_RISK_FROM`) or when no attempt is possible (past the last
 * odds row, at the maximum level).
 */
export function upgradeOdds(
  level: number,
): readonly [success: number, fail: number, reset: number, brk: number] | null {
  if (level < GEAR_UPGRADE_RISK_FROM) return null;
  return GEAR_UPGRADE_ODDS[level - GEAR_UPGRADE_RISK_FROM] ?? null;
}

/**
 * `R-23.4` — an item's stat lines: the implicit, then each affix in stored order, then on a weapon
 * its socketed glyphs' lines (`R-23.40`; the save holds the socket count). Returns `[]` for an item whose base is unknown, and for a broken item (`R-23.26`). Allocates;
 * camp and run-start only.
 */
export function itemStatEntries(item: GearLevelled): BuildEntry[] {
  if (item.broken === true) return [];
  const base = baseItemById(item.baseId);
  if (base === undefined) return [];
  const budget = itemBudgetBp(base.slot, item.rarity, item.upgradeLevel);
  const implicitBp = GEAR_IMPLICIT_SHARE * budget;
  const implicit = implicitOf(base);
  const out: BuildEntry[] = [
    {
      stat: implicit.stat,
      mode: entryModeOf(implicit.stat),
      value: implicitBp * BP_WEIGHT[implicit.stat],
    },
  ];
  const affixBp =
    item.affixes.length === 0 ? 0 : (budget - implicitBp) / GEAR_AFFIX_COUNT[item.rarity];
  for (const roll of item.affixes) {
    const affix = affixById(roll.affixId);
    if (affix === undefined) continue;
    const entry: BuildEntry = {
      stat: affix.stat,
      mode: entryModeOf(affix.stat),
      value: affixBp * roll.q * BP_WEIGHT[affix.stat],
      ...(affix.element === undefined ? {} : { element: affix.element }),
    };
    out.push(entry);
  }
  if (base.slot === "weapon" && item.glyphs !== undefined && item.glyphs.length > 0) {
    out.push(...glyphStatEntries(item.glyphs, item.baseId));
  }
  return out;
}

/**
 * `R-23.40` — the stat lines of a weapon's socketed glyphs: each glyph's main trait gives
 * `GLYPH_BP_PER_LEVEL × level` BP and its sub-trait `GLYPH_SUB_BP`, summed per trait and held to
 * `GLYPH_TRAIT_CAP_BP`, one line per trait in `GLYPH_TRAITS` order. A signature trait (`R-23.43`)
 * gives its main budget points to each of its two stats, on weapon base `baseId` only. Unknown
 * traits give nothing.
 */
export function glyphStatEntries(glyphs: readonly GlyphRoll[], baseId: string): BuildEntry[] {
  const bp = new Map<BuildStatKey, number>();
  const add = (trait: string, points: number): void => {
    if (isGlyphTrait(trait)) bp.set(trait, (bp.get(trait) ?? 0) + points);
  };
  for (const glyph of glyphs) {
    const signature = signatureTraitById(glyph.trait);
    if (signature === undefined) add(glyph.trait, GLYPH_BP_PER_LEVEL * glyph.level);
    else if (signature.baseId === baseId) {
      for (const stat of signature.stats) add(stat, GLYPH_BP_PER_LEVEL * glyph.level);
    }
    add(glyph.sub, GLYPH_SUB_BP);
  }
  const out: BuildEntry[] = [];
  for (const trait of GLYPH_TRAITS) {
    const points = bp.get(trait);
    if (points === undefined) continue;
    out.push({
      stat: trait,
      mode: entryModeOf(trait),
      value: Math.min(points, GLYPH_TRAIT_CAP_BP) * BP_WEIGHT[trait],
    });
  }
  return out;
}

/** `R-23.6` — the cost of raising an item from `level` to `level + 1`. */
export interface UpgradeCost {
  readonly ember_shard: number;
  readonly aether_core: number;
  readonly gold: number;
}

/** `R-23.35` — the level cap of an item at `awakening` stars (clamped to `0..GEAR_AWAKEN_MAX`). */
export function levelCapOf(awakening = 0): number {
  return GEAR_AWAKEN_CAPS[Math.min(Math.max(awakening, 0), GEAR_AWAKEN_MAX)] as number;
}

/** `R-23.35` — the level a reset returns an item to: the cap of its previous awakening, 0 at ★0. */
export function resetFloorOf(awakening = 0): number {
  return awakening <= 0 ? 0 : levelCapOf(awakening - 1);
}

/**
 * `R-23.35` — the cost of awakening an item at ★`awakening` to the next star, or `null` past the
 * last star. Gold carries the rarity's cost multiplier.
 */
export function awakenCost(rarity: GearLevelled["rarity"], awakening: number): UpgradeCost | null {
  const row = awakening < 0 ? undefined : GEAR_AWAKEN_COST[awakening];
  if (row === undefined) return null;
  return {
    ember_shard: row.ember_shard,
    aether_core: row.aether_core,
    gold: row.gold * GEAR_RARITY_COST_MULT[rarity],
  };
}

/** `R-23.37` — the seals awakening from ★`awakening` costs, or `null` past the last awakening. */
export function awakenSealCost(
  awakening: number,
): { readonly warden: number; readonly hardened: number } | null {
  const row = awakening < 0 ? undefined : GEAR_AWAKEN_SEALS[awakening];
  return row === undefined ? null : { warden: row.warden, hardened: row.hardened };
}

/**
 * `R-23.6`, `R-23.35` — the cost of the step `level → level + 1`, or `null` at the item's level
 * cap (`levelCapOf(awakening)`).
 */
export function upgradeCost(
  rarity: GearLevelled["rarity"],
  level: number,
  awakening = 0,
): UpgradeCost | null {
  if (level >= levelCapOf(awakening)) return null;
  return {
    ember_shard: UPGRADE_SHARD_BASE + UPGRADE_SHARD_STEP * level,
    aether_core: Math.max(0, level - UPGRADE_CORE_FROM_LEVEL + 1),
    gold: (GOLD_UPGRADE_BASE * GEAR_RARITY_COST_MULT[rarity] * (level + 1) * (level + 2)) / 2,
  };
}

/** `R-23.20` — the gold price of an item's next reroll, given `n` rerolls already made. */
export function rerollGold(rarity: GearLevelled["rarity"], n: number): number {
  return (
    GOLD_REROLL_BASE * GEAR_RARITY_COST_MULT[rarity] * (1 << Math.min(n, GOLD_REROLL_DOUBLINGS_MAX))
  );
}

/** The affixes rollable on `slot`, in ascending id, excluding any stat in `excluded` (`R-23.5`). */
export function rollableAffixes(
  slot: GearSlot,
  excluded: readonly GearStatKey[],
  list: readonly AffixDef[] = AFFIXES,
): AffixDef[] {
  const out: AffixDef[] = [];
  for (const affix of list) {
    if (!affix.slots.includes(slot)) continue;
    if (excluded.some((e) => e.stat === affix.stat && e.element === affix.element)) continue;
    out.push(affix);
  }
  return out;
}

/** A stat identity for exclusion: the key plus its element (`R-23.20`). */
export interface GearStatKey {
  readonly stat: BuildStatKey;
  readonly element?: AffixDef["element"];
}

/** The slot's implicit stat as an exclusion key (`R-23.5`, `R-23.20`); a base override is not one. */
export function implicitKey(slot: GearSlot): GearStatKey {
  return IMPLICIT_STAT[slot];
}

export type { GearRoll };
