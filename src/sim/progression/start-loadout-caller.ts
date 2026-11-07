/**
 * `sim/progression/start-loadout-caller` — the production caller for
 * `startRunLoadout` (`R-5.2`).
 *
 * **`R-5.2`:** *"A run begins with the creature's starting ability at level 1 and
 * its passive trait active. The ultimate is available from run start with
 * cooldown ready."*
 *
 * The creature record (`R-15.8`, `content/creatures`) is the one definition of which
 * ability and ultimate a creature starts with; {@link CREATURE_LOADOUT} is that
 * record's ability ids resolved against the ability catalogue, never a second
 * declaration. A record with a `null` passive grants none (`R-15.8`'s amendment).
 *
 * Imports are downward and terminate at barrels (`IA-1`): `content` and `sim`
 * only, both through their `index.ts`.
 */

import type { AbilityDef } from "@/content/abilities";
import { ABILITY_DEFS, abilityDefsById } from "@/content/abilities";
import { CHARACTER_DEFS, type CharacterDef } from "@/content/creatures";
// The **leaf**, not `@/sim/abilities`' barrel: the barrel re-exports
// `./ability-system`, which imports `Sim` from `sim/bootstrap`, closing
// `bootstrap → start-loadout-caller → sim/abilities → ability-system → bootstrap`
// (measured as `no-circular` errors). `AbilitySlots` is declared in the `slots`
// leaf, so this is also the narrower, correct edge.
import type { AbilitySlots } from "@/sim/abilities/slots";
import { startRunLoadout, type LoadoutWorldSlice } from "./loadout";

/** A creature record's starting ability and ultimate, resolved to ability records. */
export interface CreatureLoadoutRow {
  readonly creatureId: string;
  readonly record: CharacterDef;
  readonly starting: AbilityDef;
  readonly ultimate: AbilityDef;
}

/**
 * Resolve each creature record's ability ids, in record declaration order (a literal
 * array, never a `Map`, so nothing depends on key order, `R-16.4`). A record naming an
 * ability the catalogue lacks is left out; {@link loadoutAbilitiesAreLoaded} reports it.
 */
function resolveLoadouts(): readonly CreatureLoadoutRow[] {
  const byId = abilityDefsById(ABILITY_DEFS);
  const rows: CreatureLoadoutRow[] = [];
  for (const record of CHARACTER_DEFS) {
    const starting = byId.get(record.startingAbilityId);
    const ultimate = byId.get(record.ultimateId);
    if (starting === undefined || ultimate === undefined) continue;
    rows.push({ creatureId: record.id, record, starting, ultimate });
  }
  return rows;
}

/** The creature records' loadouts (`04` §3.1, §3.2), in record declaration order. */
export const CREATURE_LOADOUT: readonly CreatureLoadoutRow[] = resolveLoadouts();

/** The creatures this build can start a run as, in declaration order. */
export const START_CREATURE_IDS: readonly string[] = CHARACTER_DEFS.map((r) => r.id);

/** The loadout row for `creatureId`, or `undefined` when the id is unknown. */
export function findCreatureLoadout(creatureId: string): CreatureLoadoutRow | undefined {
  // Linear scan of a 3-row array in declaration order: no `Map`, no key-order
  // dependence (`R-16.4`), and it runs once per run rather than per tick.
  for (const row of CREATURE_LOADOUT) {
    if (row.creatureId === creatureId) return row;
  }
  return undefined;
}

/** Why a creature cannot start a run, or `"ok"` (`R-15.7`). */
export type CreatureChoice = "ok" | "unknown" | "locked";

/**
 * `R-15.7` — whether a run may start as `creatureId`: it must name a record, and when the
 * profile's owned list is supplied it must contain the id. `ownedCreatureIds` omitted
 * means no profile gate (a headless run).
 */
export function checkCreatureChoice(
  creatureId: string,
  ownedCreatureIds?: readonly string[],
): CreatureChoice {
  if (findCreatureLoadout(creatureId) === undefined) return "unknown";
  if (ownedCreatureIds !== undefined && !ownedCreatureIds.includes(creatureId)) return "locked";
  return "ok";
}

/**
 * Resolve and publish the run's starting loadout (`R-5.2`, `R-5.17`).
 *
 * Returns the published slots, or `null` — publishing nothing — when
 * `creatureId` names no creature record, or names one the supplied `ownedCreatureIds`
 * does not contain (`R-15.7`). Returning `null` rather than falling
 * back to another creature's kit is deliberate: silently starting an
 * unrecognised creature on someone else's abilities is fake functionality
 * (`AGENTS.md` §5), whereas a reported miss is diagnosable. `R-18.3`'s
 * "skip and continue" is a placement rule and does not apply here.
 *
 * The passive is `null`: every MVP record has a null passive trait id (`R-15.8`'s
 * amendment), so `R-5.2`'s "passive trait active" clause applies to none of them.
 */
export function publishStartingLoadout(
  world: LoadoutWorldSlice,
  creatureId: string,
  ownedCreatureIds?: readonly string[],
): AbilitySlots | null {
  if (checkCreatureChoice(creatureId, ownedCreatureIds) !== "ok") return null;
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
  for (const record of CHARACTER_DEFS) {
    if (!byId.has(record.startingAbilityId)) return false;
    if (!byId.has(record.ultimateId)) return false;
  }
  return true;
}
