/**
 * `content/creatures` — the `CharacterDef` catalogue barrel (`11` §5.1, `10` §3.1, L1).
 *
 * Adding a creature is one record file and
 * one element in {@link CHARACTER_DEFS}, with no edit to `sim` (charter §2.4). The list order
 * is declaration order and is not a gameplay order.
 */

import { aquafin } from "./aquafin";
import { emberling } from "./emberling";
import { thornback } from "./thornback";
import type { CharacterDef } from "./types";

export type { CharacterDef, StatModifier } from "./types";
export { CREATURE_BASE_MOVE_SPEED_MULT, CREATURE_STAT_MULT_MAX } from "./constants";

/** Every authored creature record, in declaration order. */
export const CHARACTER_DEFS: readonly CharacterDef[] = [emberling, aquafin, thornback];

/** The `id → CharacterDef` lookup over `defs`. A keyed `Map`, never an order-dependent scan. */
export function charactersById(
  defs: readonly CharacterDef[] = CHARACTER_DEFS,
): ReadonlyMap<string, CharacterDef> {
  const byId = new Map<string, CharacterDef>();
  for (const def of defs) byId.set(def.id, def);
  return byId;
}
