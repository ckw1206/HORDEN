/**
 * `ui/hub/statistics/statistics-view` — the view-model of the `Statistics` screen (N6, `08`
 * §4.4). Pure: a formatting of the port's `StatisticsReadModel`, with no rule of its own. The
 * rows are exactly the nine `R-15.1` counters, in `08` §4.4's table order.
 */

import type { StatisticsReadModel } from "@/core/contracts";

/** One row of the screen: a `08` §4.4 label and its formatted value. */
export interface StatisticsRowView {
  readonly key: keyof StatisticsReadModel;
  readonly label: string;
  readonly value: string;
}

/** The row labels of `08` §4.4, keyed by the `StatisticsReadModel` field each row shows. */
const ROW_LABELS: readonly { readonly key: keyof StatisticsReadModel; readonly label: string }[] = [
  { key: "totalRuns", label: "Total runs" },
  { key: "totalKills", label: "Total kills" },
  { key: "bossesDefeated", label: "Bosses defeated" },
  { key: "stagesCompleted", label: "Stages completed" },
  { key: "creaturesUnlocked", label: "Creatures unlocked" },
  { key: "totalPlaytimeS", label: "Total playtime" },
  { key: "bestSurvivalTimeS", label: "Best survival time" },
  { key: "bestRunScore", label: "Best run score" },
  { key: "totalEssenceEarned", label: "Total Essence earned" },
];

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

/** The nine rows, in `08` §4.4 order. Integer counters show as integers. */
export function buildStatisticsRows(statistics: StatisticsReadModel): readonly StatisticsRowView[] {
  return ROW_LABELS.map(({ key, label }) => {
    const raw = statistics[key];
    return {
      key,
      label,
      value: TIME_KEYS.has(key) ? formatDurationHms(raw) : String(raw),
    };
  });
}
