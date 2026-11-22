/**
 * `sim/progression/essence-ledger` — the run's Essence ledger: every award banked
 * under the source that paid it (`05` §7.2/§7.4; `01` R-15.2, R-15.3, R-15.4,
 * R-15.6, R-15.10, R-15.12, R-9.10, R-19.13).
 *
 * **One total, one split, one invariant.** `RunProgression.essenceEarned` is the
 * running total the HUD and the save settle read. `RunProgression.essenceLedger`
 * is a dense array, one slot per {@link EssenceSource} in {@link ESSENCE_SOURCES}
 * order, holding the same Essence split by source. Every award goes through
 * {@link bankEssence} (or, for the kill path whose total is already written by
 * `combat/drops`, through {@link attributeEssence}), so
 * `essenceEarned === Σ essenceLedger` at every tick. Both are folded by `R-16.5`.
 *
 * **Settle.** The completion bonus (`R-15.3`) and Survival's scoreboard Essence
 * (`R-15.6`) are computed once at the run's end by {@link settleRunEssence}; the
 * `essenceSettled` latch freezes the ledger afterwards (`05` §7.3), so a second
 * settle or a late {@link bankEssence} changes nothing.
 *
 * **Determinism.** Integer addition over a fixed-length array; no clock, no RNG,
 * no iteration over a keyed container.
 */

import type { EssenceReason, RunMode } from "@/core/content-enums";
import type { GameEvent } from "@/core/events";

/** `R-15.3` — completion bonus per region cleared (Classic victory only). */
export const ESSENCE_RUN_COMPLETE_PER_REGION = 50;

/** `R-15.3` — Survival's scoreboard Essence is `floor(score / divisor)`. */
export const SURVIVAL_ESSENCE_DIVISOR = 100;

/**
 * `05` §7.4's sources, in the fixed order the ledger array and the hash fold use.
 * Appending a source is a compile-checked change here; reordering would change
 * every hash.
 */
export const ESSENCE_SOURCES = [
  "kill",
  "elite",
  "boss",
  "regionClear",
  "skip",
  "xpCap",
  "runComplete",
  "survivalScore",
  "roundEvent",
] as const;

/** One of {@link ESSENCE_SOURCES}. */
export type EssenceSource = (typeof ESSENCE_SOURCES)[number];

/** The ledger's slot for each source; total, so a new source is a compile error. */
const SLOT: Readonly<Record<EssenceSource, number>> = Object.freeze({
  kill: 0,
  elite: 1,
  boss: 2,
  regionClear: 3,
  skip: 4,
  xpCap: 5,
  runComplete: 6,
  survivalScore: 7,
  roundEvent: 8,
});

/** The run state the ledger writes; `RunProgression` satisfies it structurally. */
export interface EssenceBank {
  /** `R-15.4` — the running total. */
  essenceEarned: number;
  /** One slot per {@link ESSENCE_SOURCES}. */
  essenceLedger: number[];
  /** Whether {@link settleRunEssence} has run; freezes the ledger. */
  essenceSettled: boolean;
  /** `R-1.21` — the run's challenge reward multiplier, 1 with no challenge; required, so no caller pays ×1 by omission. */
  readonly challenge: { readonly rewardMult: number };
}

/** A zeroed ledger array. */
export function createEssenceLedger(): number[] {
  return ESSENCE_SOURCES.map(() => 0);
}

/** `R-15.4` — Σ of a ledger array. */
export function essenceLedgerTotal(ledger: readonly number[]): number {
  let total = 0;
  for (let i = 0; i < ledger.length; i += 1) total += ledger[i] ?? 0;
  return total;
}

/** The ledger's amount for one source. */
export function essenceFor(
  bank: Pick<EssenceBank, "essenceLedger">,
  source: EssenceSource,
): number {
  return bank.essenceLedger[SLOT[source]] ?? 0;
}

/**
 * Bank `amount` Essence under `source`: raises the total and the source's slot.
 * A no-op once the run has settled (`05` §7.3, "the ledger is frozen after settle").
 */
export function bankEssence(
  bank: EssenceBank,
  source: EssenceSource,
  amount: number,
  at?: EssenceBankedAt,
): void {
  if (bank.essenceSettled || amount === 0) return;
  // R-1.21: a challenge's reward multiplier scales the award, with no floor; at 1 it is as given.
  const mult = bank.challenge.rewardMult;
  if (mult !== 1) amount *= mult;
  bank.essenceLedger[SLOT[source]] = (bank.essenceLedger[SLOT[source]] ?? 0) + amount;
  bank.essenceEarned += amount;
  if (at !== undefined) emitEssenceBanked(at, source, amount, bank.essenceEarned);
}

/** Where and how an award is announced: the sink, the tick and the award's world position (`R-24.6`). */
export interface EssenceBankedAt {
  readonly emit: (event: GameEvent<"EssenceBanked">) => void;
  readonly tick: number;
  readonly x: number;
  readonly z: number;
}

/** Emit `EssenceBanked` for an award of `amount` under `source`, `total` being the run total after it. */
export function emitEssenceBanked(
  at: EssenceBankedAt,
  source: EssenceSource,
  amount: number,
  total: number,
): void {
  at.emit({
    kind: "EssenceBanked",
    tick: at.tick,
    amount,
    reason: source as EssenceReason,
    total,
    x: at.x,
    z: at.z,
  });
}

/**
 * Attribute `amount` Essence to `source` **without** touching the total — for an
 * award a lower layer has already added to `essenceEarned` (`combat/drops`' kill
 * Essence, `R-9.3`). The caller passes the delta it measured around that write.
 */
export function attributeEssence(
  bank: Pick<EssenceBank, "essenceLedger">,
  source: EssenceSource,
  amount: number,
): void {
  if (amount === 0) return;
  bank.essenceLedger[SLOT[source]] = (bank.essenceLedger[SLOT[source]] ?? 0) + amount;
}

/** The end-of-run facts {@link settleRunEssence} reads. */
export interface EssenceSettleInput {
  readonly mode: RunMode;
  /** `R-1.11` outcome in the rulebook's vocabulary. */
  readonly outcome: "victory" | "failure" | "abandoned";
  /** `R-1.10` — portal entries completed, plus the final region on a victory. */
  readonly regionsCleared: number;
  /** `R-1.13` — the Survival score (`0` in Classic). */
  readonly score: number;
}

/**
 * `R-15.3`/`R-15.6`/`R-15.10`/`R-15.12` — bank the end-of-run awards, once.
 *
 * - Classic **victory**: `ESSENCE_RUN_COMPLETE_PER_REGION × regionsCleared`.
 *   Failure banks no bonus, and an abandoned run forfeits it (`R-15.10`); kills
 *   and region clears already banked stay.
 * - **Survival**: `floor(score / SURVIVAL_ESSENCE_DIVISOR)`, at run end only
 *   (`R-15.6`), for failure and abandoned alike (`R-15.10` forfeits only the
 *   completion bonus). Survival pays no completion Essence (`R-15.12`).
 *
 * @returns whether this call settled the run (`false` when already settled).
 */
export function settleRunEssence(bank: EssenceBank, input: EssenceSettleInput): boolean {
  if (bank.essenceSettled) return false;
  if (input.mode === "classic" && input.outcome === "victory") {
    bankEssence(bank, "runComplete", ESSENCE_RUN_COMPLETE_PER_REGION * input.regionsCleared);
  }
  if (input.mode === "survival") {
    bankEssence(bank, "survivalScore", Math.floor(input.score / SURVIVAL_ESSENCE_DIVISOR));
  }
  bank.essenceSettled = true;
  return true;
}
