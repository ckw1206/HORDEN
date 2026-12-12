/**
 * `ui/overlays/pause/pause-strings` — the pause menu's copy as a keyed catalog per locale
 * (UI v2 F9). The confirm line is the exact string `08` §8.1 fixes; the tab and panel names
 * are UI v2 §5.6's. A `{name}` is a placeholder for `fill`. The zh-Hant-TW strings are drafts
 * awaiting the owner's ratification (`DECISIONS.md` D-442).
 */

import { defineCatalog, resolveStrings, type Locale, type Strings } from "../../root/kit";

export const PAUSE_CATALOG = defineCatalog(
  {
    heading: "Paused",
    resume: "Resume",
    settings: "Settings",
    exitRun: "Exit run",
    confirmTitle: "Exit run",
    confirm: "Abandon this run? Essence earned is kept.",
    confirmYes: "Abandon",
    confirmNo: "Keep playing",
    padLost:
      "Controller disconnected. Reconnect it and press {gamepad:pause}, or press {keyboard:pause#0} or {keyboard:pause#1}, to keep playing.",
    region: "Region",
    time: "Time",
    seed: "Seed",
    tabBuild: "Build",
    tabRunSoFar: "Run so far",
    activeCount: "Active · {used} / {max}",
    picksHeading: "Attributes & passives · in pick order",
    noPicks: "No attributes or passives yet",
    nextLevel: "Next Lv {level}",
    evolves: "Evolves →",
    max: "Max",
    level: "Lv {level}",
    statDamage: "Attack",
    statCooldown: "CD",
    statRange: "Range",
    statRadius: "Radius",
    statCount: "Shots",
    statPierce: "Pierce",
    statChain: "Chain",
    statSeconds: "{n} s",
    statMeters: "{n} m",
    kills: "Kills",
    dealt: "Dealt",
    taken: "Taken",
    wave: "Wave",
    essence: "Essence",
    gold: "Gold",
  },
  {
    heading: "暫停",
    resume: "繼續",
    settings: "設定",
    exitRun: "離開冒險",
    confirmTitle: "離開冒險",
    confirm: "放棄這次冒險？已獲得的精華會保留。",
    confirmYes: "放棄",
    confirmNo: "繼續遊玩",
    padLost:
      "控制器已中斷連線。請重新連接後按 {gamepad:pause}，或按 {keyboard:pause#0} 或 {keyboard:pause#1} 以繼續遊玩。",
    region: "區域",
    time: "時間",
    seed: "種子",
    tabBuild: "配置",
    tabRunSoFar: "本次戰況",
    activeCount: "主動 · {used} / {max}",
    picksHeading: "屬性與被動 · 依選取順序",
    noPicks: "尚無屬性或被動",
    nextLevel: "下一級 Lv {level}",
    evolves: "可進化 →",
    max: "已滿級",
    level: "Lv {level}",
    statDamage: "攻擊力",
    statCooldown: "冷卻",
    statRange: "射程",
    statRadius: "範圍",
    statCount: "發數",
    statPierce: "穿透",
    statChain: "連鎖",
    statSeconds: "{n} 秒",
    statMeters: "{n} 公尺",
    kills: "擊殺",
    dealt: "造成",
    taken: "承受",
    wave: "波次",
    essence: "精華",
    gold: "金幣",
  },
);

export type PauseStrings = Strings<keyof (typeof PAUSE_CATALOG)["en-US"]>;

/** The pause copy in `locale`; a missing key falls back to English. */
export function pauseStrings(locale: Locale): PauseStrings {
  return resolveStrings(PAUSE_CATALOG, locale);
}

/** The ratified English copy, for tests and callers with no locale. */
export const PAUSE_STRINGS: PauseStrings = pauseStrings("en-US");
