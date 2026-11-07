/**
 * `content/registry/creatures` — the creature content store and its production registry
 * wiring (`11` §6.1, L1). Mirrors `./abilities`: the generic `ContentRegistry` is keyed by a
 * plain `string` collection kind, and this module binds the `"creature"` kind to the
 * authored catalogue so a consumer resolves a `CharacterDef` by id through the read-only
 * seam the sim receives (`02` §2.3).
 *
 * **Adding a creature does not touch this file.** The store keys the catalogue by each
 * record's own `id`, so a new record is picked up by the catalogue list alone.
 */

import type { CharacterDef } from "@/content/creatures";
import { CHARACTER_DEFS, charactersById } from "@/content/creatures";
import type { ContentStore } from "./registry";

/** The collection kind the creature store answers to (`11` §6.1's map keys). */
export const CREATURE_STORE_KIND = "creature";

/** A `ContentStore<CharacterDef>` over the authored catalogue, looked up by keyed `Map`. */
export function createCreatureStore(
  defs: readonly CharacterDef[] = CHARACTER_DEFS,
): ContentStore<CharacterDef> {
  const byId = charactersById(defs);
  return {
    kind: CREATURE_STORE_KIND,
    get(id: string): CharacterDef | undefined {
      return byId.get(id);
    },
  };
}
