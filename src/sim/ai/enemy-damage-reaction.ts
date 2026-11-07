/**
 * `sim/ai/enemy-damage-reaction` — `R-11.11`'s hit-stagger and the interruption
 * rules of `06` §5.4 (L2; `15` §5).
 *
 * **The rule, quoted.** `R-11.11`: *"Melee and large hits apply a hit-stagger of
 * `HIT_STAGGER_S` to basic enemies (interrupts wind-up), scaled by the enemy's
 * `poise`. Tanks and elites resist stagger (`poise ≥ 1` ignores stagger).
 * Stagger never cancels an already-active damage frame."*
 *
 * Three clauses, three separate behaviours, and this module implements exactly
 * those three and nothing else:
 *
 * 1. **`poise ≥ 1` ignores stagger** — a tank or elite is unshakeable. Note the
 *    comparison is `>= 1`, not `> 0`: the rulebook's own scaling table gives
 *    tanks and elites `poise = 1` (`R-11.18`), and a strict `> 0` test would
 *    stagger every one of them.
 * 2. **Stagger interrupts a wind-up** — the committed wind-up window is cleared,
 *    so the enemy's attack never reaches its damage frame. The **cooldown does
 *    not reset** (`06` §5.4 says so explicitly for the stun/freeze case, and the
 *    same "do not punish twice" reasoning applies here): a staggered enemy is
 *    delayed, not refunded.
 * 3. **Stagger never cancels an already-active damage frame** — once the wind-up
 *    has completed and the damage frame is live, a stagger leaves it alone. This
 *    is the clause that silently rots if untested, because the natural
 *    implementation ("clear the attack timers") violates it.
 *
 * **What this module does NOT do.** It applies no damage and rolls no crit — a
 * hit arrives here already resolved by `R-6`'s pipeline (`03` §2: *"There is no
 * second damage path"*). It only decides what the *reaction* to that hit is.
 *
 * **Determinism (`AGENTS.md` §4).** Tick counts only, integer arithmetic,
 * no clock, no randomness, no iteration order.
 */

import { TICKS_PER_SECOND } from "@/core/time";
import type { EnemyAiRecord } from "./enemy-ai-core";

/**
 * `R-11.11` — the hit-stagger duration, in seconds. The rulebook owns the value;
 * this is its single declaration site in the enemy AI, and the tick count is
 * derived from it once (`09` §8.1: telegraph and reaction timing is
 * tick-counted, never frame time).
 */
export const HIT_STAGGER_S = 0.12;

/** `R-11.11`'s `HIT_STAGGER_S` in ticks — derived, never restated. */
export const HIT_STAGGER_TICKS = Math.round(HIT_STAGGER_S * TICKS_PER_SECOND);

/**
 * `R-11.11` — the smallest hit that staggers, as a fraction of the target's max
 * health. The rulebook owns the value (`STAGGER_MIN_HIT_FRAC`); this is its
 * single declaration site in the enemy AI.
 */
export const STAGGER_MIN_HIT_FRAC = 0.25;

/**
 * `R-11.11` — the `poise` at or above which stagger is ignored. *"Tanks and
 * elites resist stagger (`poise ≥ 1` ignores stagger)"*: the threshold is the
 * rulebook's `1`, named here so the comparison is not a bare literal at the use
 * site.
 */
export const STAGGER_IMMUNE_POISE = 1;

/**
 * What a stagger application did, so the caller can emit the right event and a
 * test can assert the *reason* rather than only the resulting timer.
 */
export type StaggerOutcome =
  /** `poise >= 1`: the hit was ignored (`R-11.11`'s resist clause). */
  | "resisted"
  /** A wind-up was interrupted; the enemy is staggered (`R-11.11`'s interrupt clause). */
  | "interrupted_windup"
  /** The enemy is staggered but an active damage frame was left alone (`R-11.11`'s third clause). */
  | "staggered_after_active"
  /** The enemy is staggered with no attack in flight. */
  | "staggered";

/**
 * Apply `R-11.11`'s hit-stagger to `record`, returning what happened. Mutates
 * only the record's stagger and wind-up timers.
 *
 * **The three clauses, in the order that matters.**
 *
 * The `poise` test comes **first**, so a tank takes no stagger at all and its
 * wind-up is not interrupted either — `poise ≥ 1` means the whole reaction is
 * skipped, not merely that the timer is zeroed. Doing it in the other order
 * would still interrupt a tank's wind-up, which contradicts "ignores stagger".
 *
 * Then the wind-up is interrupted. The **active** frame and the **recovery**
 * tail are deliberately left untouched: `R-11.11`'s third clause protects the
 * active frame, and clearing recovery would let a staggered enemy re-attack
 * sooner, which is the opposite of what a stagger is for.
 *
 * **Re-stagger never shortens the window.** A second hit during a stagger only
 * *extends* it, to the full `HIT_STAGGER_TICKS` when less remains; the timer is
 * never reduced. That is the minimal reading of "applies a hit-stagger", and it
 * keeps the result independent of how many hits land inside one window — a
 * property a replay hash would otherwise expose.
 */
export function applyHitStagger(record: EnemyAiRecord, poise: number): StaggerOutcome {
  // Clause 1 (`R-11.11`): tanks and elites resist outright.
  if (poise >= STAGGER_IMMUNE_POISE) return "resisted";

  // Clause 2 (`R-11.11`): a wind-up is interrupted — the attack never lands.
  const interrupted = record.windupTicksLeft > 0;
  if (interrupted) {
    record.windupTicksLeft = 0;
    record.windupTicksTotal = 0;
    record.telegraphEmitted = false;
    // The committed-attack flag returns to an engaged state; the cooldown is
    // NOT reset (`06` §5.4, "the cooldown does not reset" — a stagger delays,
    // it does not refund).
    if (record.aggro === "ATTACK") record.aggro = "CHASE";
  }

  // Clause 3 (`R-11.11`): an already-active damage frame is never cancelled.
  const activeFrameLive = record.activeTicksLeft > 0;

  // Never shorten an existing stagger window.
  if (record.staggerTicksLeft < HIT_STAGGER_TICKS) {
    record.staggerTicksLeft = HIT_STAGGER_TICKS;
  }

  if (interrupted) return "interrupted_windup";
  if (activeFrameLive) return "staggered_after_active";
  return "staggered";
}

/**
 * Whether a **stun or freeze** is interrupting this enemy's action
 * (`06` §5.4's second bullet, `R-8.9`/`R-8.6`): *"a stunned or frozen enemy
 * cannot move or act; the windup aborts and the cooldown does not reset
 * (cooldowns keep ticking)"*.
 *
 * This is a separate mechanism from stagger and is modelled separately for the
 * same reason the rulebook states it separately: stagger is a **hit reaction**
 * (`R-11.11`, scaled by `poise`), while stun/freeze is a **status** (`R-8`) that
 * ignores `poise` entirely. An elite ignores stagger but is still frozen, so
 * collapsing the two into one flag would give elites a crowd-control immunity
 * they do not have (`R-11.18` gives them `FREEZE_IMMUNITY_ELITE_S`, a *duration*
 * reduction, not immunity).
 *
 * Returns whether the action was aborted. Callers pass the already-latched
 * status state; this reads no status store of its own.
 */
export function applyStatusInterrupt(record: EnemyAiRecord, stunnedOrFrozen: boolean): boolean {
  if (!stunnedOrFrozen) return false;
  if (record.windupTicksLeft === 0) return false;
  record.windupTicksLeft = 0;
  record.windupTicksTotal = 0;
  record.telegraphEmitted = false;
  if (record.aggro === "ATTACK") record.aggro = "CHASE";
  // `06` §5.4: "the cooldown does not reset (cooldowns keep ticking)".
  return true;
}

/**
 * Whether this enemy may act at all this tick. A staggered, stunned or frozen
 * enemy cannot move or attack (`R-11.11`, `R-8.9`).
 *
 * This is the predicate the movement and attack paths both consult, so "cannot
 * act" has one implementation rather than one per caller.
 */
export function isActionBlocked(record: EnemyAiRecord, stunnedOrFrozen: boolean): boolean {
  return stunnedOrFrozen || record.staggerTicksLeft > 0;
}
