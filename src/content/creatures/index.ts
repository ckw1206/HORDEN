/**
 * `content/creatures` — the `CharacterDef` catalogue barrel (`11` §5.1, `10` §3.1, L1).
 *
 * The catalogue is empty until the records land; adding a creature is one record file and
 * one element in {@link CHARACTER_DEFS}, with no edit to `sim` (charter §2.4). The list order
 * is declaration order and is not a gameplay order.
 */

import type { CharacterDef } from "./types";

export type { CharacterDef, StatModifier } from "./types";

/** Every authored creature record, in declaration order. */
export const CHARACTER_DEFS: readonly CharacterDef[] = [];

/** The `id → CharacterDef` lookup over `defs`. A keyed `Map`, never an order-dependent scan. */
export function charactersById(
  defs: readonly CharacterDef[] = CHARACTER_DEFS,
): ReadonlyMap<string, CharacterDef> {
  const byId = new Map<string, CharacterDef>();
  for (const def of defs) byId.set(def.id, def);
  return byId;
}
