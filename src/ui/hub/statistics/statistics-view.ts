/**
 * `ui/hub/statistics/statistics-view` — the view-model of the `Statistics` screen (N6, `08`
 * §4.4). Pure: a formatting of the port's `StatisticsReadModel`, with no rule of its own. The
 * rows are exactly the nine `R-15.1` counters, in `08` §4.4's table order.
 */

import { CHARACTER_DEFS } from "@/content/creatures";
import type { StatisticsReadModel } from "@/core/contracts";
import { DEFAULT_LOCALE, formatNumber, type GlyphName, type Locale } from "../../root/kit";
import { statisticsStrings } from "./statistics-strings";

/** One row of the screen: a `08` §4.4 label and its formatted value. */
export interface StatisticsRowView {
  readonly key: keyof StatisticsReadModel;
  readonly label: string;
  readonly value: string;
  /** The interface glyph on the cell's 40px tile. */
  readonly glyph: GlyphName;
}

/** The nine `R-15.1` fields, in `08` §4.4's table order. */
const ROW_KEYS: readonly (keyof StatisticsReadModel)[] = [
  "totalRuns",
  "totalKills",
  "bossesDefeated",
  "stagesCompleted",
  "creaturesUnlocked",
  "totalPlaytimeS",
  "bestSurvivalTimeS",
  "bestRunScore",
  "totalEssenceEarned",
];

/** The glyph of each counter's tile. */
const GLYPH_OF: Readonly<Record<keyof StatisticsReadModel, GlyphName>> = {
  totalRuns: "play",
  totalKills: "skull",
  bossesDefeated: "trophy",
  stagesCompleted: "mapPin",
  creaturesUnlocked: "backpack",
  totalPlaytimeS: "clock",
  bestSurvivalTimeS: "clock",
  bestRunScore: "chart",
  totalEssenceEarned: "essence",
};

/** The two counters `08` §4.4 formats as `hh:mm:ss`. */
const TIME_KEYS: ReadonlySet<keyof StatisticsReadModel> = new Set<keyof StatisticsReadModel>([
  "totalPlaytimeS",
  "bestSurvivalTimeS",
]);

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

/**
 * Seconds as `hh:mm:ss`. Fractions are dropped; hours are not capped at 23, so a run of 25 h
 * reads `25:00:00`. Hours keep at least two digits.
 */
export function formatDurationHms(totalSeconds: number): string {
  const whole = Math.floor(totalSeconds);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const seconds = whole % 60;
  return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
}

/** What a value below zero renders as (UI v2 C12). */
export const NO_VALUE = "—";

/**
 * The nine rows, in `08` §4.4 order. Integer counters show as integers in the locale's
 * grouping; Creatures unlocked reads `n / N` (`08` §4.4); a value below zero renders as {@link NO_VALUE} (UI v2 C12).
 */
export function buildStatisticsRows(
  statistics: StatisticsReadModel,
  locale: Locale = DEFAULT_LOCALE,
  creatureTotal: number = CHARACTER_DEFS.length,
): readonly StatisticsRowView[] {
  const strings = statisticsStrings(locale);
  return ROW_KEYS.map((key) => {
    const raw = statistics[key];
    let value: string;
    if (raw < 0) value = NO_VALUE;
    else if (key === "creaturesUnlocked") {
      value = `${formatNumber(raw, locale)} / ${formatNumber(creatureTotal, locale)}`;
    } else value = TIME_KEYS.has(key) ? formatDurationHms(raw) : formatNumber(raw, locale);
    return { key, label: strings[key], value, glyph: GLYPH_OF[key] };
  });
}
