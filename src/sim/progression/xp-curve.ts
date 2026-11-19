/**
 * `sim/progression/xp-curve` — the `R-9.5` XP threshold lookup.
 *
 * The threshold is the rulebook's formula
 * `xpToNext(L) = floor(XP_BASE × L ^ XP_EXPONENT + XP_LINEAR × L)`, materialised
 * as an integer table **once at load** (`05` §2.6): `Math.pow` is not called at
 * runtime, so no per-tick transcendental enters a gameplay-affecting value
 * (R-16.6, AGENTS.md §4). The table itself is declared in `./constants` (which is
 * `05` §2.6's "content load"; its eventual home is `content/balance`).
 *
 * Layer: L2 (`sim`), importing `core` downward only.
 */

import { LIVE_TUNING } from "@/content/tuning";
import { PLAYER_LEVEL_CAP, XP_CURVE } from "./constants";

export { XP_CURVE } from "./constants";

/**
 * `R-9.5` — the XP required to advance from level `L` to `L + 1`. A pure table
 * lookup (`05` §2.6). `L` is clamped to `[1, PLAYER_LEVEL_CAP]`; at the cap the
 * value is never consulted (`R-9.6` short-circuits the level-up path), but a
 * caller that asks reads the cap's own row rather than `undefined`.
 */
export function xpToNext(level: number): number {
  const clamped = level < 1 ? 1 : level > PLAYER_LEVEL_CAP ? PLAYER_LEVEL_CAP : level;
  return (XP_CURVE[clamped] ?? 0) * LIVE_TUNING.xpCurveMult;
}
