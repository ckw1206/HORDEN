/**
 * `sim/combat/status-effects/shock` — the `Shock` effect module (`R-8.3`,
 * `R-8.4`, `R-8.7`; `10` §7.6 recipe step 1).
 *
 * Shock is an **independent-instance** kind capped at `SHOCK_MAX_STACKS = 3`
 * (`R-8.3`). At cap, `R-8.4` evicts the **oldest** instance (lowest `id`), then
 * adds the new one — *not* the least-remaining, which is Burn's rule.
 *
 * On apply (`R-8.3`) it arcs to the nearest enemy within `SHOCK_ARC_RANGE_M`
 * for `SHOCK_ARC_DAMAGE_FRACTION × S`, Lightning. Shock's damage-taken bonus is
 * evaluated by the pipeline's `5b` amplifier (`R-8.7`, `incomingMultiplier`),
 * not by this module; the module only owns the roster row's arc.
 */

import type { StatusEffectDef, StatusStackArgs, StatusApplyArgs } from "./def";

/** `R-8.3` — Shock's max stacks. */
export const SHOCK_MAX_STACKS = 3;
/** `R-8.3` — Shock's base duration, 3.0 s at 60 ticks/s. */
export const SHOCK_DURATION_TICKS = 180;
/** `R-8.3` — `SHOCK_ARC_RANGE_M = 4.0` metres. */
export const SHOCK_ARC_RANGE_M = 4.0;
/** `R-8.3` — `SHOCK_ARC_DAMAGE_FRACTION = 0.5`. */
export const SHOCK_ARC_DAMAGE_FRACTION = 0.5;

/**
 * `R-8.4` (Shock): at max stacks remove the **oldest** (lowest `id`), then add.
 * "Oldest" is creation order, which the `id` ordinal encodes (`R-8.1`).
 */
function shockStackInto({ existing, incoming }: StatusStackArgs): void {
  if (existing.length < SHOCK_MAX_STACKS) {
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

/** `R-8.3` — on apply, arc to the nearest enemy in range for `0.5 × S` Lightning. */
function shockOnApply({
  instance,
  targetHandle,
  nearestEnemyWithin,
  dealDamageTo,
}: StatusApplyArgs): void {
  const arcTarget = nearestEnemyWithin(targetHandle, SHOCK_ARC_RANGE_M);
  if (arcTarget === null) return;
  dealDamageTo(arcTarget, SHOCK_ARC_DAMAGE_FRACTION * instance.sourceDamage, "Lightning", false);
}

/** The `Shock` descriptor (`R-8.3`, `R-8.4`, `R-8.7`). */
export const ShockEffect: StatusEffectDef = {
  kind: "Shock",
  element: "Lightning",
  stackModel: "independent",
  maxStacks: SHOCK_MAX_STACKS,
  baseDurationTicks: SHOCK_DURATION_TICKS,
  tickIntervalTicks: null,
  tickFraction: 0,
  defaultMagnitude: 0,
  cleanseable: true,
  stackInto: shockStackInto,
  onApply: shockOnApply,
};
