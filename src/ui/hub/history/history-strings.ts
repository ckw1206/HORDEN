/**
 * `ui/hub/history/history-strings` — the copy of the History tab (`08` §4.4a), as a keyed
 * catalog per locale (UI v2 F9). The outcome words are the results screen's own
 * (`overlayStrings`), so a run reads the same in both places. The zh-Hant-TW strings are drafts
 * awaiting the owner's ratification.
 */

import { defineCatalog, resolveStrings, type Locale, type Strings } from "../../root/kit";

export const HISTORY_CATALOG = defineCatalog(
  {
    heading: "History",
    caption: "Newest first",
    empty: "No runs yet. Every run you finish shows up here.",
    time: "Time",
    kills: "Kills",
    level: "Level",
    listLabel: "Past runs",
  },
  {
    heading: "戰績",
    caption: "最新在前",
    empty: "還沒有冒險紀錄。每場完成的冒險都會列在這裡。",
    time: "時間",
    kills: "擊倒",
    level: "等級",
    listLabel: "冒險紀錄",
  },
);

export type HistoryStrings = Strings<keyof (typeof HISTORY_CATALOG)["en-US"]>;

/** The History copy in `locale`; a missing key falls back to English. */
export function historyStrings(locale: Locale): HistoryStrings {
  return resolveStrings(HISTORY_CATALOG, locale);
}
