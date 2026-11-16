/**
 * `sim/combat/status-effects/slow` — the `Slow` effect module (`R-8.3`, `R-8.4`,
 * `R-8.8`; `10` §7.6 recipe step 1).
 *
 * Slow is **strongest-wins, refresh** with `SLOW_MAX_STACKS = 1` (`R-8.3`).
 * `R-8.4`: a new application whose magnitude is **greater** than the current one
 * replaces the magnitude; otherwise the stronger magnitude is kept and only
 * `remainingTicks` is refreshed to base. Both directions are implemented here —
 * a rule with only the "replace" half is not the rule.
 *
 * Slow deals no periodic damage (`R-8.5`) and its only gameplay effect is the
 * movement-speed multiplier `(1 − slowMagnitude)` (`R-8.3`), which the movement
 * system reads via `slowMagnitude()`; `R-8.8` states it never touches attack
 * intervals or cooldowns, so no such code exists here.
 */

import type { StatusEffectDef, StatusStackArgs } from "./def";

/** `R-8.3` — `SLOW_DEFAULT_MAGNITUDE = 0.30`. */
export const SLOW_DEFAULT_MAGNITUDE = 0.3;
/** `R-8.3` — Slow's base duration, 3.0 s at 60 ticks/s. */
export const SLOW_DURATION_TICKS = 180;

/**
 * `R-8.4` (Slow): one instance at most. A stronger magnitude replaces the
 * magnitude; a weaker-or-equal one keeps the magnitude and refreshes
 * `remainingTicks` to base (`R-8.3`'s 3.0 s).
 */
function slowStackInto({ existing, incoming }: StatusStackArgs): void {
  const current = existing[0];
  if (current === undefined) {
    existing.push(incoming);
    return;
  }
  if (incoming.magnitude > current.magnitude) {
    current.magnitude = incoming.magnitude;
  }
  // Either branch refreshes the duration to base (R-8.4 "refresh remainingTicks
  // to base"); the magnitude is the only field the strength comparison gates.
  current.remainingTicks = incoming.remainingTicks;
  current.sourceHandle = incoming.sourceHandle;
  current.sourceDamage = incoming.sourceDamage;
  current.contagion = incoming.contagion;
}

/** The `Slow` descriptor (`R-8.3`, `R-8.4`, `R-8.8`). */
export const SlowEffect: StatusEffectDef = {
  kind: "Slow",
  element: null,
  stackModel: "strongest-wins",
  maxStacks: 1,
  baseDurationTicks: SLOW_DURATION_TICKS,
  tickIntervalTicks: null,
  tickFraction: 0,
  defaultMagnitude: SLOW_DEFAULT_MAGNITUDE,
  cleanseable: true,
  stackInto: slowStackInto,
};
