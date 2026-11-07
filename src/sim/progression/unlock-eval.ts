/**
 * `sim/progression/unlock-eval` — the creature-unlock evaluator (`R-15.7`).
 *
 * {@link evaluateUnlocks} walks `UNLOCK_DEFS` in its listed order and returns the creature ids a
 * finished run unlocks and the profile does not already own. It is the single statement of the
 * `R-15.7` rules; `run-result`'s `unlocksEarnedFor` delegates here.
 *
 * - `bossDefeat`: the named boss's tier has at least one kill on the run (a defeat counts whether
 *   the run was won, lost or abandoned, `R-15.7`).
 * - `stageCompletion`: a victory in the named mode.
 * - `starter`, and every trigger kind the closed vocabulary lists but no record here uses, unlock
 *   nothing.
 *
 * Pure: array scans in a fixed order, no clock, no randomness.
 *
 * Layer: L2 (`sim`), importing `content/meta` and `content/bosses` downward.
 */

import type { EnemyTier, RunMode } from "@/core/content-enums";
import { BOSS_DEFS } from "@/content/bosses";
import { UNLOCK_DEFS } from "@/content/meta";

/** What a run's end tells the evaluator (`outcome` is `R-1.11`'s three members). */
export interface UnlockEvalInput {
  readonly killsByTier: Readonly<Partial<Record<EnemyTier, number>>>;
  readonly mode: RunMode;
  readonly outcome: "victory" | "failure" | "abandoned";
}

function bossTierOf(bossId: string): EnemyTier | undefined {
  for (let i = 0; i < BOSS_DEFS.length; i += 1) {
    if (BOSS_DEFS[i]!.id === bossId) return BOSS_DEFS[i]!.tier;
  }
  return undefined;
}

/** `R-15.7` — the creature ids this run newly unlocks, in `UNLOCK_DEFS` order. */
export function evaluateUnlocks(
  input: UnlockEvalInput,
  ownedCreatureIds: readonly string[] = [],
): readonly string[] {
  const earned: string[] = [];
  for (let i = 0; i < UNLOCK_DEFS.length; i += 1) {
    const def = UNLOCK_DEFS[i]!;
    if (ownedCreatureIds.includes(def.creatureId)) continue;
    const trigger = def.trigger;
    let met = false;
    // The payload test (`in`) selects the trigger arm; `UnlockTrigger` is a closed union whose
    // arms each carry a distinct field (`05` §10.2).
    if ("bossId" in trigger) {
      const tier = bossTierOf(trigger.bossId);
      met = tier !== undefined && (input.killsByTier[tier] ?? 0) > 0;
    } else if ("mode" in trigger) {
      met = input.mode === trigger.mode && input.outcome === "victory";
    }
    if (met) earned.push(def.creatureId);
  }
  return earned;
}
