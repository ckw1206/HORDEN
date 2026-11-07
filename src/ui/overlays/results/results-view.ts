/**
 * `ui/overlays/results/results-view` — the results screen's rows (`08` §8.3). Shows the
 * `RunResultSummary` fields verbatim; the screen never computes a figure (`08` §8.4).
 */

import type { RunResultSummary } from "@/core/contracts";
import { formatRunTimer } from "../../hud";
import { MODE_LABELS, OUTCOME_HEADLINES, RESULTS_STRINGS } from "../overlay-strings";

/** One labelled figure. */
export interface ResultsRow {
  readonly id: string;
  readonly label: string;
  readonly value: string;
}

/** The whole screen. */
export interface ResultsView {
  readonly headline: string;
  readonly abandoned: boolean;
  readonly rows: readonly ResultsRow[];
}

/** Shown in place of a figure the run did not measure (a count below zero). */
const NOT_AVAILABLE = "—";

/** A non-negative count as text; anything below zero is "not measured", never printed as a count. */
function formatCount(value: number): string {
  return value >= 0 ? String(value) : NOT_AVAILABLE;
}

/**
 * Build the results view. With no summary the screen still opens, with a neutral headline
 * and no figures, so the player is never left without the restart action.
 */
export function buildResultsView(summary: RunResultSummary | null): ResultsView {
  if (summary === null) {
    return { headline: RESULTS_STRINGS.fallbackHeadline, abandoned: false, rows: [] };
  }
  return {
    headline: OUTCOME_HEADLINES[summary.outcome],
    abandoned: summary.outcome === "abandoned",
    rows: [
      { id: "mode", label: RESULTS_STRINGS.mode, value: MODE_LABELS[summary.mode] },
      { id: "run-time", label: RESULTS_STRINGS.runTime, value: formatRunTimer(summary.runTimeS) },
      { id: "level", label: RESULTS_STRINGS.playerLevel, value: String(summary.playerLevel) },
      { id: "kills", label: RESULTS_STRINGS.kills, value: formatCount(summary.totalKills) },
      { id: "essence", label: RESULTS_STRINGS.essence, value: String(summary.essenceEarned) },
    ],
  };
}
