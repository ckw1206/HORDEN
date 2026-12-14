/**
 * HUD copy (`08` §6.2 H1–H14, §12.1: every bar carries its numeric value as text), as a keyed
 * catalog per locale (UI v2 F9). The zh-Hant-TW strings are drafts awaiting the owner's
 * ratification; until then the English strings are the ratified copy.
 */

import { defineCatalog, resolveStrings, type Locale } from "../root/kit";

const EN = {
  health: "Health",
  shield: "Shield",
  level: "Level",
  /** H6 ability bar: the list's label, an empty socket's label and the slot's level prefix. */
  abilities: "Abilities",
  emptySlot: "Empty ability slot",
  /** `R-21.14`: the arrow attribute badge's accessible name prefix. */
  arrowAttribute: "Arrow attribute",
  levelShort: "Lv.",
  xp: "XP",
  /** H2: the EXP row's readout; `{pct}` is the share to the next level with one decimal. */
  expPct: "EXP {pct}%",
  /** H2 at the level cap: "full + MAX" (`08` §6.2). */
  xpMax: "MAX",
  time: "Time",
  /** The minimap's accessible name and its north mark (`R-28.16`). */
  minimap: "Minimap",
  north: "N",
  /** H5: the objective card's heading. */
  objective: "Objective",
  /** H4/H11: the wave panel's accessible name. */
  waveInfo: "Wave progress",
  /** H11 in Survival: the round, with no wave track (`R-1.12`). */
  survivalRound: "Survival · Round {n}",
  /** Loot toast words (`08` §9.3, §16.4). */
  lootGear: "{rarity} gear",
  lootMaterial: "+{amount} {name}",
  lootLabel: "Loot",
  /** The round indicator label; the index follows it (`R-19.1`). */
  round: "Round",
  /** H9/H10: the boss bar label and phase readout (`08` §6.6). */
  boss: "Boss",
  phase: "Phase",
  /** H11: the wave strip label and the tag on its last, elite segment (`R-1.7`). */
  wave: "Wave",
  elite: "Elite",
  /** H12: the portal prompt (`R-1.9`). */
  portalPrompt: "Walk into the portal",
  /** H14: the dash pips label, one per dash style (`R-21.2`); `dash` is also the fallback. */
  dash: "Dash",
  dash_blink: "Blink",
  dash_leap: "Leap",
  /** H14: the stun drain bar's label (`R-30.8`). */
  stunned: "Stunned",
  /** H10: the persistent enrage tag (`08` §6.6, `R-12.7`). */
  enraged: "Enraged",
  /** The persistent marker on the `13` §10 stress scene, which saves nothing (D-557). */
  stressSceneMarker: "Stress scene: not saved",
  /** The screen a run shows while its models load, before its first frame (D-704). */
  loadingModels: "Loading the world…",
  /** H7: the ultimate slot's label and its states (`R-5.15`). */
  ultimate: "Ultimate",
  ready: "Ready",
  cooldown: "Cooling down",
  /** H13: the chip list label. */
  statuses: "Status effects",
  /** H13 chip words, one per `StatusKind` (`03` §9). */
  statusBurn: "Burn",
  statusSlow: "Slow",
  statusShock: "Paralysis",
  statusPoison: "Poison",
  statusFreeze: "Freeze",
  statusVulnerability: "Vulnerable",
  /** H13: the Gilded Imp boon chips' list label (`R-19.14`). */
  boons: "Boons",
} as const;

export const HUD_CATALOG = defineCatalog(EN, {
  health: "生命",
  shield: "護盾",
  level: "等級",
  abilities: "技能",
  emptySlot: "空的技能欄",
  arrowAttribute: "箭矢屬性",
  levelShort: "Lv.",
  xp: "經驗",
  expPct: "EXP {pct}%",
  xpMax: "MAX",
  time: "時間",
  minimap: "小地圖",
  north: "N",
  objective: "目標",
  waveInfo: "波次資訊",
  survivalRound: "生存 · 第 {n} 波",
  lootGear: "{rarity}裝備",
  lootMaterial: "+{amount} {name}",
  lootLabel: "戰利品",
  round: "回合",
  boss: "頭目",
  phase: "階段",
  wave: "波次",
  elite: "精英",
  portalPrompt: "走進傳送門",
  dash: "衝刺",
  dash_blink: "閃現",
  dash_leap: "躍擊",
  stunned: "暈眩",
  enraged: "狂暴",
  stressSceneMarker: "壓力測試場景：不儲存",
  loadingModels: "正在載入場景…",
  ultimate: "終極技",
  ready: "就緒",
  cooldown: "冷卻中",
  statuses: "狀態效果",
  statusBurn: "點燃",
  statusSlow: "減速",
  statusShock: "麻痺",
  statusPoison: "中毒",
  statusFreeze: "冰凍",
  statusVulnerability: "易傷",
  boons: "加持",
});

/** The English strings, the fallback and the default. */
export const HUD_STRINGS = HUD_CATALOG["en-US"];

/** The HUD's resolved strings: one value per key. */
export type HudStrings = { readonly [K in keyof typeof EN]: string };

const resolved = new Map<Locale, HudStrings>();

/** The HUD strings of `locale`, resolved once per locale and reused. */
export function hudStrings(locale: Locale): HudStrings {
  let strings = resolved.get(locale);
  if (strings === undefined) {
    strings = resolveStrings(HUD_CATALOG, locale);
    resolved.set(locale, strings);
  }
  return strings;
}
