/**
 * `content/enemies/constants` — the rulebook's enemy-model constants that M4's
 * records and the AI modules must both read (L1).
 *
 * **Why here.** `01-core-rules.md` owns these values and gives each a stable ID;
 * it names no module path. `10` §3.2's L1 table places "balance … mirroring
 * `01-core-rules.md`" in `content/balance`, which does not exist and is not this
 * task's write scope. These are *enemy-model* rules with two consumers in M4 —
 * the archetype records (which carry the timing fields `06` §2.1 requires) and
 * the behaviour/attack modules (`06` §5, `R-11.10`) — so they are declared once
 * here, cited to their IDs, and imported downward — never restated as a literal
 * at a use site (`AGENTS.md` §1: every rule has one declaration site).
 *
 * **Not here:** `R-11.14`'s caps, `R-11.16`'s weights, `R-11.5`'s difficulty
 * formula. Those belong to `content/balance` and `sim/spawn` (M4 T6–T10) and are
 * cited, never duplicated, by anything M4 T1–T3 ships.
 */

/**
 * `R-11.10` — the melee wind-up telegraph, in seconds, during which the enemy is
 * committed. The rulebook fixes the value; a record's `attack.windupS` reads it
 * rather than carrying the literal.
 */
export const ENEMY_MELEE_WINDUP_S = 0.35;

/**
 * `R-11.10` — the explosive fuse, in seconds, run on reaching
 * `detonationRadius` before the detonation resolves.
 */
export const EXPLOSIVE_FUSE_S = 0.8;

/** `R-11.10` — the detonation radius, in metres. */
export const EXPLOSIVE_RADIUS_M = 3.5;

/** `R-11.10` — the `rush_detonate` detonation trigger distance, in metres. */
export const EXPLOSIVE_DETONATION_RADIUS_M = 2.0;
