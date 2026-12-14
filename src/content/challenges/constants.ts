/**
 * `content/challenges/constants` — the Challenge modifier values (R-1.18, R-1.19). L1.
 */

/** R-1.18 — `no_healing`: every heal is multiplied by this. */
export const NO_HEALING_MULT = 0;
/** R-1.18 — `glass_jaw`: the player's max health is multiplied by this. */
export const GLASS_JAW_MAX_HEALTH_MULT = 0.5;
/** R-1.18 — `puffed_up`: the drawn size of every non-boss enemy is multiplied by this. */
export const PUFFED_UP_RENDER_SCALE = 1.6;
/** R-1.19 — `shy_gems`: the speed an XP orb flees at, m/s. */
export const SHY_GEMS_FLEE_SPEED_MPS = 4.0;
/** R-1.19 — `shy_gems`: the flee band's outer edge, as a multiple of the pickup radius. */
export const SHY_GEMS_FLEE_RADIUS_MULT = 2.0;
/** R-1.20 — `brutal`: every hit on the player that has an attacker is multiplied by this. */
export const BRUTAL_ENEMY_DAMAGE_MULT = 1.75;
/** R-1.20 — `swarm`: the effective spawn rate (`R-11.17`) is multiplied by this. */
export const SWARM_SPAWN_MULT = 1.5;
/** R-1.21 — `brutal`: reward multiplier; Essence takes it unfloored, gold per drop with the remainder carry. */
export const BRUTAL_REWARD_MULT = 1.5;
/** R-1.21 — `swarm`: reward multiplier; Essence takes it unfloored, gold per drop with the remainder carry. */
export const SWARM_REWARD_MULT = 1.5;
/** R-1.21 — `gauntlet`: reward multiplier; Essence takes it unfloored, gold per drop with the remainder carry. */
export const GAUNTLET_REWARD_MULT = 2;
/** R-1.21 — `gauntlet`: Mending Sigils added to the loot ledger on a Classic victory. */
export const GAUNTLET_VICTORY_SIGILS = 1;
/** R-23.37 — `gauntlet`: Hardened Seals the settle adds on a victory. */
export const GAUNTLET_HARDENED_SEALS = 1;
/** R-1.21 — `proving_grounds`: reward multiplier; Essence takes it unfloored, gold per drop with the remainder carry. */
export const PROVING_GROUNDS_REWARD_MULT = 1.5;
/** R-23.37 — `proving_grounds`: Hardened Seals the settle adds on a victory. */
export const PROVING_GROUNDS_HARDENED_SEALS = 3;
