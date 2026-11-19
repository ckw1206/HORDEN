/**
 * `sim/heartwoods` — the heartwood effect registry (`R-22.7`, `21` §6). An effect is one
 * record file plus one line in {@link HEARTWOOD_EFFECTS}. Lookup is by id over a nine-row
 * array; no key order is read.
 */

import { aegisMind } from "./aegis_mind";
import { bulwarkStance } from "./bulwark_stance";
import { faultbreaker } from "./faultbreaker";
import { hairTrigger } from "./hair_trigger";
import { lingeringHex } from "./lingering_hex";
import { overcharge } from "./overcharge";
import { sapfury } from "./sapfury";
import { splinterfletch } from "./splinterfletch";
import { thistledrift } from "./thistledrift";
import type { HeartwoodEffect } from "./types";

export type { HeartwoodEffect } from "./types";
export { HEARTWOOD_HEX_DURATION_MULT } from "./constants";

/** Every effect, in the tree table's order (`21` §3.4, `R-22.18`). */
export const HEARTWOOD_EFFECTS: readonly HeartwoodEffect[] = [
  hairTrigger,
  splinterfletch,
  overcharge,
  lingeringHex,
  sapfury,
  bulwarkStance,
  thistledrift,
  aegisMind,
  faultbreaker,
];

/** The ids a tree's heartwood nodes may name. */
export const HEARTWOOD_IDS: readonly string[] = HEARTWOOD_EFFECTS.map((e) => e.id);

export function heartwoodById(id: string): HeartwoodEffect | undefined {
  for (const effect of HEARTWOOD_EFFECTS) if (effect.id === id) return effect;
  return undefined;
}

/** `R-22.7` — the basic attack's added projectiles for the run's heartwoods. Allocation-free. */
export function heartwoodProjectileAdd(ids: readonly string[]): number {
  let add = 0;
  for (let i = 0; i < ids.length; i += 1)
    add += heartwoodById(ids[i] as string)?.projectileCountAdd ?? 0;
  return add;
}

/** `R-22.7` — the factor on the durations of statuses the player applies. Allocation-free. */
export function heartwoodStatusDurationMult(ids: readonly string[]): number {
  let mult = 1;
  for (let i = 0; i < ids.length; i += 1)
    mult *= heartwoodById(ids[i] as string)?.statusDurationMult ?? 1;
  return mult;
}

/** The most projectiles any one heartwood adds; sizes the fan scratch (`R-5.10`). */
export function heartwoodProjectileAddMax(): number {
  let max = 0;
  for (const effect of HEARTWOOD_EFFECTS)
    if (effect.projectileCountAdd > max) max = effect.projectileCountAdd;
  return max;
}
