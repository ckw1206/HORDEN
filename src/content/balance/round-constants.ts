/**
 * `content/balance/round-constants` — the **single declaration site** for the
 * round-escalation constants of `R-11.22`, `R-11.23` and `R-11.24`, and the
 * Gilded Imp's record constants of `R-19.7` (L1).
 *
 * `sim/spawn/difficulty.ts` reads the step, `content/enemies` reads the unlock
 * rounds and the imp's stats, and `sim/spawn/round-burst.ts` reads the burst
 * points. The rulebook owns the values; this file transcribes them under the
 * rulebook's own names.
 */

/** `R-19.9` — a round-end choice is offered whenever `roundIndex` is a multiple of this. */
export const ROUND_CHOICE_EVERY_N_ROUNDS = 1;

/** `R-11.22` — the per-wave step of the round factor in `D` (`R-11.5`). */
export const ROUND_DIFFICULTY_STEP = 0.05;

/** `R-11.23` — the unlock round of `basic_crawler`. */
export const ARCHETYPE_UNLOCK_ROUND_BASIC = 1;
/** `R-11.23` — the unlock round of `fast_skitter`. */
export const ARCHETYPE_UNLOCK_ROUND_FAST = 2;
/** `R-11.23` — the unlock round of `ranged_spitter`. */
export const ARCHETYPE_UNLOCK_ROUND_RANGED = 3;
/** `R-11.23` — the unlock round of `tank_bulwark`. */
export const ARCHETYPE_UNLOCK_ROUND_TANK = 4;
/** `R-11.23` — the unlock round of `explosive_bloom`. */
export const ARCHETYPE_UNLOCK_ROUND_EXPLOSIVE = 5;

/** `R-11.24` — the burst's base spawn-budget points at a round start. */
export const ROUND_BURST_BASE_POINTS = 4;
/** `R-11.24` — extra burst points per round after the first. */
export const ROUND_BURST_STEP_POINTS = 1;

/** `R-19.7` — the Gilded Imp's enemy record id; `R-23.18` pays its death a fixed gold amount. */
export const TREASURE_IMP_DEF_ID = "treasure_imp";
/** `R-19.7` — the Gilded Imp's maximum health. */
export const TREASURE_IMP_HP = 30;
/** `R-19.7` — the Gilded Imp's move speed, m/s. */
export const TREASURE_IMP_SPEED_MPS = 5.0;
/** `R-19.7` — the Gilded Imp's capsule radius, m. */
export const TREASURE_IMP_RADIUS_M = 0.35;
/** `R-19.7` — the Gilded Imp's capsule height, m. */
export const TREASURE_IMP_HEIGHT_M = 1.0;
/** `R-19.7` — XP orbs the Gilded Imp drops (`R-9.3`). */
export const TREASURE_IMP_XP_ORBS = 3;
/** `R-19.7` — Essence banked when the imp is killed while its event is active. */
export const TREASURE_IMP_ESSENCE = 25;
