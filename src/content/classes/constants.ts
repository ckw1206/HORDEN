/**
 * `content/classes/constants` — the rulebook constants of `01` §20 and §21 that are not a
 * class record's own values. Each is declared once, here.
 */

/** `R-20.4` — the basic attack's interval never drops below this, seconds. */
export const BASIC_ATTACK_INTERVAL_FLOOR_S = 0.2;
/** `R-20.4` — the largest `ΣskillCooldownPct` a cooldown is shortened by. */
export const SKILL_CDR_CAP = 0.6;
/** `R-20.4` — the largest negative `ΣskillCooldownPct` a cooldown is lengthened by. */
export const SKILL_CDR_FLOOR = 0.5;
/** `R-20.10` — the least single-target damage per second a class's basic attack deals. */
export const CLASS_START_DPS_MIN = 25.5;

/** `R-21.3` — the blink's invulnerability window, seconds. */
export const BLINK_IFRAME_S = 0.15;
/** `R-21.4` — the leap's travel distance, metres. */
export const LEAP_DISTANCE_M = 7.0;
/** `R-21.4` — the leap's duration, seconds. */
export const LEAP_DURATION_S = 0.4;
/** `R-21.4` — the landing strike's radius, metres. */
export const LEAP_LANDING_RADIUS_M = 2.5;
/** `R-21.4` — the landing strike's base damage. */
export const LEAP_LANDING_DAMAGE = 24;
/** `R-21.4` — the landing strike's knockback, m/s. */
export const LEAP_LANDING_KNOCKBACK_MPS = 4.0;
/** `R-21.5` — the cap on `evadeChance`. */
export const EVADE_CHANCE_CAP = 0.5;

/** `R-20.11` — enemies per m² in `R-20.9`'s crowd. */
export const AOE_BENCH_DENSITY = 0.25;
/** `R-20.11` — the least factor by which a class's area score exceeds the next class's (`R-20.9`). */
export const AOE_BENCH_MARGIN = 1.1;
/** `R-21.1` — the fewest class-pool abilities a class holds. */
export const CLASS_POOL_MIN_ABILITIES = 6;
/** `R-21.6` — how far a bouncing projectile looks for its next target, metres. */
export const BOUNCE_RANGE_M = 6.0;
/** `R-21.6` — the base-damage factor applied at each bounce. */
export const BOUNCE_DAMAGE_FALLOFF = 0.85;
/** `R-21.7` — a returning projectile despawns this close to the player, metres. */
export const RETURN_CATCH_RADIUS_M = 0.8;
/** `R-21.10` — how far contagion spreads from the dead enemy, metres. */
export const CONTAGION_RADIUS_M = 5.0;
/** `R-21.10` — the most enemies one contagion spread reaches. */
export const CONTAGION_MAX_TARGETS = 3;
