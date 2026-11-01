/**
 * `sim/progression/world-progression` — the run's progression state accessor.
 *
 * **Where it lives (task 48).** `RunProgression` is a row on `World`
 * (`world.progression`, `02` §2.2), not a side-channel: the `R-16.5` state hash
 * reads it directly, so there is no argument a caller can forget. T45 held it in
 * a per-world `WeakMap` as a stopgap while `sim/bootstrap` was outside that
 * task's write scope; a `WeakMap` is exactly the side-channel the hash cannot
 * see, so it is gone.
 *
 * Layer: L2 (`sim`), importing its sibling `sim/bootstrap` type only.
 */

import type { World } from "../bootstrap";
import type { RunProgression } from "./run-progression";

/**
 * The run's progression state for `world`. A `World` always carries one (built
 * at `createSim`), so this never returns `null` — the accessor is kept so the
 * `LevelUpSystem` and the award path reach the row through one named seam rather
 * than the raw member.
 */
export function progressionFor(world: World): RunProgression {
  return world.progression;
}

/**
 * The run's progression state for `world` (`R-9.x` run start: level 1, nothing
 * banked). The row is constructed by `bootstrapSim`, so this is the same object
 * for the world's life; kept as the named accessor the award path and the
 * `LevelUpSystem` call.
 */
export function ensureProgression(world: World): RunProgression {
  return world.progression;
}
