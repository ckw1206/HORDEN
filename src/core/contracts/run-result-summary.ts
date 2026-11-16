/**
 * `core/contracts/run-result-summary` — the run-end figures the results screen
 * reads (`08` §8.3), as plain data.
 *
 * `ui` may not import `sim` (IR-5), and `RunResult` is a `sim` type (`05` §6), so
 * the results screen cannot name it. This is the view-model the screen reads
 * instead (charter §6.2: view-model types live in `core`). Every field has the
 * name and type of the same field on `RunResult`, so a `RunResult` is assignable
 * to a `RunResultSummary` with no mapping; `app/run` (L6) is the one layer that
 * imports both and holds the assignment, and the compiler checks it there.
 *
 * It carries every field `08` §8.3 lists. A
 * further `RunResult` field the screen needs is added here under the same name
 * and type, never renamed or re-typed. The trigger for showing the screen is the
 * `RunEnded` event (`02` §8.2) and `UiProjection.phase === "RUN_RESULTS"`; the
 * payload is a frozen in-memory read handed over by `app/run`, not an event field
 * (`05` §1.3, `08` §8.3).
 */

import type { EnemyTier, RunMode } from "@/core/content-enums";
import type { EventPayload } from "@/core/events";
import type { RunLootLedger } from "./loot";

/** `R-1.11` outcome vocabulary, taken from the `RunEnded` catalogue row (`02` §8.2). */
export type RunSummaryOutcome = EventPayload["RunEnded"]["outcome"];

/**
 * `R-15.4` — the Essence ledger split, one field per ledger source. Every field has the
 * name and type of the same field on `sim`'s `EssenceBySource`, so the assignment needs no
 * mapping.
 */
export interface EssenceBySourceSummary {
  /** `R-9.3`, `R-15.2` — kill Essence of non-elite enemies. */
  readonly kill: number;
  /** `R-9.3` — elite-tier kill Essence. */
  readonly elite: number;
  /** `R-15.12` — guardian and final-boss Essence. */
  readonly boss: number;
  /** `R-1.10` — region-clear Essence. */
  readonly regionClear: number;
  /** `R-9.10` — level-up-skip Essence. */
  readonly skip: number;
  /** `R-9.6` — XP-at-cap conversion. */
  readonly xpCap: number;
  /** `R-15.3` — run-completion bonus. */
  readonly runComplete: number;
  /** `R-15.6` — Survival scoreboard Essence. */
  readonly survivalScore: number;
  /** `R-19.13` — round-event Essence. */
  readonly roundEvent: number;
}

/** The figures the results screen shows for one finished run (`08` §8.3, `05` §6). */
export interface RunResultSummary {
  /** `R-1.2` — the run's seed (u32), shown for reproducibility. */
  readonly runSeed: number;
  /** `R-16.8` — the content fingerprint the run was played against. */
  readonly contentVersion: string;
  /** `R-1.3` — the run mode. */
  readonly mode: RunMode;
  /** `R-1.11` — drives the headline; `abandoned` is labelled as such. */
  readonly outcome: RunSummaryOutcome;
  /** `R-1.15` — elapsed gameplay seconds. */
  readonly runTimeS: number;
  /** `R-1.13` — the Survival basis; equals `runTimeS`. */
  readonly survivalSeconds: number;
  /** `R-9.6` — the player's level at run end. */
  readonly playerLevel: number;
  /** `R-1.10` — portal entries completed. */
  readonly regionsCleared: number;
  /** `R-9.1` — kills per tier; all nine tiers present. */
  readonly killsByTier: Readonly<Record<EnemyTier, number>>;
  /**
   * `R-9.1` — total kills, Σ over the tiers, counted per run on the reward path.
   * `-1` (`KILLS_NOT_TALLIED`) only for a payload built without a run's tally
   * (a lab or fixture); a real run's result is always `≥ 0`.
   */
  readonly totalKills: number;
  /** `R-12.13` — guardian and final-boss kills. */
  readonly bossesDefeated: number;
  /** Σ `DamageDealt.amount` against enemies. */
  readonly damageDealt: number;
  /** Σ `DamageDealt.amount` against the player. */
  readonly damageTaken: number;
  /** `R-1.13` — the Survival score; `0` in Classic. */
  readonly score: number;
  /** `R-15.4` — the ledger split. */
  readonly essenceBySource: EssenceBySourceSummary;
  /** `R-15.4` — Essence earned this run, including any completion bonus. */
  readonly essenceEarned: number;
  /** `R-15.7` — creature ids unlocked this run. */
  readonly unlocksEarned: readonly string[];
  /**
   * `R-23.14` — what the run collected. Absent for a payload built without a run (a lab or
   * fixture), which credits nothing.
   */
  readonly loot?: RunLootLedger;
}
