/**
 * `sim/progression/start-loadout-caller` — the production caller for
 * `startRunLoadout` (`R-5.2`), which before this had none outside
 * `tests/unit/build/**` (measured: its only callers were `run-loadout.test.ts`
 * and `level-up-system.test.ts`). M3's open gate condition 1 was exactly that
 * absence, and `15-roadmap.md:845` assigns the fix to M4.
 *
 * **`R-5.2`:** *"A run begins with the creature's starting ability at level 1 and
 * its passive trait active. The ultimate is available from run start with
 * cooldown ready."*
 *
 * **What this resolves, and what it deliberately does not.**
 * `startRunLoadout` takes `AbilityDef`s directly and has **no dependency on the
 * `R-15.8` creature records** — verified by reading its signature and its single
 * content import. `04` §11B's creature data records are outstanding and
 * `src/content/creature` does not exist. So this caller resolves the starting
 * ability and ultimate from the ability catalogue, where they already live and
 * are already annotated with their owning creature (`04` §3.1, §3.2).
 *
 * **Still outstanding, stated plainly:** the creature *record* — the thing that
 * says which of the three creatures a run is, and carries the passive trait —
 * does not exist. The pairing below is therefore declared here, keyed by
 * `RunConfig.creatureId`. That is the smallest reversible option (`AGENTS.md`
 * §8): when the `R-15.8` record lands it supplies `startingAbilityId` /
 * `ultimateId` already resolved, and **this table is deleted, not migrated**.
 * It is not a rival declaration of creature data — it holds **no numbers**, only
 * ids that the ability records themselves already declare.
 *
 * Imports are downward and terminate at barrels (`IA-1`): `content` and `sim`
 * only, both through their `index.ts`.
 */

import type { AbilityDef } from "@/content/abilities";
import {
  ABILITY_DEFS,
  abilityDefsById,
  brambleSweep,
  bulwarkTide,
  cinderBolt,
  pyreCataclysm,
  tideLance,
  verdantMaw,
} from "@/content/abilities";
// The **leaf**, not `@/sim/abilities`' barrel: the barrel re-exports
// `./ability-system`, which imports `Sim` from `sim/bootstrap`, closing
// `bootstrap → start-loadout-caller → sim/abilities → ability-system → bootstrap`
// (measured as `no-circular` errors). `AbilitySlots` is declared in the `slots`
// leaf, so this is also the narrower, correct edge.
import type { AbilitySlots } from "@/sim/abilities/slots";
import { startRunLoadout, type LoadoutWorldSlice } from "./loadout";

/**
 * The `04` §3.1 / §3.2 creature → (starting ability, ultimate) pairing.
 *
 * The ids are the ability records' own; the *pairing* is `04` §3.1 #1–#3 for the
 * starting abilities and §3.2 for the ultimates. No stat, cost or cooldown is
 * repeated here — those stay in the ability records, which own them.
 */
export interface CreatureLoadoutRow {
  readonly creatureId: string;
  readonly starting: AbilityDef;
  readonly ultimate: AbilityDef;
}

/**
 * `04` §3.1 #1–#3 with §3.2's ultimates, in declaration order. A literal array
 * rather than a `Map` so nothing depends on key order (`R-16.4`).
 */
export const CREATURE_LOADOUT: readonly CreatureLoadoutRow[] = [
  // `04` §3.1 #1 (Emberling starting) + §3.2 (Emberling ultimate).
  { creatureId: "emberling", starting: cinderBolt, ultimate: pyreCataclysm },
  // `04` §3.1 #2 (Aquafin starting) + §3.2 (Aquafin ultimate).
  { creatureId: "aquafin", starting: tideLance, ultimate: bulwarkTide },
  // `04` §3.1 #3 (Thornback starting) + §3.2 (Thornback ultimate).
  { creatureId: "thornback", starting: brambleSweep, ultimate: verdantMaw },
];

/** The creatures this build can start a run as, in declaration order. */
export const START_CREATURE_IDS: readonly string[] = CREATURE_LOADOUT.map((r) => r.creatureId);

/** The `04` §3.1 row for `creatureId`, or `undefined` when the id is unknown. */
export function findCreatureLoadout(creatureId: string): CreatureLoadoutRow | undefined {
  // Linear scan of a 3-row literal in declaration order: no `Map`, no key-order
  // dependence (`R-16.4`), and it runs once per run rather than per tick.
  for (const row of CREATURE_LOADOUT) {
    if (row.creatureId === creatureId) return row;
  }
  return undefined;
}

/**
 * Resolve and publish the run's starting loadout (`R-5.2`, `R-5.17`).
 *
 * Returns the published slots, or `null` — publishing nothing — when
 * `creatureId` names no known creature. Returning `null` rather than falling
 * back to another creature's kit is deliberate: silently starting an
 * unrecognised creature on someone else's abilities is fake functionality
 * (`AGENTS.md` §5), whereas a reported miss is diagnosable. `R-18.3`'s
 * "skip and continue" is a placement rule and does not apply here.
 *
 * The optional passive is `null`: MVP declares no per-creature passive records
 * yet (`R-15.8` is outstanding), so `R-5.2`'s "passive trait active" clause is
 * carried by the record that does not exist. Passing `null` states that rather
 * than inventing a passive.
 */
export function publishStartingLoadout(
  world: LoadoutWorldSlice,
  creatureId: string,
): AbilitySlots | null {
  const row = findCreatureLoadout(creatureId);
  if (row === undefined) return null;
  return startRunLoadout(world, row.starting, row.ultimate, null);
}

/**
 * Whether every ability this table references is present in the loaded
 * catalogue. Load-time validation must not start a run against a catalogue
 * missing the kit this table names — reported through this predicate rather
 * than tolerated silently (`AGENTS.md` §4, "data is validated at load").
 */
export function loadoutAbilitiesAreLoaded(): boolean {
  const byId = abilityDefsById(ABILITY_DEFS);
  for (const row of CREATURE_LOADOUT) {
    if (!byId.has(row.starting.id)) return false;
    if (!byId.has(row.ultimate.id)) return false;
  }
  return true;
}
