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
// The **leaf**, not `../abilities`' barrel. The barrel re-exports
// `./ability-system`, which imports `Sim` from `sim/bootstrap`; importing it here
// would close `bootstrap → start-loadout-caller → loadout → sim/abilities →
// ability-system → bootstrap` — measured as `no-circular` errors before this
// leaf import was used. `slots.ts` is the leaf that owns `AbilitySlots` and the
// two row accessors, so it is also the correct home for the dependency.
import {
  createStartingLoadout,
  setAbilitySlots,
  type AbilitySlots,
  type AbilitySlotsWorldSlice,
} from "../abilities/slots";

/**
 * The structural slice of `World` this module needs: the one row `R-5.2`'s
 * publication writes. Aliased to the leaf's own declaration rather than
 * re-declared, so the row's shape has **one** home (`AGENTS.md` §1) and a
 * widening of the row cannot leave two copies to drift.
 *
 * **Why a slice at all, rather than importing `World`.** `task-15` Seam 4 gives
 * this module a production caller in `bootstrapSim`, so a
 * `sim/progression → sim/bootstrap` edge closes a real `no-circular` violation —
 * `dependency-cruiser` reported it at exactly this pair
 * (`bootstrap → start-loadout-caller → loadout → bootstrap`), and with
 * `tsPreCompilationDeps` on, `import type` does **not** exempt it. The device is
 * the one `sim/player/player-entity.ts`'s `PlayerWorldSlice` and
 * `sim/session/run-termination`'s `RunWorld` already use, so it is established
 * rather than invented. `World` satisfies the slice structurally, so `bootstrap`
 * passes its own object with no cast.
 */
export type LoadoutWorldSlice = AbilitySlotsWorldSlice;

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
  world: LoadoutWorldSlice,
  startingDef: AbilityDef,
  ultimateDef: AbilityDef | null = null,
  passiveDef: AbilityDef | null = null,
): AbilitySlots {
  const slots = createStartingLoadout(startingDef, ultimateDef, passiveDef);
  setAbilitySlots(world, slots);
  return slots;
}
