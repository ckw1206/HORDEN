/**
 * Overlay copy as a keyed catalog per locale (UI v2 F9). Affordance names and the rarity and
 * category vocabulary come from `08` §7.1–§7.4 (Reroll, Banish, Skip; Common/Rare/Epic/
 * Legendary; the five categories); the results headlines and mode names from `08` §8.3–§8.4.
 * A `{name}` in a string is a placeholder that {@link fill} replaces.
 *
 * The zh-Hant-TW strings are drafts awaiting the owner's ratification (`DECISIONS.md` D-442);
 * until then the English strings are the ratified copy.
 */

import type { Rarity, RunMode, UpgradeCategory } from "@/core/content-enums";
import type { RunSummaryOutcome } from "@/core/contracts";
import { defineCatalog, fill, resolveStrings, type Locale, type Strings } from "../root/kit";

export const OVERLAY_CATALOG = defineCatalog(
  {
    levelUpHeading: "Level up {level}",
    levelUpPrompt: "Choose an upgrade",
    /** Round-end choice header (`R-19.9`, `R-19.10`). */
    roundHeading: "Round {round} cleared — choose a reward",
    reroll: "Reroll ({count})",
    banish: "Banish focused card ({count})",
    /** `08` §7.3: the disabled label while the budget is 0. */
    noRerolls: "No rerolls",
    /** `08` §7.3: the disabled label while the budget is 0. */
    noBanishes: "No banishes",
    skip: "Skip · +◆ Essence",
    levelNew: "New",
    levelEvolve: "Evolve",
    /** `R-21.14`: an arrow attribute card's level line (attributes have no levels). */
    levelAttribute: "Arrow attribute",
    levels: "Lv {current} → {next}",
    levelOnly: "Lv {level}",
    /** An upgrade card's level line against the last level: "Lv 3 → 4 / 5". */
    levelsOfMax: "Lv {current} → {next} / {max}",
    /** The badge on a card whose pick reaches the last level. */
    maxBadge: "MAX",
    /** The compare row's note on such a card. */
    maxReached: "Reaches max level",
    /** `R-10.9`: an equipped skill's level against its track's last level in the replace step. */
    levelOfMax: "Lv {level} / {max}",
    freeSlots: "{free} of {max} slots free",
    replaces: "Replaces {names}",
    range: "Range {m} m",
    /** `R-10.9`: a new ability's compare row while every active slot is full. */
    replacesSkill: "Replaces a skill",
    replaceHeading: "Choose a skill to replace",
    replaceNote: "New skill starts at Lv 1",
    slotLost: "Lost if replaced",
    /** `R-5.1`: slot 0 holds the basic attack. */
    basicLocked: "Basic attack cannot be replaced",
    back: "Back",
    rarityCommon: "Common",
    rarityRare: "Rare",
    rarityEpic: "Epic",
    rarityLegendary: "Legendary",
    categoryNewAbility: "New ability",
    categoryAbilityUpgrade: "Ability upgrade",
    categoryAttribute: "Attribute",
    categoryPassive: "Passive",
    categorySpecial: "Special",
    outcomeVictory: "Region Cleared",
    outcomeFailure: "Defeated",
    outcomeAbandoned: "Run Abandoned",
    modeClassic: "Classic",
    modeSurvival: "Survival",
    modeDefense: "Vigil of Solenne",
  },
  {
    levelUpHeading: "升級 {level}",
    levelUpPrompt: "選擇一項強化",
    roundHeading: "第 {round} 回合完成 — 選擇一項獎勵",
    reroll: "重抽（{count}）",
    banish: "移除選中的卡（{count}）",
    noRerolls: "沒有重抽次數",
    noBanishes: "沒有移除次數",
    skip: "略過 · +◆ 精華",
    levelNew: "新",
    levelEvolve: "進化",
    levelAttribute: "箭矢屬性",
    levels: "Lv {current} → {next}",
    levelOnly: "Lv {level}",
    levelsOfMax: "Lv {current} → {next} / {max}",
    maxBadge: "滿級",
    maxReached: "升至最高等級",

    levelOfMax: "Lv {level} / {max}",
    freeSlots: "{max} 格中空 {free} 格",
    replaces: "取代 {names}",
    range: "射程 {m} 公尺",
    replacesSkill: "取代一項技能",
    replaceHeading: "選擇要取代的技能",
    replaceNote: "新技能從 Lv 1 開始",
    slotLost: "取代後將失去",
    basicLocked: "普通攻擊無法取代",
    back: "返回",
    rarityCommon: "普通",
    rarityRare: "稀有",
    rarityEpic: "史詩",
    rarityLegendary: "傳說",
    categoryNewAbility: "新技能",
    categoryAbilityUpgrade: "技能強化",
    categoryAttribute: "屬性",
    categoryPassive: "被動",
    categorySpecial: "特殊",
    outcomeVictory: "區域淨空",
    outcomeFailure: "落敗",
    outcomeAbandoned: "放棄冒險",
    modeClassic: "經典",
    modeSurvival: "生存",
    modeDefense: "索蘭的守夜",
  },
);

export type OverlayStrings = Strings<keyof (typeof OVERLAY_CATALOG)["en-US"]>;

/** The overlay copy in `locale`; a missing key falls back to English. */
export function overlayStrings(locale: Locale): OverlayStrings {
  return resolveStrings(OVERLAY_CATALOG, locale);
}

/** Replace each `{name}` in `template` with `values[name]` (the kit's). */
export { fill };

/** `08` §7.2: a rarity is a label word plus a shape glyph, never colour alone (UI v2 C7). */
export const RARITY_GLYPHS: Readonly<Record<Rarity, string>> = {
  Common: "◇",
  Rare: "◆",
  Epic: "✦",
  Legendary: "★",
};

type Key = keyof OverlayStrings;

/** `08` §7.2: the rarity word's catalog key. */
export const RARITY_KEYS: Readonly<Record<Rarity, Key>> = {
  Common: "rarityCommon",
  Rare: "rarityRare",
  Epic: "rarityEpic",
  Legendary: "rarityLegendary",
};

/** `08` §7.1 "Category tag" (`R-10.1`): the catalog key per category. */
export const CATEGORY_KEYS: Readonly<Record<UpgradeCategory, Key>> = {
  NewAbility: "categoryNewAbility",
  AbilityUpgrade: "categoryAbilityUpgrade",
  Attribute: "categoryAttribute",
  Passive: "categoryPassive",
  Special: "categorySpecial",
};

/** `08` §8.4 step 1: the headline's catalog key per outcome. */
export const OUTCOME_KEYS: Readonly<Record<RunSummaryOutcome, Key>> = {
  victory: "outcomeVictory",
  failure: "outcomeFailure",
  abandoned: "outcomeAbandoned",
};

export const MODE_KEYS: Readonly<Record<RunMode, Key>> = {
  classic: "modeClassic",
  survival: "modeSurvival",
  defense: "modeDefense",
};
