/**
 * `ui/hub/hub-strings` — the copy of the hub top bar, Camp and Collection (`08` §2.4, §4.1,
 * §4.2, §5; UI v2 §5.2, §5.3), as a keyed catalog per locale (UI v2 F9). The passive label is the exact string of `08` §2.4 until D-668.
 * The zh-Hant-TW strings are drafts awaiting
 * the owner's review; until then the English strings are the ratified copy.
 */

import type { RunMode } from "@/core/content-enums";
import type { RunDifficulty } from "@/core/contracts";
import { defineCatalog, resolveStrings, type Locale, type Strings } from "../root/kit";
import type { HubTab } from "../store";

export const HUB_CATALOG = defineCatalog(
  {
    title: "HORDEN",
    essence: "Essence",
    gold: "Gold",
    essenceHint: "Essence: earned in runs from monsters and bosses, spent on the skill tree.",
    goldHint:
      "Gold: picked up in runs or got by salvaging gear, spent on gear upgrades and affix rerolls.",
    tabs: "Hub",
    back: "Back",
    tab_camp: "Camp",
    tab_collection: "Characters",
    tab_armory: "Armory",
    newItems: "New items",
    tab_tree: "Skill Tree",
    tab_statistics: "Statistics",
    tab_history: "History",
    tab_settings: "Settings",

    roster: "Creatures",
    rosterHint: "{key:rosterPrev}{key:rosterNext} to switch",
    portrait: "Creature portrait",
    prevCreature: "Previous creature",
    nextCreature: "Next creature",
    unlocked: "Unlocked",
    locked: "Locked",
    startingAbility: "Starting ability",
    passive: "Passive",
    ultimate: "Ultimate",
    maxHealth: "Max health",
    moveSpeed: "Move speed",
    attackRange: "Attack range {m} m",
    cooldown: "Cooldown",
    basicAttack: "Basic attack",
    movement: "Movement",
    weapon: "Weapon",
    dash_dash: "Dash",
    dash_blink: "Blink",
    dash_leap: "Leap",
    weapon_bow: "Bow",
    weapon_staff: "Staff",
    weapon_sword_shield: "Sword & shield",
    weapon_greatsword: "Greatsword",

    map: "Map",
    mode: "Mode",
    mode_classic: "Classic",
    mode_survival: "Survival",
    mode_defense: "Vigil of Solenne",
    challenge: "Challenge",
    challenge_none: "None",
    challengeHint: "Optional, laid over either mode",
    difficulty: "Difficulty",
    difficulty_Easy: "Easy",
    difficulty_Normal: "Normal",
    difficulty_Hard: "Hard",
    route: "Route · a Classic run visits these in order",
    beginRun: "Begin run",
    runSetup: "Run setup",
    summary: "This run:",

    collectionHeading: "Characters",
    readOnlyCaption: "Read-only",
    /** The progress line over the grid (`08` §4.2); `{owned}` and `{total}` are filled in. */
    collectionProgress: "{owned} / {total} characters",
    selectedTag: "Selected",
    traits: "Class traits",
    stat_areaDamagePct: "Area damage",
    stat_skillCooldownPct: "Skill cooldown",
    stat_basicAttackSpeedPct: "Basic attack speed",
    stat_basicAttackDamagePct: "Basic attack damage",
    stat_damageReduction: "Damage reduction",
    stat_dashRechargePct: "Dash recharge",
    stat_evadeChance: "Evade chance",
    heroes: "Heroes",
  },
  {
    title: "HORDEN",
    essence: "精華",
    gold: "金幣",
    essenceHint: "精華：冒險中擊敗怪物與頭目獲得，用於技能樹。",
    goldHint: "金幣：冒險中拾取或分解裝備獲得，用於升級裝備與重鑄詞綴。",
    tabs: "營地分頁",
    back: "返回",
    tab_camp: "營地",
    tab_collection: "角色",
    tab_armory: "軍械庫",
    newItems: "有新物品",
    tab_tree: "技能樹",
    tab_statistics: "統計",
    tab_history: "戰績",
    tab_settings: "設定",

    roster: "生物",
    rosterHint: "{key:rosterPrev}{key:rosterNext} 切換",
    portrait: "生物肖像",
    prevCreature: "上一個生物",
    nextCreature: "下一個生物",
    unlocked: "已解鎖",
    locked: "未解鎖",
    startingAbility: "初始技能",
    passive: "被動",
    ultimate: "終極技",
    maxHealth: "生命值上限",
    moveSpeed: "移動速度",
    attackRange: "射程 {m} 公尺",
    cooldown: "冷卻",
    basicAttack: "普通攻擊",
    movement: "位移",
    weapon: "武器",
    dash_dash: "衝刺",
    dash_blink: "閃現",
    dash_leap: "躍擊",
    weapon_bow: "弓",
    weapon_staff: "法杖",
    weapon_sword_shield: "刃盾",
    weapon_greatsword: "巨劍",

    map: "地圖",
    mode: "模式",
    mode_classic: "經典",
    mode_survival: "生存",
    mode_defense: "索蘭的守夜",
    challenge: "挑戰",
    challenge_none: "無",
    challengeHint: "選用，可疊加於任一模式",
    difficulty: "難度",
    difficulty_Easy: "簡單",
    difficulty_Normal: "普通",
    difficulty_Hard: "困難",
    route: "路線 · 經典模式依序經過",
    beginRun: "開始冒險",
    runSetup: "冒險設定",
    summary: "本次挑戰：",

    collectionHeading: "角色",
    readOnlyCaption: "唯讀",
    collectionProgress: "{owned} / {total} 個角色",
    selectedTag: "選擇中",
    traits: "職業特性",
    stat_areaDamagePct: "範圍傷害",
    stat_skillCooldownPct: "技能冷卻",
    stat_basicAttackSpeedPct: "普攻速度",
    stat_basicAttackDamagePct: "普攻傷害",
    stat_damageReduction: "傷害減免",
    stat_dashRechargePct: "閃現回充",
    stat_evadeChance: "閃避率",
    heroes: "角色",
  },
);

export type HubStrings = Strings<keyof (typeof HUB_CATALOG)["en-US"]>;

/** The hub copy in `locale`; a missing key falls back to English. */
export function hubStrings(locale: Locale): HubStrings {
  return resolveStrings(HUB_CATALOG, locale);
}

/** The English copy, the ratified strings. */
export const HUB_STRINGS = HUB_CATALOG["en-US"];

/** The top-bar label of a tab (`08` §4.1). */
export function tabLabel(strings: HubStrings, tab: HubTab): string {
  return strings[`tab_${tab}`];
}

/** The Collection's progress line, "owned / total" (`08` §4.2). */
export function collectionProgress(strings: HubStrings, owned: number, total: number): string {
  return strings.collectionProgress
    .replace("{owned}", String(owned))
    .replace("{total}", String(total));
}

/** `R-1.3` — the two modes, in display order. */
export const MODE_CHOICES: readonly RunMode[] = ["classic", "survival", "defense"];

/** `R-11.5` — the difficulties, in display order. */
export const DIFFICULTY_CHOICES: readonly RunDifficulty[] = ["Easy", "Normal", "Hard"];
