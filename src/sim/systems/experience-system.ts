/**
 * `sim/systems/experience-system` — the registered `ExperienceSystem`
 * (`02` §5.3 row 12, §5.4; `05` §2). One `SystemDef` that performs the per-tick
 * XP path: magnet pull, orb collection and the XP award that crosses thresholds
 * and queues a level-up (`R-9.2`, `R-9.4`, `R-9.5`, `R-9.8`).
 *
 * **Why this file exists.** Before it, the only XP entry point,
 * `stepOrbCollection` (`sim/progression/run-progression`), had **no production
 * caller** — it appeared only in its own definition and the barrel export — so a
 * real run never earned XP, never queued a level-up and never generated an offer.
 * M3's gate held only in tests that hand-injected the award. This system is the
 * missing caller: the production tick now reaches `stepOrbCollection`, which
 * calls `awardXp` (whose threshold loop queues the level-up) and emits
 * `XpAwarded` (`02` §8.2).
 *
 * **The award and the threshold loop are not re-derived here.** `05` §2.5 and
 * `R-9.5`–`R-9.7` live in `awardXp`; this system steps collection and nothing
 * else. A change to the XP rule is a change in one place.
 *
 * **Order.** `02` §5.3 numbers it 12 — after `StatusEffectSystem` (row 11,
 * order 1100) and before the level-up row. `ORDER_GAP = 100` would put it at
 * 1200, but `LevelUpSystem` already holds 1150, so this sits at **1125**, between
 * status (1100) and the level-up observer (1150): the tick's XP is awarded before
 * the level-up FSM observes the crossed threshold (`02` §5.3's ordering rationale
 * — effects resolve after their causes within the tick).
 *
 * **Phase.** `02` §5.4 gives `ExperienceSystem` `RUN_ACTIVE` only. During
 * `LEVEL_UP` gameplay freezes (`R-14.4`); the offered screen is the level-up
 * FSM's, not this one's.
 *
 * **Pickup radius.** `R-9.2`'s effective radius reads `Σ pickupRadiusPct`, which
 * `05` §5.4 derives from the run's in-run modifiers; {@link derivedStatBlock}
 * assembles it (`R-15.8`'s creature base is outstanding, so the base is empty —
 * stated, not invented).
 *
 * Determinism (`AGENTS.md` §4): no wall clock, no randomness here; orbs are
 * visited in ascending list index inside `stepOrbCollection` (`R-2.11`). The
 * stat block is assembled on the collection path, off the render loop.
 */

import { TICKS_PER_SECOND } from "@/core/time";
import type { Sim } from "../bootstrap";
import { phaseMask, type SystemDef } from "./system-def";
import { ensureProgression } from "../progression/world-progression";
import { stepOrbCollection } from "../progression/run-progression";
import { derivedStatBlock, runHealingEffectiveness } from "../progression/derived-stats";
import { healPlayer } from "../player";
import { enemySolidsFor } from "../world";
import { requireRegion } from "@/content/maps";
import { type RegionDef } from "@/content/maps/verdant_wilds";

/** One fixed step, in seconds (`02` §3.1: the timestep is `1 / TICKS_PER_SECOND`). */
const DT_SECONDS = 1 / TICKS_PER_SECOND;

/**
 * The `ExperienceSystem` descriptor (`02` §5.1/§5.3 row 12). Its `run` steps one
 * tick of orb collection for the run, reading the effective pickup radius from
 * the run's derived stats and emitting through the sim's event sink.
 */
export const ExperienceSystem: SystemDef = {
  id: "ExperienceSystem",
  order: 1125,
  phaseMask: phaseMask("RUN_ACTIVE"), // 02 §5.4
  needsRender: false,
  run(sim: Sim): void {
    const run = ensureProgression(sim.world);
    // No orbs, no work — the early return skips the stat-block assembly below on
    // the ticks that have nothing to move or collect (`AGENTS.md` §4). The
    // assembly itself allocates nothing on the hot path: `recomputeStatBlock`
    // folds the run's modifier list in place (the list is kept in ascending
    // `id` order at insertion, R-16.4) and allocates only the `StatBlock`
    // literal it returns. It is reached per tick only when an orb exists.
    if (run.orbs.length === 0) return;
    const pickupRadiusPct = derivedStatBlock(run).pickupRadiusPct;
    // R-1.19: a fleeing orb stays inside the region's bounds and stops at its obstacles. The
    // region is looked up only under a flee challenge; without one the magnet path runs.
    const region =
      run.challenge.orbFleeSpeedMps > 0
        ? requireRegion(sim.world.stage.regionId as RegionDef["id"])
        : null;
    const healed = stepOrbCollection(
      run,
      pickupRadiusPct,
      DT_SECONDS,
      (event) => sim.events.emit(event),
      region?.bounds,
      region === null ? undefined : enemySolidsFor(region),
    );
    // `R-9.3`/`R-7.10`: a collected heal globe restores HP, scaled by `healingEffectiveness`.
    if (healed > 0) healPlayer(sim.world, healed, runHealingEffectiveness(run));
  },
};
