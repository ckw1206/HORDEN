/**
 * `ui/overlays/results/results-strings` — the results screen's copy as a keyed catalog per
 * locale (UI v2 F9). The guest-path string `rankKept` (C3) is the
 * owner-ratified English of `08` §2.5.5. A `{name}` is a placeholder for `fill`. The zh-Hant-TW strings, C3–C5 included, are drafts
 * awaiting the owner's ratification (`DECISIONS.md` D-442).
 */

import type { EnemyTier } from "@/core/content-enums";
import type { EssenceBySourceSummary } from "@/core/contracts";
import { defineCatalog, resolveStrings, type Locale, type Strings } from "../../root/kit";

export const RESULTS_CATALOG = defineCatalog(
  {
    /** Shown when the run has ended but no summary has been handed over. */
    fallbackHeadline: "Run ended",
    sublineVictory: "The final region is clear.",
    sublineFailure: "Your creature was defeated.",
    sublineAbandoned: "You left this run early.",
    mode: "Mode",
    runTime: "Run time",
    playerLevel: "Level",
    kills: "Kills",
    survivalTime: "Survival time",
    regionsCleared: "Regions",
    bossesDefeated: "Bosses",
    damageDealt: "Damage dealt",
    damageTaken: "Damage taken",
    score: "Score",
    killsHeading: "Kills by type",
    essenceHeading: "Essence",
    essenceNone: "No Essence earned",
    essenceTotal: "Total",
    seed: "Seed",
    contentVersion: "Content version",
    /** `08` §8.4 step 5 names the action "Retry"; it calls `restartRun` (`08` §8.5). */
    restart: "Retry",
    /** `08` §4.1, §8.4 step 5: the action formerly labelled "Main Menu". */
    camp: "Camp",
    thisRunHeading: "This run",
    recapHeading: "Unlocked · Recap",
    recapOnlyHeading: "Recap",
    picksHeading: "Picks in order",
    /** The picks grouped by upgrade, over the folded full order. */
    buildHeading: "Picks",
    pickTimes: "×{count}",
    pickLevel: "Lv {level}",
    picksCount: "{count} picks",
    noPicks: "No picks this run",
    details: "Kills by type, damage, seed · details",
    zeroSourceOne: "1 source at zero",
    zeroSourcesMany: "{count} sources at zero",
    balanceKept: "Progress kept · balance ◆ {balance}",
    /** C5, `08` §8.4 step 5. */
    saving: "Saving…",
    kept: "Progress kept",
    unlockEarned: "Earned this run",
    unlockNotKept: "Earned, not kept yet",
    unlockKept: "Kept ✓",
    /** C3, `08` §2.5.5. */
    rankKept: "Your character's rank was kept on this device.",
    /** C4, `08` §2.5.5. */
    /** The `13` §10 stress scene saves nothing (D-557). */
    stressSceneNotice: "Stress scene: no progress from this run was saved.",
    railOutcome: "Outcome",
    railStats: "Stats",
    railEssence: "Essence",
    railUnlocks: "Unlocks",
    railActions: "Actions",
    tierBasic: "Basic",
    tierFast: "Fast",
    tierTank: "Tank",
    tierRanged: "Ranged",
    tierExplosive: "Explosive",
    tierElite: "Elite",
    tierMiniboss: "Mini-boss",
    tierGuardian: "Guardian",
    tierFinalboss: "Final boss",
    essenceKill: "Kills",
    essenceElite: "Elites",
    essenceBoss: "Bosses",
    essenceRegionClear: "Regions cleared",
    essenceSkip: "Level-up skips",
    essenceXpCap: "Extra XP",
    essenceRunComplete: "Run completion",
    essenceSurvivalScore: "Survival score",
    essenceRoundEvent: "Round events",
    /** The Loot panel (`08` §16.4). */
    lootHeading: "Loot",
    lootGold: "Gold collected",
    lootItems: "Gear collected",
    lootNoItems: "No gear collected",
    lootMaterials: "Materials",
    lootSeals: "Seals earned: {seals}",
    lootGlyphs: "Glyphs found: {count}",
    lootGlyphInk: "Loose glyphs full: dissolved into {ink}",
    lootMastery: "{weapon} mastery: {victories} victories",
    lootMasteryRank: "{weapon} mastery rank {rank}: a Lv {rank} {trait} glyph",
    lootDiscardedGold: "Gold discarded at the cap: {amount}",
    lootDiscardedMaterial: "{amount} {name} discarded at the cap",
    lootSalvaged: "Inventory full — salvaged {name} into {refund}",
  },
  {
    fallbackHeadline: "冒險結束",
    sublineVictory: "最後的區域已經淨空。",
    sublineFailure: "你的生物被擊倒了。",
    sublineAbandoned: "你提前離開了這次冒險。",
    mode: "模式",
    runTime: "冒險時間",
    playerLevel: "等級",
    kills: "擊殺",
    survivalTime: "存活時間",
    regionsCleared: "區域",
    bossesDefeated: "頭目",
    damageDealt: "造成傷害",
    damageTaken: "承受傷害",
    score: "分數",
    killsHeading: "依類型擊殺數",
    essenceHeading: "精華",
    essenceNone: "沒有獲得精華",
    essenceTotal: "合計",
    seed: "種子",
    contentVersion: "內容版本",
    restart: "重試",
    camp: "營地",
    thisRunHeading: "本次冒險",
    recapHeading: "解鎖 · 回顧",
    recapOnlyHeading: "回顧",
    picksHeading: "選取順序",
    buildHeading: "選取",
    pickTimes: "×{count}",
    pickLevel: "等級 {level}",
    picksCount: "共 {count} 項",
    noPicks: "本次冒險沒有選取",
    details: "依類型擊殺、傷害、種子 · 詳細",
    zeroSourceOne: "1 個來源為零",
    zeroSourcesMany: "{count} 個來源為零",
    balanceKept: "進度已保留 · 餘額 ◆ {balance}",
    saving: "儲存中…",
    kept: "進度已保留",
    unlockEarned: "本次獲得",
    unlockNotKept: "已獲得，尚未保留",
    unlockKept: "已保留 ✓",
    rankKept: "你的角色等級已保留在這台裝置上。",
    stressSceneNotice: "壓力測試場景：這次冒險的進度沒有儲存。",
    railOutcome: "結果",
    railStats: "數據",
    railEssence: "精華",
    railUnlocks: "解鎖",
    railActions: "行動",
    tierBasic: "基本",
    tierFast: "迅捷",
    tierTank: "重裝",
    tierRanged: "遠程",
    tierExplosive: "爆裂",
    tierElite: "精英",
    tierMiniboss: "小頭目",
    tierGuardian: "守護者",
    tierFinalboss: "最終頭目",
    essenceKill: "擊殺",
    essenceElite: "精英",
    essenceBoss: "頭目",
    essenceRegionClear: "區域淨空",
    essenceSkip: "略過升級",
    essenceXpCap: "額外經驗",
    essenceRunComplete: "完成冒險",
    essenceSurvivalScore: "生存分數",
    essenceRoundEvent: "回合事件",
    lootHeading: "戰利品",
    lootGold: "獲得金幣",
    lootItems: "獲得裝備",
    lootNoItems: "沒有獲得裝備",
    lootMaterials: "材料",
    lootSeals: "獲得印記：{seals}",
    lootGlyphs: "獲得印文：{count}",
    lootGlyphInk: "未裝入的印文已滿：分解得到 {ink}",
    lootMastery: "{weapon}精通：{victories} 場勝利",
    lootMasteryRank: "{weapon}精通第 {rank} 階：獲得等級 {rank} 的{trait}印文",
    lootDiscardedGold: "超出上限而捨棄的金幣：{amount}",
    lootDiscardedMaterial: "超出上限而捨棄 {amount} {name}",
    lootSalvaged: "背包已滿 — 已將{name}分解為 {refund}",
  },
);

export type ResultsStrings = Strings<keyof (typeof RESULTS_CATALOG)["en-US"]>;
type Key = keyof ResultsStrings;

/** The results copy in `locale`; a missing key falls back to English. */
export function resultsStrings(locale: Locale): ResultsStrings {
  return resolveStrings(RESULTS_CATALOG, locale);
}

/** The ratified English copy, for tests and callers with no locale. */
export const RESULTS_EXTRA_STRINGS: ResultsStrings = resultsStrings("en-US");

/** The reveal's five steps, `08` §8.4, as the step rail names them (UI v2 §5.7). */
export const STEP_RAIL: readonly Key[] = [
  "railOutcome",
  "railStats",
  "railEssence",
  "railUnlocks",
  "railActions",
];

/** One line under the headline; the abandoned line differs from the dead one. */
export const OUTCOME_SUBLINE_KEYS = {
  victory: "sublineVictory",
  failure: "sublineFailure",
  abandoned: "sublineAbandoned",
} as const satisfies Readonly<Record<string, Key>>;

export const TIER_KEYS: Readonly<Record<EnemyTier, Key>> = {
  basic: "tierBasic",
  fast: "tierFast",
  tank: "tierTank",
  ranged: "tierRanged",
  explosive: "tierExplosive",
  elite: "tierElite",
  miniboss: "tierMiniboss",
  guardian: "tierGuardian",
  finalboss: "tierFinalboss",
};

/** `R-15.4` ledger sources: their catalog keys. */
export const ESSENCE_SOURCE_KEYS: Readonly<Record<keyof EssenceBySourceSummary, Key>> = {
  kill: "essenceKill",
  elite: "essenceElite",
  boss: "essenceBoss",
  regionClear: "essenceRegionClear",
  skip: "essenceSkip",
  xpCap: "essenceXpCap",
  runComplete: "essenceRunComplete",
  survivalScore: "essenceSurvivalScore",
  roundEvent: "essenceRoundEvent",
};

/** Display order of `EnemyTier` (`R-9.1`). */
export const TIER_ORDER: readonly EnemyTier[] = [
  "basic",
  "fast",
  "tank",
  "ranged",
  "explosive",
  "elite",
  "miniboss",
  "guardian",
  "finalboss",
];

/** Display order of the ledger sources (`R-15.4`). */
export const ESSENCE_SOURCE_ORDER: readonly (keyof EssenceBySourceSummary)[] = [
  "kill",
  "elite",
  "boss",
  "regionClear",
  "skip",
  "xpCap",
  "runComplete",
  "survivalScore",
  "roundEvent",
];
