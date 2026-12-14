/**
 * `services/save/seals.ts` — the seals a settled run pays (R-23.37). Pure.
 *
 * Seals are credited camp-side from the run's setup (difficulty and challenge), not by the sim, so
 * no run's hash or result changes for them.
 */

import { challengeById } from "@/content/challenges";
import {
  HARDENED_SEALS_PER_HARD_VICTORY,
  MATERIAL_STACK_MAX,
  WARDEN_SEALS_PER_VICTORY,
} from "@/content/gear";
import type { RunResult } from "@/sim";
import type { InventoryDoc } from "./types";

/** The part of the run's setup the seal rule reads: the difficulty it played at and its challenge. */
export interface SealRunSetup {
  readonly difficulty: "Easy" | "Normal" | "Hard";
  readonly challengeId?: string;
  /** R-23.43 — the base id of the weapon equipped at launch, for its mastery; absent with none. */
  readonly weaponBaseId?: string;
}

/** Seals one run pays. */
export interface SealAward {
  readonly warden: number;
  readonly hardened: number;
}

/**
 * R-23.37 — a victory pays Warden Seals on Normal or Hard (one, plus one per Guardian or final boss
 * killed) and Hardened Seals on Hard (one) plus its challenge's own. A failure, an abandoned run and
 * an Easy run pay none of the first two; a challenge's seals need only the victory.
 */
export function sealsForRun(
  result: Pick<RunResult, "outcome" | "bossesDefeated">,
  setup: SealRunSetup,
): SealAward {
  if (result.outcome !== "victory") return { warden: 0, hardened: 0 };
  const bosses = Number.isInteger(result.bossesDefeated) ? Math.max(0, result.bossesDefeated) : 0;
  const ranked = setup.difficulty === "Normal" || setup.difficulty === "Hard";
  const warden = ranked ? WARDEN_SEALS_PER_VICTORY + bosses : 0;
  const hard = setup.difficulty === "Hard" ? HARDENED_SEALS_PER_HARD_VICTORY : 0;
  const hardened = hard + (challengeById(setup.challengeId)?.hardenedSeals ?? 0);
  return { warden, hardened };
}

/** `award` banked into `inv` in place, each count held to `MATERIAL_STACK_MAX` (R-23.8). */
export function bankSeals(inv: InventoryDoc, award: SealAward): void {
  inv.wardenSeals = Math.min(MATERIAL_STACK_MAX, inv.wardenSeals + award.warden);
  inv.hardenedSeals = Math.min(MATERIAL_STACK_MAX, inv.hardenedSeals + award.hardened);
}
