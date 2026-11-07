/**
 * `content/creatures/constants` — the rulebook constants a creature record is held to.
 */

/**
 * `R-15.8` — no creature may exceed this multiple on any single derived stat relative to
 * `kinematics_default`. The load-time validator reads it; the value is declared once, here.
 */
export const CREATURE_STAT_MULT_MAX = 1.3;

/** `R-15.8` / `D-91` — the move-speed multiplier of the reference profile (a modifier of 0). */
export const CREATURE_BASE_MOVE_SPEED_MULT = 1;
