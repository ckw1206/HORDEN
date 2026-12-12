/**
 * `content/balance/budget-constants` — the **single declaration site** for
 * `R-11.13`'s spawn-budget constants (L1).
 *
 * **Why this file exists.** `R-11.13` fixes the base rate `SPAWN_BASE_RATE` and
 * the accumulator's clamp `SPAWN_BUDGET_BACKLOG_MAX`. The accumulator lives in
 * `sim/spawn/spawn-director.ts` (`R-11.12`: exactly one accumulator), but the
 * rate and the clamp are balance numbers and belong to L1 `content` (`10` §2.1, §3.1),
 * read downward by `sim` (`AGENTS.md` §3). They are also the reason the
 * `R-11.13` "over time" spreading works: `spawnBudgetRate(t) × D` means a basic
 * enemy costs its `R-11.2` `spawnCost` points, so time-to-spawn is
 * `spawnCost / (SPAWN_BASE_RATE × D)` seconds.
 *
 * **Names are the rulebook's own.** **Values are the rulebook's and must not be
 * changed** (`AGENTS.md` §4).
 */

/**
 * `R-11.13` — the spawn budget rate before `D` and the wave multiplier, in
 * points per second. `spawnBudgetRate(t) = SPAWN_BASE_RATE × D`.
 */
export const SPAWN_BASE_RATE = 0.72;

/**
 * `R-11.13` — the accumulator's ceiling, in points.
 *
 * The accumulator is clamped here and **excess is discarded, never banked**:
 * this is what bounds a post-pause burst, and it is the spawn analogue of
 * `R-14.2`'s accumulator clamp. At `MAX_ENEMIES_ALIVE` the accumulator *holds*
 * at its clamped value (`R-11.14`, `R-18.4`) — deferring, not dropping.
 */
export const SPAWN_BUDGET_BACKLOG_MAX = 20;
