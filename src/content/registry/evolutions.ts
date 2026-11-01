/**
 * `content/registry/evolutions` — the evolution content store and its
 * production registry wiring (`11` §6.1, L1). Mirrors `./abilities` and
 * `./upgrades`: the generic `ContentRegistry` is keyed by a plain `string`
 * collection kind, and this module binds the `"evolution"` kind to the authored
 * catalogue.
 *
 * **Adding an evolution does not touch this file.** The store keys the
 * catalogue by each record's own `id` (`content/evolutions`'s
 * `evolutionsById`), so a new record is picked up by the catalogue list alone.
 */

import type { EvolutionDef } from "@/content/evolutions";
import { EVOLUTION_DEFS, evolutionsById } from "@/content/evolutions";
import type { ContentStore } from "./registry";

/** The collection kind the evolution store answers to (`11` §6.1's map keys). */
export const EVOLUTION_STORE_KIND = "evolution";

/**
 * A `ContentStore<EvolutionDef>` over the authored catalogue. Lookup is a `Map`
 * get keyed by the record's `id`, independent of iteration order
 * (`AGENTS.md` §4).
 */
export function createEvolutionStore(
  defs: readonly EvolutionDef[] = EVOLUTION_DEFS,
): ContentStore<EvolutionDef> {
  const byId = evolutionsById(defs);
  return {
    kind: EVOLUTION_STORE_KIND,
    get(id: string): EvolutionDef | undefined {
      return byId.get(id);
    },
  };
}
