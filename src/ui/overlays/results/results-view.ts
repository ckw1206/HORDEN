/**
 * `ui/overlays/results/results-view` — the results screen's content (`08` §8.3). It shows
 * the `RunResultSummary` fields as given; the screen computes no figure (`08` §8.4).
 */

import type { RunResultSummary, RunSummaryOutcome } from "@/core/contracts";
import { formatRunTimer } from "../../hud";
import { MODE_LABELS, OUTCOME_HEADLINES, RESULTS_STRINGS } from "../overlay-strings";
import {
  ESSENCE_SOURCE_LABELS,
  ESSENCE_SOURCE_ORDER,
  OUTCOME_SUBLINES,
  RESULTS_EXTRA_STRINGS,
  TIER_LABELS,
  TIER_ORDER,
} from "./results-strings";

/** One labelled figure. */
export interface ResultsRow {
  readonly id: string;
  readonly label: string;
  readonly value: string;
}

/** An unlocked creature card. */
export interface ResultsUnlock {
  readonly id: string;
  readonly name: string;
}

/** The whole screen. */
export interface ResultsView {
  readonly headline: string;
  readonly subline: string;
  readonly outcome: RunSummaryOutcome | null;
  readonly abandoned: boolean;
  /** The stat roll-up (`08` §8.4 step 2). */
  readonly rows: readonly ResultsRow[];
  /** Kills by tier, nine rows (`R-9.1`). */
  readonly kills: readonly ResultsRow[];
  /** The non-zero ledger sources, in ledger order (`R-15.4`). */
  readonly essenceRows: readonly ResultsRow[];
  /** `essenceEarned`, as the summary reports it. */
  readonly essenceTotal: string;
  readonly unlocks: readonly ResultsUnlock[];
  /** Seed, mode and content version, for reproducibility (`R-16.8`). */
  readonly identity: readonly ResultsRow[];
}

/** Shown in place of a figure the run did not measure (a count below zero). */
const NOT_AVAILABLE = "—";

/** A non-negative count as text; anything below zero is "not measured", never printed as a count. */
function formatCount(value: number): string {
  return value >= 0 ? String(Math.round(value)) : NOT_AVAILABLE;
}

function capitalise(id: string): string {
  return id.length === 0 ? id : `${id.charAt(0).toUpperCase()}${id.slice(1)}`;
}

/**
 * Build the results view. With no summary the screen still opens, with a neutral headline
 * and no figures, so the player is never left without the exit actions.
 */
export function buildResultsView(summary: RunResultSummary | null): ResultsView {
  if (summary === null) {
    return {
      headline: RESULTS_STRINGS.fallbackHeadline,
      subline: "",
      outcome: null,
      abandoned: false,
      rows: [],
      kills: [],
      essenceRows: [],
      essenceTotal: "0",
      unlocks: [],
      identity: [],
    };
  }
  const survival = summary.mode === "survival";
  const rows: ResultsRow[] = [
    { id: "mode", label: RESULTS_STRINGS.mode, value: MODE_LABELS[summary.mode] },
    { id: "run-time", label: RESULTS_STRINGS.runTime, value: formatRunTimer(summary.runTimeS) },
  ];
  if (survival) {
    rows.push({
      id: "survival-time",
      label: RESULTS_EXTRA_STRINGS.survivalTime,
      value: formatRunTimer(summary.survivalSeconds),
    });
  }
  rows.push(
    { id: "level", label: RESULTS_STRINGS.playerLevel, value: String(summary.playerLevel) },
    {
      id: "regions",
      label: RESULTS_EXTRA_STRINGS.regionsCleared,
      value: formatCount(summary.regionsCleared),
    },
    { id: "kills", label: RESULTS_STRINGS.kills, value: formatCount(summary.totalKills) },
    {
      id: "bosses",
      label: RESULTS_EXTRA_STRINGS.bossesDefeated,
      value: formatCount(summary.bossesDefeated),
    },
    {
      id: "damage-dealt",
      label: RESULTS_EXTRA_STRINGS.damageDealt,
      value: formatCount(summary.damageDealt),
    },
    {
      id: "damage-taken",
      label: RESULTS_EXTRA_STRINGS.damageTaken,
      value: formatCount(summary.damageTaken),
    },
  );
  // Classic has no scoreboard (`R-1.13`); the two scores are never shown side by side.
  if (survival) {
    rows.push({ id: "score", label: RESULTS_EXTRA_STRINGS.score, value: String(summary.score) });
  }

  const essenceRows: ResultsRow[] = [];
  for (const source of ESSENCE_SOURCE_ORDER) {
    const amount = summary.essenceBySource[source];
    if (amount === 0) continue;
    essenceRows.push({
      id: `essence-${source}`,
      label: ESSENCE_SOURCE_LABELS[source],
      value: String(amount),
    });
  }

  return {
    headline: OUTCOME_HEADLINES[summary.outcome],
    subline: OUTCOME_SUBLINES[summary.outcome],
    outcome: summary.outcome,
    abandoned: summary.outcome === "abandoned",
    rows,
    kills: TIER_ORDER.map((tier) => ({
      id: `kills-${tier}`,
      label: TIER_LABELS[tier],
      value: formatCount(summary.killsByTier[tier]),
    })),
    essenceRows,
    essenceTotal: String(summary.essenceEarned),
    unlocks: summary.unlocksEarned.map((id) => ({ id, name: capitalise(id) })),
    identity: [
      { id: "seed", label: RESULTS_EXTRA_STRINGS.seed, value: String(summary.runSeed) },
      {
        id: "content-version",
        label: RESULTS_EXTRA_STRINGS.contentVersion,
        value: summary.contentVersion,
      },
    ],
  };
}
