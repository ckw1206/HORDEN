/**
 * `sim/progression/xp-curve` — the `R-9.5` XP threshold, materialised as an
 * integer table **once at module load** (`05` §2.6): `Math.pow` is not called at
 * runtime, so no per-tick transcendental enters a gameplay-affecting value
 * (R-16.6, AGENTS.md §4).
 *
 * Formula (`R-9.5`): `xpToNext(L) = floor(XP_BASE × L ^ XP_EXPONENT + XP_LINEAR × L)`.
 * The threshold for level `L` is the XP required to advance *from* `L` *to*
 * `L + 1`. `PLAYER_LEVEL_CAP` itself has no threshold (R-9.6: no level-up at the
 * cap), so the table is indexed `0..PLAYER_LEVEL_CAP`, with index 0 unused.
 *
 * Layer: L2 (`sim`), importing `core` downward only.
 */

import { PLAYER_LEVEL_CAP, XP_BASE, XP_EXPONENT, XP_LINEAR } from "./constants";

/**
 * The threshold to advance from level `L` to `L + 1` (`R-9.5`), floored to whole
 * XP as the rule requires. `XP_CURVE[L]` is that value; `XP_CURVE[0]` is 0 and is
 * never read (levels start at 1).
 */
export const XP_CURVE: readonly number[] = buildXpCurve();

/** Build the `R-9.5` integer table once, at load. Indices `1..PLAYER_LEVEL_CAP`. */
function buildXpCurve(): readonly number[] {
  const table: number[] = new Array(PLAYER_LEVEL_CAP + 1).fill(0);
  for (let level = 1; level <= PLAYER_LEVEL_CAP; level += 1) {
    table[level] = Math.floor(XP_BASE * Math.pow(level, XP_EXPONENT) + XP_LINEAR * level);
  }
  return Object.freeze(table);
}

/**
 * `R-9.5` — the XP required to advance from level `L` to `L + 1`. A pure table
 * lookup (`05` §2.6). `L` is clamped to `[1, PLAYER_LEVEL_CAP]`; at the cap the
 * value is never consulted (`R-9.6` short-circuits the level-up path), but a
 * caller that asks reads the cap's own row rather than `undefined`.
 */
export function xpToNext(level: number): number {
  const clamped = level < 1 ? 1 : level > PLAYER_LEVEL_CAP ? PLAYER_LEVEL_CAP : level;
  return XP_CURVE[clamped] ?? 0;
}