/**
 * `content/balance/enemy-scaling` — the **single declaration site** for the
 * `R-11.6` scaling caps (L1).
 *
 * **Why this file exists.** `R-11.6` fixes two bounds on its own scaling: the
 * speed cap `ENEMY_SPEED_CAP_MPS` and the attack-interval floor
 * `ENEMY_ATTACK_INTERVAL_FLOOR_S`. The formula that applies them is
 * `sim/spawn/difficulty.ts`'s `scaleStatsByD`, but the bounds are balance data
 * and belong to L1 `content` (`10` §3.2's L1 table: `content/balance` owns
 * balance constants mirroring `01-core-rules.md`), read downward by `sim`
 * (`AGENTS.md` §3).
 *
 * **Scope.** Only `R-11.6`'s two **caps** are here — not its four multiplier
 * coefficients, which are the formula's own arithmetic and are cited at the
 * formula's single site (`sim/spawn/difficulty.ts`) rather than split into
 * constants that would make the rule harder to read against `01`. This module is
 * the bound, not the formula.
 *
 * **Names are the rulebook's own.** **Values are the rulebook's and must not be
 * changed** (`AGENTS.md` §4).
 */

/**
 * `R-11.6` — the ceiling on an enemy's scaled movement speed, in m/s. A
 * high-`D` run therefore plateaus in enemy speed rather than producing
 * unoutrunnable enemies.
 */
export const ENEMY_SPEED_CAP_MPS = 9.0;

/**
 * `R-11.6` — the floor on an enemy's attack interval, in seconds. `R-11.6` says
 * attack intervals *"do not scale below"* this value, so it is a lower bound on
 * the interval — the fastest an enemy may attack — not a cap.
 */
export const ENEMY_ATTACK_INTERVAL_FLOOR_S = 0.35;
