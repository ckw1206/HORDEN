/**
 * `tests/harness/level-up-responder` — a stand-in for the level-up UI, which the
 * sim does not have yet.
 *
 * A run that crosses an `R-9.7` threshold enters `LEVEL_UP` and waits in
 * `LU_PRESENT` for a selection (`R-9.8`). In the game the level-up overlay
 * delivers one through `deliverLevelUpSelection`; with no overlay a headless run
 * would wait there forever. {@link answerOpenLevelUp} answers an open screen
 * through that same entrypoint, always with `R-9.10`'s skip: one fixed choice,
 * no randomness, and no upgrade applied, so a driven run's combat stays the
 * starting kit's.
 *
 * A test opts in, either through `makeSim`'s `answerLevelUps` option or by
 * calling this function from a replay script.
 */

import type { Sim } from "@/sim";
import { deliverLevelUpSelection, type LevelUpSelection } from "@/sim/progression";

/** The responder's one choice: `R-9.10`'s skip. */
const SKIP: LevelUpSelection = Object.freeze({ kind: "skip" });

/**
 * Answer the run's level-up screen with a skip if one is open (`LU_PRESENT`).
 * Returns whether it answered. `deliverLevelUpSelection` ignores any other
 * state, so a call with no open screen changes nothing.
 */
export function answerOpenLevelUp(sim: Sim): boolean {
  const run = sim.world.progression;
  if (run.levelUpState !== "LU_PRESENT") return false;
  deliverLevelUpSelection(run, SKIP);
  return true;
}
