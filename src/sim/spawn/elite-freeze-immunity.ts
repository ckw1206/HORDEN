/**
 * `sim/spawn/elite-freeze-immunity` — `R-11.18`'s elite Freeze-Immunity window,
 * derived from an `Enemy` row's `archetypeId` code (`R-8.6`).
 *
 * The code is hashed (`02` §7.4.1's `Enemy` row) and fixed for the entity's life,
 * so the window is a pure function of hashed state: a reader that needs it calls
 * this with the code rather than keeping a copy of its own. It is the single
 * derivation of the value; the spawn drain and any `R-8.6` read site call it.
 *
 * A leaf: it imports `core` and `sim/combat/elite-codes` only, so a caller in
 * `sim/combat` can import it without an `IR-8` cycle.
 */

import { secondsToTicks } from "@/core/time";
import { eliteDefForArchetypeCode } from "@/sim/combat/elite-codes";

/**
 * The Freeze-Immunity window in ticks for the enemy whose `archetypeId` is
 * `code`: the elite's `freezeImmunityS` (`FREEZE_IMMUNITY_ELITE_S`, `R-11.18`) for
 * an elite code, or `undefined` for a plain enemy, which keeps `R-8.6`'s default.
 */
export function eliteFreezeImmunityTicks(code: number): number | undefined {
  const elite = eliteDefForArchetypeCode(code);
  return elite === undefined ? undefined : secondsToTicks(elite.freezeImmunityS);
}
