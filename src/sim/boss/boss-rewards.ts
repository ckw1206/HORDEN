/**
 * `sim/boss/boss-rewards` — the boss death and reward sequence (`06` §9.8,
 * `R-12.13`, `R-5.14`, `R-7.6`, `R-9.1`, `R-1.11`; L2, `15` §5 M4's T13).
 *
 * **`06` §9.8, verbatim.** *"On HP ≤ 0: `EntityDied` fires, the reward step runs
 * (R-5.14), the boss enters `DEAD` and runs `DEATH_DURATION_S` (R-7.6), then
 * despawns. The gate opens (R-1.8) and rewards grant the tier Essence (R-9.1),
 * any declared unlock (R-15.7), and emit `BossDefeated` (R-12.13). The final boss
 * additionally sets the run outcome to `victory` (R-1.11, R-12.13)."*
 *
 * **The order is a rule, not a convenience.** `EntityDied` precedes the reward
 * step, which precedes `DEAD`, which precedes despawn — and `BossDefeated` is
 * emitted at despawn, not at HP ≤ 0. Emitting it early would open the region gate
 * (`R-1.8`) while the boss is still visibly dying, and would let a consumer treat
 * a dying boss as defeated.
 *
 * **Rewards are granted once** (`R-5.14`, `R-7.6`: *"death rewards are granted
 * once"*). The latch here is a single boolean on the reward state, set on the
 * same tick the grant happens; a second call in the same or a later tick returns
 * the already-granted result rather than granting twice. The FSM's `DEAD` entry
 * is driven by `state.health <= 0`, which is *observable on many ticks*, so a
 * caller that grants on the state alone would grant every tick — that is the
 * defect the latch exists for, and the `R-5.14` test drives it explicitly.
 *
 * **Essence comes from its owner.** `R-9.1` owns the per-tier Essence table and
 * `content/enemies/tier-values` is its single declaration site, so this module
 * calls `tierEssenceValue(def.tier)` and restates no number (`AGENTS.md` §1).
 */

import type { EntityHandle } from "@/core/ids";
import type { EventSink } from "@/core/contracts";
import type { BossDef } from "@/content/bosses";
import { tierEssenceValue } from "@/content/enemies";

/** The outcome `R-12.13` resolves a final-boss kill to (`R-1.11`). */
export type BossRunOutcome = "victory" | null;

/**
 * The boss reward sequence's state. One instance per encounter; the `BossSystem`
 * owns it.
 */
export interface BossRewardState {
  /** `R-5.14`/`R-7.6` — the "rewards granted once" latch. */
  granted: boolean;
  /** Whether `EntityDied` has been emitted for this boss. */
  diedEmitted: boolean;
  /** Whether `BossDefeated` has been emitted (at despawn, `06` §9.8). */
  defeatedEmitted: boolean;
}

/** A fresh reward state: nothing granted, nothing emitted. */
export function createBossRewardState(): BossRewardState {
  return { granted: false, diedEmitted: false, defeatedEmitted: false };
}

/** What a reward resolution produced, so a caller can act without re-deriving. */
export interface BossRewardResult {
  /** Whether this call was the one that granted the rewards. */
  readonly grantedNow: boolean;
  /** The Essence granted, from `R-9.1`'s tier row. `0` when already granted. */
  readonly essence: number;
  /** The `R-1.11` outcome this kill resolves the run to, or `null`. */
  readonly outcome: BossRunOutcome;
  /**
   * Whether the boss's death has now been fully resolved (rewards granted). The
   * caller pairs this with `stepBoss`'s `despawnNow` to emit `BossDefeated`.
   */
  readonly resolved: boolean;
}

/**
 * `R-5.14` / `R-12.13` — resolve the boss's death rewards, **once**.
 *
 * Called on the tick the FSM first reports the boss at HP ≤ 0. `R-5.14` puts the
 * reward step after the damage instance that killed it and before death
 * processing, which is why this is a separate call from the despawn path rather
 * than folded into it.
 *
 * The Essence is **banked directly** rather than dropped as an entity (`R-9.3`:
 * *"the Essence award is banked directly rather than dropped as an entity"*), so
 * the return value is the amount to bank; this function does not create a drop.
 *
 * `R-1.11`/`R-12.13`: only a final boss sets the run outcome, and only to
 * `victory`. A non-final boss returns `null`, which is the honest answer — a
 * Guardian's death opens a region gate (`R-1.8`) but does not end the run.
 */
export function resolveBossRewards(state: BossRewardState, def: BossDef): BossRewardResult {
  if (state.granted) {
    return { grantedNow: false, essence: 0, outcome: null, resolved: true };
  }
  state.granted = true;

  // `R-9.1`'s Essence row for the boss's tier, read from its owner.
  const essence = tierEssenceValue(def.tier);

  return {
    grantedNow: true,
    essence,
    // `R-1.11`/`R-12.13`: the final boss additionally sets victory.
    outcome: def.isFinal ? "victory" : null,
    resolved: true,
  };
}

/**
 * Emit the boss's `EntityDied` (`R-5.14` step 0, `02` §8.2). Separate from the
 * reward grant because the catalogue orders them: `EntityDied` *then* the reward
 * step.
 *
 * Guarded by its own latch for the same reason the grant is: the FSM's `DEAD`
 * state is observable across many ticks, and an event emitted per tick would be a
 * different bug with the same cause.
 */
export function emitBossDied(
  state: BossRewardState,
  events: Pick<EventSink, "emit">,
  handle: EntityHandle,
  tick: number,
  sourceHandle: EntityHandle,
): boolean {
  if (state.diedEmitted) return false;
  state.diedEmitted = true;
  events.emit({ kind: "EntityDied", tick, handle, sourceHandle });
  return true;
}

/**
 * Emit `BossDefeated` at **despawn** (`06` §9.8; `R-12.13`). The payload carries
 * the boss's tier (`02` §8.2's `BossDefeated` row), which is what lets the
 * region-portal path (`R-1.9`) and the score path read one field.
 *
 * Guarded by its own latch: the despawn tick is a single tick, but a caller that
 * re-enters the step (a double-driven system, a test loop) must not emit twice.
 */
export function emitBossDefeated(
  state: BossRewardState,
  events: Pick<EventSink, "emit">,
  handle: EntityHandle,
  tick: number,
  def: BossDef,
): boolean {
  if (state.defeatedEmitted) return false;
  state.defeatedEmitted = true;
  events.emit({ kind: "BossDefeated", tick, handle, tier: def.tier });
  return true;
}
