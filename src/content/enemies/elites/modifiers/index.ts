/**
 * `content/enemies/elites/modifiers` — the elite modifier registry (`06` §6.2,
 * `R-11.3`): the one file that owns the modifier list and its lookup.
 *
 * `mod_summoner` is not shipped: `06` §6.2 gives it no numbers (no add archetype,
 * count, interval or cap for an elite) and the `summoner` behaviour module is not
 * built (`docs/design/DECISIONS.md`).
 *
 * The list is in **ascending id** order, which is the order `R-11.3`'s draw
 * indexes (`R-16.4`); the load check below enforces it.
 */

import type { EliteModifierId } from "@/content/keys";
import { modFrenzied } from "./mod-frenzied";
import { modVolatile } from "./mod-volatile";
import { modWarded } from "./mod-warded";
import type { EliteModifierDef } from "./types";

export type { EliteModifierDef, EliteModifierKind } from "./types";
export { modFrenzied, modVolatile, modWarded };

/** Every shipped modifier, ascending by id. */
export const ELITE_MODIFIER_DEFS: readonly EliteModifierDef[] = [
  modFrenzied,
  modVolatile,
  modWarded,
];

/** Param names the generic applier reads, each a finite number. */
const NUMERIC_PARAMS: readonly string[] = [
  "armorDRAdd",
  "moveSpeedPct",
  "attackIntervalPct",
  "radiusM",
  "damageFrac",
];

function validate(defs: readonly EliteModifierDef[]): void {
  for (let i = 0; i < defs.length; i += 1) {
    const def = defs[i] as EliteModifierDef;
    if (i > 0 && (defs[i - 1] as EliteModifierDef).id >= def.id) {
      throw new Error(
        `content/enemies/elites/modifiers/index.ts: ELITE_MODIFIER_DEFS[${i}].id "${def.id}" ` +
          `is not in strictly ascending order (R-11.3, R-16.4)`,
      );
    }
    for (let p = 0; p < NUMERIC_PARAMS.length; p += 1) {
      const value = def.params[NUMERIC_PARAMS[p] as string];
      if (value !== undefined && (typeof value !== "number" || !Number.isFinite(value))) {
        throw new Error(
          `content/enemies/elites/modifiers: ${def.id} params.${NUMERIC_PARAMS[p]} must be a ` +
            `finite number (R-11.3, 06 §6.2)`,
        );
      }
    }
  }
}
validate(ELITE_MODIFIER_DEFS);

/** The index in {@link ELITE_MODIFIER_DEFS} of `id`, or `-1`. Linear, allocation-free. */
export function eliteModifierIndexOf(id: EliteModifierId): number {
  for (let i = 0; i < ELITE_MODIFIER_DEFS.length; i += 1) {
    if (ELITE_MODIFIER_DEFS[i]!.id === id) return i;
  }
  return -1;
}

/** A numeric param of `def`, or `0` when the record omits it (the applier's no-op). */
export function modifierParam(def: EliteModifierDef, name: string): number {
  const value = def.params[name];
  return typeof value === "number" ? value : 0;
}
