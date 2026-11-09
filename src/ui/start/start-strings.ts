/**
 * `ui/start/start-strings` — the copy of `Start` and `Boot` (`08` §2.4, §2.5.1, §2.5.5), as
 * keyed catalogs per locale (UI v2 F9). The two account labels are the exact strings of
 * `08` §2.4; the helper lines are C1 and C2 of `08` §2.5.5. None says progress is saved by
 * default. The zh-Hant-TW strings are drafts awaiting the owner's ratification; until then
 * the English strings are the ratified copy.
 */

import { defineCatalog, resolveStrings, type Locale, type Strings } from "../root/kit";

export const START_CATALOG = defineCatalog(
  {
    title: "HORDEN",
    window: "Begin",
    play: "Play",
    later: "Later",
    version: "Content version",
    signIn: "Sign in — not in this phase",
    createAccount: "Create account — not in this phase",
    /** C2, the short variant, under the wordmark. */
    tagline: "No account needed — runs are kept only if you keep them. Rank is always kept.",
    /** C1, the helper text, under Play. */
    helper:
      'No account needed — a run is kept only if you choose "Keep progress?" at its end; your character\'s rank is always kept on this device',
  },
  {
    title: "HORDEN",
    window: "開始",
    play: "開始遊戲",
    later: "稍後",
    version: "內容版本",
    signIn: "登入 — 本階段尚未開放",
    createAccount: "建立帳號 — 本階段尚未開放",
    tagline: "無需帳號 — 只有你選擇保留，冒險紀錄才會保留。等級一律保留。",
    helper:
      "無需帳號 — 只有在冒險結束時選擇「保留進度？」，該次冒險才會保留；你的角色等級一律保留在這台裝置上",
  },
);

export const BOOT_CATALOG = defineCatalog(
  {
    loading: "Loading content…",
    failedHeading: "The game could not start",
    failedDetail: "The content did not load.",
    retry: "Retry",
    back: "Back",
  },
  {
    loading: "正在載入內容…",
    failedHeading: "遊戲無法啟動",
    failedDetail: "內容未能載入。",
    retry: "重試",
    back: "返回",
  },
);

export type StartStrings = Strings<keyof (typeof START_CATALOG)["en-US"]>;
export type BootStrings = Strings<keyof (typeof BOOT_CATALOG)["en-US"]>;

/** The Start copy in `locale`; a missing key falls back to English. */
export function startStrings(locale: Locale): StartStrings {
  return resolveStrings(START_CATALOG, locale);
}

/** The Boot copy in `locale`; a missing key falls back to English. */
export function bootStrings(locale: Locale): BootStrings {
  return resolveStrings(BOOT_CATALOG, locale);
}

/** The English copy, the ratified strings. */
export const START_STRINGS = START_CATALOG["en-US"];
export const BOOT_STRINGS = BOOT_CATALOG["en-US"];
