/**
 * `ui/overlays/results/results-view` — the results screen's content (`08` §8.3, UI v2 §5.7).
 * It shows the `RunResultSummary` fields as given; the screen computes no figure (`08` §8.4).
 *
 * - **This run**: six stat cells; Score only in Survival (`R-1.13`), so Classic's sixth cell
 *   is damage dealt. Kills by type, damage, mode and seed sit in the details drawer.
 * - **Essence**: the ledger in `R-15.4` order with the zero-value sources collapsed to one
 *   line.
 * - **Recap** (F5): the picks in order, from the F2 build tally frozen at `RunEnded`.
 */

import type { RunResultSummary, RunSummaryOutcome } from "@/core/contracts";
import { formatRunTimer } from "../../hud";
import type { BuildPick } from "../../store";
import type { UpgradeCopyResolver } from "../level-up/upgrade-copy";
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

/** One F5 recap entry: a two-letter mark and the full name for its title. */
export interface ResultsPick {
  readonly mark: string;
  readonly name: string;
}

/** How many recap marks show before the rest fold into "+N" (UI v2 §5.7). */
export const RECAP_SHOWN = 5;

/** The whole screen. */
export interface ResultsView {
  readonly headline: string;
  readonly subline: string;
  readonly outcome: RunSummaryOutcome | null;
  readonly abandoned: boolean;
  /** The six stat cells of the This run window (`08` §8.4 step 2). */
  readonly cells: readonly ResultsRow[];
  /** The details drawer: mode, survival time, damage, before the kills table and identity. */
  readonly details: readonly ResultsRow[];
  /** Kills by tier, nine rows (`R-9.1`). */
  readonly kills: readonly ResultsRow[];
  /** The non-zero ledger sources, in ledger order (`R-15.4`). */
  readonly essenceRows: readonly ResultsRow[];
  /** How many ledger sources were zero, folded into one line. */
  readonly essenceZeroCount: number;
  /** `essenceEarned`, as the summary reports it. */
  readonly essenceTotal: string;
  readonly unlocks: readonly ResultsUnlock[];
  /** The first {@link RECAP_SHOWN} picks, in pick order (F5). */
  readonly recap: readonly ResultsPick[];
  /** The picks past {@link RECAP_SHOWN}. */
  readonly recapMore: number;
  /** Seed, mode and content version, for reproducibility (`R-16.8`). */
  readonly identity: readonly ResultsRow[];
}

/** Shown in place of a figure the run did not measure (a count below zero). */
const NOT_AVAILABLE = "—";

/** A non-negative count as text; anything below zero is "not measured", never printed as a count. */
function formatCount(value: number): string {
  return value >= 0 ? String(Math.round(value)) : NOT_AVAILABLE;
}

/** Two capitals from the first two words, standing in for the icon (UI v2 §11.1). */
function monogram(name: string): string {
  const words = name.split(/[\s_]+/).filter((w) => /[A-Za-z]/.test(w));
  return words
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join("");
}

function capitalise(id: string): string {
  return id.length === 0 ? id : `${id.charAt(0).toUpperCase()}${id.slice(1)}`;
}

/**
 * Build the results view. With no summary the screen still opens, with a neutral headline
 * and no figures, so the player is never left without the exit actions.
 */
export function buildResultsView(
  summary: RunResultSummary | null,
  picks: readonly BuildPick[] = [],
  resolveCopy: UpgradeCopyResolver = () => undefined,
): ResultsView {
  if (summary === null) {
    return {
      headline: RESULTS_STRINGS.fallbackHeadline,
      subline: "",
      outcome: null,
      abandoned: false,
      cells: [],
      details: [],
      kills: [],
      essenceRows: [],
      essenceZeroCount: 0,
      essenceTotal: "0",
      unlocks: [],
      recap: [],
      recapMore: 0,
      identity: [],
    };
  }
  const survival = summary.mode === "survival";
  const dealt: ResultsRow = {
    id: "damage-dealt",
    label: RESULTS_EXTRA_STRINGS.damageDealt,
    value: formatCount(summary.damageDealt),
  };
  const cells: ResultsRow[] = [
    { id: "run-time", label: RESULTS_STRINGS.runTime, value: formatRunTimer(summary.runTimeS) },
    { id: "level", label: RESULTS_STRINGS.playerLevel, value: String(summary.playerLevel) },
    { id: "kills", label: RESULTS_STRINGS.kills, value: formatCount(summary.totalKills) },
    // Score is the Survival scoreboard only (`R-1.13`); Classic shows damage dealt instead.
    survival
      ? { id: "score", label: RESULTS_EXTRA_STRINGS.score, value: String(summary.score) }
      : dealt,
    {
      id: "regions",
      label: RESULTS_EXTRA_STRINGS.regionsCleared,
      value: formatCount(summary.regionsCleared),
    },
    {
      id: "bosses",
      label: RESULTS_EXTRA_STRINGS.bossesDefeated,
      value: formatCount(summary.bossesDefeated),
    },
  ];
  const details: ResultsRow[] = [
    { id: "mode", label: RESULTS_STRINGS.mode, value: MODE_LABELS[summary.mode] },
  ];
  if (survival) {
    details.push(
      {
        id: "survival-time",
        label: RESULTS_EXTRA_STRINGS.survivalTime,
        value: formatRunTimer(summary.survivalSeconds),
      },
      dealt,
    );
  }
  details.push({
    id: "damage-taken",
    label: RESULTS_EXTRA_STRINGS.damageTaken,
    value: formatCount(summary.damageTaken),
  });

  const recap: ResultsPick[] = picks.map((pick) => {
    const name = resolveCopy(pick.upgradeDefId)?.name ?? pick.upgradeDefId;
    return { mark: monogram(name), name };
  });

  const essenceRows: ResultsRow[] = [];
  let essenceZeroCount = 0;
  for (const source of ESSENCE_SOURCE_ORDER) {
    const amount = summary.essenceBySource[source];
    if (amount === 0) {
      essenceZeroCount += 1;
      continue;
    }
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
    cells,
    details,
    kills: TIER_ORDER.map((tier) => ({
      id: `kills-${tier}`,
      label: TIER_LABELS[tier],
      value: formatCount(summary.killsByTier[tier]),
    })),
    essenceRows,
    essenceZeroCount,
    essenceTotal: String(summary.essenceEarned),
    unlocks: summary.unlocksEarned.map((id) => ({ id, name: capitalise(id) })),
    recap: recap.slice(0, RECAP_SHOWN),
    recapMore: Math.max(0, recap.length - RECAP_SHOWN),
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
