/**
 * `content/evolutions` — the `EvolutionDef` catalogue barrel (`04` §9,
 * `11` §5.5, L1). It re-exports the record type, its nested shapes, the
 * single MVP record and the `id → EvolutionDef` map.
 *
 * **Adding an evolution is a data-only change** (`R-10.14`): one new record
 * file plus one import and one array element here. The evolution system
 * resolves it through the registry; no system names a concrete evolution id.
 */

import type { EvolutionDef } from "./types";
import { evoDeepCurrent } from "./evo-deep-current";
import { evoInfernoMaelstrom } from "./evo-inferno-maelstrom";
import { evoRootNetwork } from "./evo-root-network";
import { evoUmbralTempest } from "./evo-umbral-tempest";

export type { EvolutionDef, EvolutionIngredient, EvolutionRecipe } from "./types";

export { evoDeepCurrent } from "./evo-deep-current";
export { evoInfernoMaelstrom } from "./evo-inferno-maelstrom";
export { evoRootNetwork } from "./evo-root-network";
export { evoUmbralTempest } from "./evo-umbral-tempest";

/** Every authored evolution record, in declaration order. */
export const EVOLUTION_DEFS: readonly EvolutionDef[] = [
  evoInfernoMaelstrom,
  evoDeepCurrent,
  evoRootNetwork,
  evoUmbralTempest,
];

/**
 * Build the `id → EvolutionDef` map the content registry stores. Keying by the
 * record's own `id` keeps a lookup independent of iteration order
 * (`AGENTS.md` §4).
 */
export function evolutionsById(
  defs: readonly EvolutionDef[] = EVOLUTION_DEFS,
): Map<string, EvolutionDef> {
  const byId = new Map<string, EvolutionDef>();
  for (const def of defs) {
    byId.set(def.id, def);
  }
  return byId;
}
