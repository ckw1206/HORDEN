/**
 * `sim/progression/derived-stats` — the run's derived-stat read for the display
 * rules that consume a single stat, `05` §5.4's recalculation checklist, in its
 * minimal in-run form.
 *
 * `05` §5.4 lists the derived stats `recomputeDerivedStats(world)` must cache and
 * names two this milestone consumes:
 *
 * - `pickupRadius` / magnet radius ← `pickupRadius%` upgrades, consumed by orb
 *   detection (`R-9.2`, `R-9.4`) — read by `ExperienceSystem`.
 * - `fortune` ← the fortune stat (default 0), consumed by the rarity weights
 *   (`R-10.4`) — read when an offer screen is built.
 *
 * **The base is empty and that is deliberate.** `05` §5.3 step 1 supplies the
 * base from the creature record (`R-15.8`); that record type does not exist yet
 * (`04` §11B lists it outstanding), so this helper folds over an empty base and
 * the in-run modifier list only. `R-15.8`'s creature base is therefore absent,
 * not invented (`AGENTS.md` §5). When the creature base lands, it is passed here;
 * no caller changes.
 *
 * Determinism (`AGENTS.md` §4): `recomputeStatBlock` folds modifiers in
 * ascending `id` order over the run's array — no `Map`/`Set`, no key order, no
 * copy and no sort (the list is already ascending by construction, R-16.4). The
 * only allocation is the returned `StatBlock` literal. This is reached per tick
 * by `ExperienceSystem` while an orb exists (the collection step reads the
 * effective pickup radius), so it must stay allocation-free apart from that
 * block.
 *
 * Layer: L2 (`sim`), importing `sim/combat` (`recomputeStatBlock`, `StatBase`)
 * downward only.
 */

import { recomputeStatBlock, type StatBase, type StatBlock } from "@/sim/combat";
import type { RunProgression } from "./run-progression";

/**
 * The empty creature base (`R-15.8` not yet landed). A named constant rather
 * than an inline literal so the one place the base would be supplied is obvious
 * when the creature record arrives.
 */
const EMPTY_BASE: StatBase = Object.freeze({});

/**
 * Assemble the run's `StatBlock` from its in-run modifier list (`05` §5.4),
 * folding over the empty base (`R-15.8` outstanding). Pure in
 * `(EMPTY_BASE, run.modifiers)`, so two runs with the same applied upgrades read
 * the same block (`R-6.10`).
 */
export function derivedStatBlock(run: RunProgression): StatBlock {
  return recomputeStatBlock(EMPTY_BASE, run.modifiers);
}
