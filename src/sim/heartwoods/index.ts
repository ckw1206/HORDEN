/**
 * `sim/heartwoods` — the heartwood effect registry (`R-22.7`, `21` §6). An effect is one
 * record file plus one line in {@link HEARTWOOD_EFFECTS}. Lookup is by id over a six-row
 * array; no key order is read.
 */

import { bulwarkStance } from "./bulwark_stance";
import { hairTrigger } from "./hair_trigger";
import { lingeringHex } from "./lingering_hex";
import { overcharge } from "./overcharge";
import { sapfury } from "./sapfury";
import { splinterfletch } from "./splinterfletch";
import type { HeartwoodEffect } from "./types";

export type { HeartwoodEffect } from "./types";
export { HEARTWOOD_HEX_DURATION_MULT } from "./constants";

/** Every effect, in the tree table's order (`21` §3.4). */
export const HEARTWOOD_EFFECTS: readonly HeartwoodEffect[] = [
  hairTrigger,
  splinterfletch,
  overcharge,
  lingeringHex,
  sapfury,
  bulwarkStance,
];

/** The ids a tree's heartwood nodes may name. */
export const HEARTWOOD_IDS: readonly string[] = HEARTWOOD_EFFECTS.map((e) => e.id);

export function heartwoodById(id: string): HeartwoodEffect | undefined {
  for (const effect of HEARTWOOD_EFFECTS) if (effect.id === id) return effect;
  return undefined;
}
