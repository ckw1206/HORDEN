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
export const MODIFIER_NUMERIC_PARAMS: readonly string[] = [
  "armorDRAdd",
  "moveSpeedPct",
  "attackIntervalPct",
  "radiusM",
  "damageFrac",
];

/** Every param name a record may declare: the numeric ones, then the burst's string `element`. */
export const MODIFIER_PARAM_NAMES: readonly string[] = [...MODIFIER_NUMERIC_PARAMS, "element"];

/** How an `R-11.26` pair combines one param. */
export type ModifierParamCombine = "additive" | "factor" | "burst";

/**
 * How each param combines when an elite carries two modifiers (`R-11.26`): an
 * `additive` param sums, a `factor` param multiplies as `1 + pct` factors (so the
 * `R-11.6` interval floor still applies to the product), and a `burst` param comes
 * from whichever side declares the on-death burst. Every name in
 * {@link MODIFIER_PARAM_NAMES} has one rule.
 */
export const MODIFIER_PARAM_COMBINE: Readonly<Record<string, ModifierParamCombine>> = {
  armorDRAdd: "additive",
  moveSpeedPct: "factor",
  attackIntervalPct: "factor",
  radiusM: "burst",
  damageFrac: "burst",
  element: "burst",
};

/**
 * Load-time check of the registry: ascending ids, finite numeric params, and a
 * combine rule (`combine`) for every param name the applier reads or a record declares.
 */
export function validateModifierRegistry(
  defs: readonly EliteModifierDef[],
  combine: Readonly<Record<string, ModifierParamCombine>> = MODIFIER_PARAM_COMBINE,
): void {
  for (let p = 0; p < MODIFIER_PARAM_NAMES.length; p += 1) {
    const name = MODIFIER_PARAM_NAMES[p] as string;
    if (combine[name] === undefined) {
      throw new Error(
        `content/enemies/elites/modifiers/index.ts: param "${name}" has no combine rule (R-11.26)`,
      );
    }
  }
  for (let i = 0; i < defs.length; i += 1) {
    const def = defs[i] as EliteModifierDef;
    if (i > 0 && (defs[i - 1] as EliteModifierDef).id >= def.id) {
      throw new Error(
        `content/enemies/elites/modifiers/index.ts: ELITE_MODIFIER_DEFS[${i}].id "${def.id}" ` +
          `is not in strictly ascending order (R-11.3, R-16.4)`,
      );
    }
    for (let p = 0; p < MODIFIER_NUMERIC_PARAMS.length; p += 1) {
      const value = def.params[MODIFIER_NUMERIC_PARAMS[p] as string];
      if (value !== undefined && (typeof value !== "number" || !Number.isFinite(value))) {
        throw new Error(
          `content/enemies/elites/modifiers: ${def.id} params.${MODIFIER_NUMERIC_PARAMS[p]} must be a ` +
            `finite number (R-11.3, 06 §6.2)`,
        );
      }
    }
    for (const name of Object.keys(def.params)) {
      if (combine[name] === undefined) {
        throw new Error(
          `content/enemies/elites/modifiers: ${def.id} params.${name} has no combine rule (R-11.26)`,
        );
      }
    }
  }
}
validateModifierRegistry(ELITE_MODIFIER_DEFS);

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
