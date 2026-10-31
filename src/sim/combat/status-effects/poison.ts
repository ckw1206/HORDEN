/**
 * `sim/combat/status-effects/poison` — the `Poison` effect module (`R-8.3`,
 * `R-8.4`, `R-8.5`, `R-7.3`; `10` §7.6 recipe step 1).
 *
 * Poison is an **independent-instance** kind capped at `POISON_MAX_STACKS = 8`
 * (`R-8.3`). At cap, `R-8.4` evicts the **oldest** instance (lowest `id`), then
 * adds the new one.
 *
 * Its periodic tick is `R-8.5`'s `POISON_TICK_FRACTION × S`, Earth, and — unlike
 * every other status — it **bypasses shields** (`R-7.3`): the `dealingDamage`
 * call passes `bypassShield = true`. This is the one place the DoT shield
 * asymmetry is expressed; Burn's tick passes `false`.
 */

import type { StatusEffectDef, StatusStackArgs, StatusTickArgs } from "./def";

/** `R-8.3` — Poison's max stacks. */
export const POISON_MAX_STACKS = 8;
/** `R-8.3` — Poison's base duration, 6.0 s at 60 ticks/s. */
export const POISON_DURATION_TICKS = 360;
/** `R-8.3` — Poison's tick interval, 1.0 s at 60 ticks/s. */
export const POISON_TICK_INTERVAL_TICKS = 60;
/** `R-8.5` — `POISON_TICK_FRACTION = 0.03`. */
export const POISON_TICK_FRACTION = 0.03;

/** `R-8.4` (Poison): at max stacks remove the oldest (lowest `id`), then add. */
function poisonStackInto({ existing, incoming }: StatusStackArgs): void {
  if (existing.length < POISON_MAX_STACKS) {
    existing.push(incoming);
    return;
  }
  let oldestIdx = 0;
  for (let i = 1; i < existing.length; i += 1) {
    if (existing[i]!.id < existing[oldestIdx]!.id) oldestIdx = i;
  }
  existing.splice(oldestIdx, 1);
  existing.push(incoming);
}

/** `R-8.5` / `R-7.3` — Poison tick = `0.03 × S`, Earth, **bypasses shields**. */
function poisonOnTick({ tickDamage, dealDamage }: StatusTickArgs): void {
  dealDamage(tickDamage, "Earth", true);
}

/** The `Poison` descriptor (`R-8.3`, `R-8.4`, `R-8.5`, `R-7.3`). */
export const PoisonEffect: StatusEffectDef = {
  kind: "Poison",
  element: "Earth",
  stackModel: "independent",
  maxStacks: POISON_MAX_STACKS,
  baseDurationTicks: POISON_DURATION_TICKS,
  tickIntervalTicks: POISON_TICK_INTERVAL_TICKS,
  tickFraction: POISON_TICK_FRACTION,
  defaultMagnitude: 0,
  cleanseable: true,
  stackInto: poisonStackInto,
  onTick: poisonOnTick,
};
