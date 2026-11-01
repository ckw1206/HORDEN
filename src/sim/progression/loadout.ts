/**
 * `sim/progression/loadout` — the run-start loadout wiring (`R-5.2`).
 *
 * **Why this exists.** M3 T42 built the ability firing path but reported honestly
 * that the `AbilitySystem` saw no slots in production: the firing path was
 * complete but unreachable. This module is the reachability seam. It builds the
 * run's starting loadout from the creature's starting ability and ultimate
 * (`R-5.2`) and publishes it to the firing path through `setAbilitySlots`
 * (`sim/abilities`), which is the run-start/apply path.
 *
 * **The binding is taken as arguments, not looked up here.** Which abilities a
 * creature starts with is the creature record's job (`R-15.8`); the MVP creature
 * records binding starting ability + ultimate + passive do **not exist yet**
 * (`04` §11B lists them as outstanding), and `content/creature` is outside this
 * task's write scope. Rather than invent a creature→ability table in sim — which
 * would be the concrete-id-in-sim-source defect `R-10.14` forbids and the fake
 * content `AGENTS.md` §5 forbids — this function takes the defs and the
 * composition root (or a later task's creature loader) supplies them. Raised as
 * a concern in the task report; see also the run-start gap it leaves.
 *
 * Layer: L2 (`sim`), importing `content` and `sim/abilities` downward only.
 */

import type { AbilityDef } from "@/content/abilities";
import type { World } from "../bootstrap";
import { createStartingLoadout, setAbilitySlots, type AbilitySlots } from "../abilities";

/**
 * `R-5.2` — build and publish the run's starting loadout: the creature's starting
 * ability in active slot 0 (`R-5.1`), its ultimate in the ultimate slot, and its
 * passive trait in the passive slot, all with cooldowns ready (`R-5.17`). Returns
 * the published {@link AbilitySlots} so a caller (a test, the composition root)
 * can inspect it.
 *
 * Calling it twice replaces the published slots — it is the run-start operation,
 * not an apply path; the apply paths (`R-10.9`, `R-10.12`) mutate the published
 * slots in place.
 */
export function startRunLoadout(
  world: World,
  startingDef: AbilityDef,
  ultimateDef: AbilityDef | null = null,
  passiveDef: AbilityDef | null = null,
): AbilitySlots {
  const slots = createStartingLoadout(startingDef, ultimateDef, passiveDef);
  setAbilitySlots(world, slots);
  return slots;
}
