/**
 * `content/events` — the round-event catalogue barrel (`11` §5.21, `10` §8 R19, L1).
 *
 * Adding an event is one record file plus one line in {@link ROUND_EVENT_SOURCES}.
 * The catalogue is validated at module load (`AGENTS.md` §4), so a malformed record
 * fails here, naming its file, field and rule, before the sim reads it.
 *
 * `ROUND_EVENT_DEFS` is in ascending event id: the R-19.5 draw walks the eligible
 * events in that order, and listing them so makes the order a property of the data.
 */

import type { RoundEventDef, RoundEventId } from "@/content/keys";
import { blessingAura } from "./blessing-aura";
import { demonSurge } from "./demon-surge";
import { starFall } from "./star-fall";
import { treasureImp } from "./treasure-imp";
import { assertValidRoundEventCatalog, type RoundEventSource } from "./validate";

export type { RoundEventContentIssue, RoundEventSource } from "./validate";
export {
  assertValidRoundEventCatalog,
  validateRoundEvent,
  validateRoundEventCatalog,
} from "./validate";
export { blessingAura, demonSurge, starFall, treasureImp };

/** The authored records with their files, ascending by event id. */
export const ROUND_EVENT_SOURCES: readonly RoundEventSource[] = [
  { file: "content/events/blessing-aura.ts", def: blessingAura },
  { file: "content/events/demon-surge.ts", def: demonSurge },
  { file: "content/events/star-fall.ts", def: starFall },
  { file: "content/events/treasure-imp.ts", def: treasureImp },
];

assertValidRoundEventCatalog(ROUND_EVENT_SOURCES);

/** The round-event registry, ascending by event id (R-19.5). */
export const ROUND_EVENT_DEFS: readonly RoundEventDef[] = ROUND_EVENT_SOURCES.map(
  (source) => source.def,
);

/** The record for `id`, or `undefined`. A linear scan: no `Map` order is consulted. */
export function roundEventDefById(id: RoundEventId): RoundEventDef | undefined {
  for (let i = 0; i < ROUND_EVENT_DEFS.length; i += 1) {
    const def = ROUND_EVENT_DEFS[i] as RoundEventDef;
    if (def.id === id) return def;
  }
  return undefined;
}

export type { ImpBoonDef, ImpBoonEntry } from "./imp-boons";
export { IMP_BOONS, impBoonById, impBoonForDraw, validateImpBoons } from "./imp-boons";
