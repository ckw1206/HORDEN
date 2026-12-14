/**
 * `ui/root/kit/gear-text` — the words every screen uses for gear rarities, the two materials
 * and gold (`20-equipment.md` §2: Common 普通, Rare 稀有, Epic 史詩, Ultimate 至臻; 金幣, 燼晶碎片,
 * 以太核心), the two seals (R-23.37: 守衛印, 墨鐵印) and ink (R-23.41: 卷宗, Folios). One catalog, so the Armory, the HUD toast and the results Loot panel cannot name
 * the same thing two ways. The zh-Hant-TW strings are drafts awaiting the owner's ratification.
 */

import { defineCatalog, formatNumber, resolveStrings, type Locale, type Strings } from "./i18n";

export const GEAR_TEXT_CATALOG = defineCatalog(
  {
    gold: "Gold",
    emberShards: "Ember Shards",
    aetherCores: "Aether Cores",
    mendingSigils: "Mending Sigils",
    wardenSeals: "Warden Seals",
    hardenedSeals: "Hardened Seals",
    ink: "Folios",
    lodestone: "Lodestone",
    rarity_common: "Common",
    rarity_rare: "Rare",
    rarity_epic: "Epic",
    rarity_ultimate: "Ultimate",
  },
  {
    gold: "金幣",
    emberShards: "燼晶碎片",
    aetherCores: "以太核心",
    mendingSigils: "修復符",
    wardenSeals: "守衛印",
    hardenedSeals: "墨鐵印",
    ink: "卷宗",
    lodestone: "磁石",
    rarity_common: "普通",
    rarity_rare: "稀有",
    rarity_epic: "史詩",
    rarity_ultimate: "至臻",
  },
);

export type GearTextStrings = Strings<keyof (typeof GEAR_TEXT_CATALOG)["en-US"]>;

/** The gear words in `locale`. */
export function gearStrings(locale: Locale): GearTextStrings {
  return resolveStrings(GEAR_TEXT_CATALOG, locale);
}

/** Materials and gold, the units of every gear cost and refund. */
export interface GearAmounts {
  readonly ember_shard: number;
  readonly aether_core: number;
  readonly gold: number;
}

/** Each unit above zero as "3 Ember Shards, 20 Gold"; "—" when every unit is zero. */
export function gearAmountsText(amounts: GearAmounts, locale: Locale): string {
  const g = gearStrings(locale);
  const parts: string[] = [];
  if (amounts.ember_shard > 0) {
    parts.push(`${formatNumber(amounts.ember_shard, locale)} ${g.emberShards}`);
  }
  if (amounts.aether_core > 0) {
    parts.push(`${formatNumber(amounts.aether_core, locale)} ${g.aetherCores}`);
  }
  if (amounts.gold > 0) parts.push(`${formatNumber(amounts.gold, locale)} ${g.gold}`);
  return parts.length === 0 ? "—" : parts.join(", ");
}

/** The rarity as a word: colour never carries it alone (`08` §12). */
export function gearRarityWord(
  rarity: "common" | "rare" | "epic" | "ultimate",
  locale: Locale,
): string {
  return gearStrings(locale)[`rarity_${rarity}`];
}
