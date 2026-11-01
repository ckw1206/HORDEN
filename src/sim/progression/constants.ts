/**
 * `sim/progression/constants` — the `R-9.x` numbers the progression module reads,
 * each cited to the rulebook ID that owns it.
 *
 * **Why here, and why once.** `01-core-rules.md` owns these values and names no
 * module path; `10` §3.2 places "balance … mirroring `01-core-rules.md`" in
 * `content/balance`, which does not exist and is outside this task's write scope.
 * Rather than restate a rulebook number at a use site (`AGENTS.md` §1: design
 * prose cites the ID; it never restates the number), each is declared exactly
 * once here. Raised as a concern in the task report: the eventual home is
 * `content/balance`.
 */

/** `R-9.1` — an orb's base XP by enemy tier (`xpValue`). */
export const XP_PER_TIER: Readonly<Record<string, number>> = Object.freeze({
  basic: 3,
  fast: 2,
  tank: 6,
  ranged: 4,
  explosive: 4,
  elite: 25,
  miniboss: 60,
  guardian: 250,
  finalboss: 800,
});

/** `R-9.1` — the region XP multiplier slope (`1 + 0.15 × (regionIndex - 1)`). */
export const XP_REGION_MULTIPLIER_SLOPE = 0.15;

/** `R-9.2` — the pickup radius base, in metres. */
export const PICKUP_RADIUS_BASE_M = 2.5;

/** `R-9.2` — an orb's sphere collision radius, in metres. */
export const ORB_RADIUS_M = 0.15;

/** `R-9.4` — the magnet pull speed, in metres per second. */
export const MAGNET_PULL_SPEED_MPS = 14.0;

/** `R-9.4` — magnet radius is `pickupRadius × MAGNET_RADIUS_MULT`. */
export const MAGNET_RADIUS_MULT = 1.0;

/** `R-9.3` — the number of orbs an enemy death creates by default. */
export const DEFAULT_DROP_COUNT = 1;

/** `R-9.3` — the default probability the Essence award is banked directly. */
export const DEFAULT_ESSENCE_DROP_CHANCE = 1.0;

/** `R-9.5` — the XP threshold formula's base coefficient. */
export const XP_BASE = 8.0;

/** `R-9.5` — the XP threshold formula's exponent. */
export const XP_EXPONENT = 1.55;

/** `R-9.5` — the XP threshold formula's linear coefficient. */
export const XP_LINEAR = 5.0;

/** `R-9.6` — the player level cap. */
export const PLAYER_LEVEL_CAP = 50;

/** `R-9.6` — Essence awarded per XP at the level cap. */
export const XP_ORB_VALUE_TO_ESSENCE = 0.1;

/** `R-9.8` — the grace ticks allowed after a threshold crossing (R-14.4). */
export const LEVEL_UP_GRACE_TICKS = 6;

/** `R-9.8` — the number of candidate cards a screen presents. */
export const CHOICE_COUNT = 3;

/** `R-9.10` — Essence banked by a Skip. */
export const SKIP_ESSENCE = 2;

/** `R-9.10` — the base reroll budget for a run. */
export const REROLLS_BASE = 0;

/**
 * `R-1.13` — the Survival scoreboard's points per elapsed second, `10` pts/s.
 *
 * **Declared here for the same reason every `R-9.x` number above is, and
 * reported the same way.** `01-core-rules.md:870` owns the value and names no
 * module path; `content/balance` does not carry it — `wave-constants.ts` holds
 * `R-1.12`'s four cadence constants, and this is `R-1.13`'s. Its first consumer
 * is `sim/progression/run-result`'s scoring path, so it is declared exactly once
 * here with its rule ID rather than restated at the use site (`AGENTS.md` §1).
 * Raised as a concern in this change's report: the eventual home is
 * `content/balance`, alongside `R-15.x`'s economy constants.
 *
 * It is **not** one of `R-1.12`'s `SURVIVAL_*` cadence constants that
 * `wave-constants.ts:42-58` already declares — those are the elite period, the
 * elite budget multiplier, the elite window and the boss period. This change
 * adds and restates none of them; `stage-system` already wires the boss cadence
 * and `spawn-director` already advances the elite window.
 */
export const SURVIVAL_SCORE_PER_SECOND = 10;

/** `R-9.10` — the base banish budget for a run. */
export const BANISHES_BASE = 0;

/**
 * `R-9.5` — the XP threshold table, **materialised at load** (`05` §2.6: "a
 * precomputed integer table at content load — `Math.pow` is not called at
 * runtime, R-16.6"). Index `L` is the XP required to advance from level `L` to
 * `L+1`; index 0 is unused and the last row (`PLAYER_LEVEL_CAP`) is never
 * consulted (`R-9.6`).
 *
 * The values are `floor(8 × L^1.55 + 5 × L)` for `L = 1..50`, computed once here
 * rather than at runtime, because `sim` may not call `Math.pow` (R-16.6's lint
 * allow-list). The formula is cited, not restated: this array **is** the
 * materialised table `05` §2.6 describes. Raised as a concern: its eventual home
 * is `content/balance`, which does not exist yet.
 */
export const XP_CURVE: readonly number[] = Object.freeze([
  0, 13, 33, 58, 88, 121, 158, 198, 240, 286, 333, 384, 436, 491, 548, 607, 668, 731, 795, 862, 931,
  1001, 1073, 1147, 1222, 1299, 1378, 1458, 1540, 1623, 1708, 1794, 1882, 1971, 2061, 2153, 2247,
  2341, 2437, 2535, 2633, 2733, 2834, 2937, 3041, 3146, 3252, 3359, 3468, 3578, 3689,
]);
