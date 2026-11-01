/**
 * `content/registry/abilities` — the ability content store and its production
 * registry wiring (`11` §6.1, L1).
 *
 * The generic `ContentRegistry` (`./registry`) is keyed by a plain `string`
 * collection kind; this module binds the `"ability"` kind to the authored
 * catalogue so a consumer resolves an `AbilityDef` by id through the same
 * read-only seam the sim receives (`02` §2.3, charter §2.6).
 *
 * **Adding an ability does not touch this file.** The store keys the catalogue
 * by each record's own `id` (`content/abilities`'s `abilityDefsById`), so a new
 * record is picked up by the catalogue list alone — no edit here, no edit to a
 * system. That is the data-only property the task's registry test proves.
 */

import type { AbilityDef } from "@/content/abilities";
import { ABILITY_DEFS, abilityDefsById } from "@/content/abilities";
import type { ContentStore } from "./registry";

/** The collection kind the ability store answers to (`11` §6.1's map keys). */
export const ABILITY_STORE_KIND = "ability";

/**
 * A `ContentStore<AbilityDef>` over the authored catalogue. Lookup is a `Map`
 * get keyed by the record's `id` — a keyed lookup, never a linear scan or an
 * iteration-order-dependent find (`AGENTS.md` §4).
 */
export function createAbilityStore(
  defs: readonly AbilityDef[] = ABILITY_DEFS,
): ContentStore<AbilityDef> {
  const byId = abilityDefsById(defs);
  return {
    kind: ABILITY_STORE_KIND,
    get(id: string): AbilityDef | undefined {
      return byId.get(id);
    },
  };
}
