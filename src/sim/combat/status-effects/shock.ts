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

import type { EntityHandle } from "@/core/ids";
import type { CandidateBuffer } from "../../spatial";
import { RANGE_EPSILON_M } from "../targeting";
import type { StatusEffectDef, StatusStackArgs, StatusApplyArgs } from "./def";

/** `R-8.3` — Shock's max stacks. */
export const SHOCK_MAX_STACKS = 3;
/** `R-8.3` — Shock's base duration, 3.0 s at 60 ticks/s. */
export const SHOCK_DURATION_TICKS = 180;
/**
 * `R-8.3` — a shocked (paralysed, 麻痺) enemy acts at this fraction of its normal rate: it moves at
 * this fraction of its speed and its attack wind-up, recovery and cooldown timers advance on this
 * fraction of ticks. Bosses keep their own rules (`R-12.1`).
 */
export const SHOCK_PARALYSIS_ACTION_RATE = 0.7;
/** The timers advance on `SHOCK_PARALYSIS_TICKS_ON` of every `SHOCK_PARALYSIS_TICKS_PERIOD` ticks (7 of 10 = 0.7). */
export const SHOCK_PARALYSIS_TICKS_ON = 7;
export const SHOCK_PARALYSIS_TICKS_PERIOD = 10;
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

/** The `R-2.10` grid query the arc reads; `SpatialHashGrid` satisfies it. */
export interface ShockArcGrid {
  queryRadius(x: number, z: number, radius: number, out: CandidateBuffer): CandidateBuffer;
}

/**
 * `R-8.3` — the Shock arc's target: the nearest eligible entity to `(x, z)`
 * within `range` metres (the arc passes `SHOCK_ARC_RANGE_M`), other than
 * `shocked` itself, or `null`.
 *
 * - Candidates come from one `R-2.10` radius query, ascending by entity index
 *   (`R-2.11`). The query radius carries `RANGE_EPSILON_M` (`R-5.7`: *"added to
 *   every range check"*).
 * - Distance is squared XZ distance; no `sqrt` or other transcendental decides
 *   the pick (`R-16.6`).
 * - Ties go to the lowest entity index (`R-2.11`): the scan is ascending and only
 *   a strictly nearer candidate replaces the current best.
 * - No RNG is drawn, nothing is sorted, and no `Map`/`Set` is iterated.
 *
 * Allocates nothing: `buffer` is the caller's reusable `CandidateBuffer`.
 * `isEligible` is the caller's faction and liveness test.
 */
export function selectShockArcTarget(
  grid: ShockArcGrid,
  buffer: CandidateBuffer,
  x: number,
  z: number,
  range: number,
  shocked: EntityHandle,
  isEligible: (handle: EntityHandle) => boolean,
): EntityHandle | null {
  grid.queryRadius(x, z, range + RANGE_EPSILON_M, buffer);
  let best: EntityHandle | null = null;
  let bestD2 = 0;
  for (let i = 0; i < buffer.length; i += 1) {
    const entry = buffer.entries[i]!;
    if (entry.handle === shocked) continue;
    if (!isEligible(entry.handle)) continue;
    const dx = entry.x - x;
    const dz = entry.z - z;
    const d2 = dx * dx + dz * dz;
    if (best === null || d2 < bestD2) {
      best = entry.handle;
      bestD2 = d2;
    }
  }
  return best;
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
