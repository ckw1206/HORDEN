/**
 * `sim/combat/status-effects/freeze` — the `Freeze` effect module (`R-8.3`,
 * `R-8.4`, `R-8.6`; `10` §7.6 recipe step 1).
 *
 * Freeze is **refresh** with `FREEZE_MAX_STACKS = 1` (`R-8.3`): the target cannot
 * move or act for its duration. `R-8.4`'s row is the immunity branch: an incoming
 * Freeze on a **Freeze-immune** target applies **Slow** instead (`R-8.6`) and
 * emits no Freeze; otherwise the duration is refreshed.
 *
 * The immunity *flag* is the container's (`R-8.6`: "a flag, not a status
 * instance"): this module sets it via `onExpire` and reads it via the
 * `freezeImmune` argument of `stackInto`.
 */

import type { StatusEffectDef, StatusStackArgs, StatusExpireArgs } from "./def";

/** `R-8.3` — Freeze's max stacks. */
export const FREEZE_MAX_STACKS = 1;
/** `R-8.3` — Freeze's base duration, 1.5 s at 60 ticks/s. */
export const FREEZE_DURATION_TICKS = 90;

/**
 * `R-8.4` (Freeze): if the target is Freeze-immune, apply Slow instead (`R-8.6`)
 * and add no Freeze; else refresh the duration.
 */
function freezeStackInto({ existing, incoming, freezeImmune, applyAs }: StatusStackArgs): void {
  if (freezeImmune) {
    // R-8.6: incoming Freeze while immune becomes a Slow at the default
    // magnitude and Slow's base duration; no Freeze instance is created.
    applyAs("Slow");
    return;
  }
  const current = existing[0];
  if (current === undefined) {
    existing.push(incoming);
    return;
  }
  current.remainingTicks = incoming.remainingTicks;
  current.sourceHandle = incoming.sourceHandle;
  current.sourceDamage = incoming.sourceDamage;
  current.contagion = incoming.contagion;
}

/** `R-8.6`: a Freeze expiry grants the Freeze-Immunity flag on the target. */
function freezeOnExpire({ onFreezeExpired }: StatusExpireArgs): void {
  onFreezeExpired();
}

/** The `Freeze` descriptor (`R-8.3`, `R-8.4`, `R-8.6`). */
export const FreezeEffect: StatusEffectDef = {
  kind: "Freeze",
  element: "Water",
  stackModel: "refresh",
  maxStacks: FREEZE_MAX_STACKS,
  baseDurationTicks: FREEZE_DURATION_TICKS,
  tickIntervalTicks: null,
  tickFraction: 0,
  defaultMagnitude: 0,
  cleanseable: false,
  stackInto: freezeStackInto,
  onExpire: freezeOnExpire,
};
