/**
 * `sim/combat/status-effects/burn` — the `Burn` effect module (`R-8.3`, `R-8.4`,
 * `R-8.5`; `10` §7.6 recipe step 1).
 *
 * Burn is an **independent-instance** kind (`R-8.3`): every application is its
 * own instance. At `BURN_MAX_STACKS = 5`, `R-8.4` requires evicting **the
 * instance with the least remaining ticks** — *not* the oldest and *not* the
 * newest. The eviction is therefore by minimum `remainingTicks`, computed over
 * the live instances in creation order, and the new instance is added after.
 *
 * The periodic tick is `R-8.5`'s `BURN_TICK_FRACTION × S`, Fire, and is not
 * shield-bypassing (`R-7.3` — only Poison bypasses).
 */

import type { StatusEffectDef, StatusStackArgs, StatusTickArgs } from "./def";

/** `R-8.3` — `BURN_MAX_STACKS`. The rulebook's 5, cited not restated. */
export const BURN_MAX_STACKS = 5;
/** `R-8.3` — Burn's base duration, 4.0 s at 60 ticks/s. */
export const BURN_DURATION_TICKS = 240;
/** `R-8.3` — Burn's tick interval, 0.5 s at 60 ticks/s. */
export const BURN_TICK_INTERVAL_TICKS = 30;
/** `R-8.5` — `BURN_TICK_FRACTION = 0.05`. */
export const BURN_TICK_FRACTION = 0.05;

/**
 * `R-8.4` (Burn): at max stacks, remove the instance with the least
 * `remainingTicks`, then add. The scan keeps the *first* minimum in creation
 * order, so a tie is broken deterministically by the lower `id`.
 */
function burnStackInto({ existing, incoming }: StatusStackArgs): void {
  if (existing.length < BURN_MAX_STACKS) {
    existing.push(incoming);
    return;
  }
  let leastIdx = 0;
  for (let i = 1; i < existing.length; i += 1) {
    if (existing[i]!.remainingTicks < existing[leastIdx]!.remainingTicks) leastIdx = i;
  }
  existing.splice(leastIdx, 1);
  existing.push(incoming);
}

/** `R-8.5` — Burn tick = `BURN_TICK_FRACTION × S`, Fire, not shield-bypassing. */
function burnOnTick({ tickDamage, dealDamage }: StatusTickArgs): void {
  dealDamage(tickDamage, "Fire", false);
}

/** The `Burn` descriptor (`R-8.3`, `R-8.4`, `R-8.5`). */
export const BurnEffect: StatusEffectDef = {
  kind: "Burn",
  element: "Fire",
  stackModel: "independent",
  maxStacks: BURN_MAX_STACKS,
  baseDurationTicks: BURN_DURATION_TICKS,
  tickIntervalTicks: BURN_TICK_INTERVAL_TICKS,
  tickFraction: BURN_TICK_FRACTION,
  defaultMagnitude: 0,
  cleanseable: true,
  stackInto: burnStackInto,
  onTick: burnOnTick,
};
