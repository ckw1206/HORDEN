/**
 * `ui/hub/statistics/statistics-strings` — the copy of `Statistics` (`08` §4.4), as a keyed
 * catalog per locale (UI v2 F9). The row labels are `08` §4.4's, keyed by the
 * `StatisticsReadModel` field each row shows. The zh-Hant-TW strings are drafts awaiting the
 * owner's ratification.
 */

import { defineCatalog, resolveStrings, type Locale, type Strings } from "../../root/kit";

export const STATISTICS_CATALOG = defineCatalog(
  {
    heading: "Statistics",
    caption: "Profile · This device",
    /** The caption while signed in: the profile syncs, so it is not this device's alone. */
    captionCloud: "Profile · Cloud save",
    back: "Back",
    totalRuns: "Total runs",
    totalKills: "Total kills",
    bossesDefeated: "Bosses defeated",
    stagesCompleted: "Stages completed",
    creaturesUnlocked: "Creatures unlocked",
    totalPlaytimeS: "Total playtime",
    bestSurvivalTimeS: "Best survival time",
    bestRunScore: "Best run score",
    totalEssenceEarned: "Total Essence earned",
  },
  {
    heading: "統計",
    caption: "個人檔案 · 本裝置",
    captionCloud: "個人檔案 · 雲端存檔",
    back: "返回",
    totalRuns: "冒險總次數",
    totalKills: "擊倒總數",
    bossesDefeated: "擊敗頭目",
    stagesCompleted: "完成關卡",
    creaturesUnlocked: "已解鎖生物",
    totalPlaytimeS: "總遊玩時間",
    bestSurvivalTimeS: "最佳存活時間",
    bestRunScore: "最佳冒險分數",
    totalEssenceEarned: "累計獲得精華",
  },
);

export type StatisticsStrings = Strings<keyof (typeof STATISTICS_CATALOG)["en-US"]>;

/** The Statistics copy in `locale`; a missing key falls back to English. */
export function statisticsStrings(locale: Locale): StatisticsStrings {
  return resolveStrings(STATISTICS_CATALOG, locale);
}
