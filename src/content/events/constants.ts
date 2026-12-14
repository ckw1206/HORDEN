/**
 * `content/events/constants` — the R-19.7 numbers, declared once (`01` §19, `13`
 * tunables). The four event records and the load-time validator both read them, so
 * a record that drifts from the table is caught by the validator rather than
 * silently shipping a different value.
 */

/** Dawn Blessing (R-19.7). */
export const EVENT_BLESSING_WEIGHT = 30;
export const EVENT_BLESSING_MIN_ROUND = 1;
export const EVENT_BLESSING_DURATION_S = 20;
export const BLESSING_DAMAGE_PCT = 0.25;
export const BLESSING_REGEN_PER_S = 2.0;

/** Gilded Imp (R-19.7). */
export const EVENT_TREASURE_WEIGHT = 25;
export const EVENT_TREASURE_MIN_ROUND = 2;
export const EVENT_TREASURE_DURATION_S = 20;

/** Demon Surge (R-19.7). */
export const EVENT_SURGE_WEIGHT = 25;
export const EVENT_SURGE_MIN_ROUND = 2;
export const EVENT_SURGE_DURATION_S = 20;
export const SURGE_SPAWN_MULT = 1.6;
export const SURGE_XP_MULT = 2.0;

/** Star Fall (R-19.7). */
export const EVENT_STAR_WEIGHT = 20;
export const EVENT_STAR_MIN_ROUND = 3;
export const EVENT_STAR_DURATION_S = 20;
export const STAR_FALL_INTERVAL_S = 2.0;
export const STAR_FALL_RADIUS_M = 14.0;
export const STAR_TELEGRAPH_S = 1.2;
export const STAR_IMPACT_RADIUS_M = 3.0;
export const STAR_IMPACT_DAMAGE = 30;
export const STAR_SHARD_ORB_COUNT = 2;
export const STAR_HEAL_GLOBE_CHANCE = 0.2;

/** Gilded Imp boons (R-19.14): the draw weights, the buffs' values and their duration. */
export const IMP_FURY_WEIGHT = 40;
export const IMP_GALE_WEIGHT = 30;
export const IMP_LODESTONE_WEIGHT = 30;
export const IMP_BOON_DURATION_S = 180;
export const IMP_FURY_DAMAGE_PCT = 0.25;
export const IMP_GALE_MOVE_SPEED_PCT = 0.15;
export const IMP_GALE_ATTACK_SPEED_PCT = 0.2;
