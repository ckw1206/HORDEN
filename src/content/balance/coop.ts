/**
 * `content/balance/coop` — the co-op scaling constants (D-680). Each is the extra multiplier per
 * player beyond the first, so a solo run multiplies by exactly 1 and keeps its hash.
 */

/** Non-boss enemy health: +50% per extra player. */
export const COOP_ENEMY_HEALTH_PER_EXTRA_PLAYER = 0.5;
/** Spawn budget rate: +35% per extra player. */
export const COOP_SPAWN_RATE_PER_EXTRA_PLAYER = 0.35;
/** Boss health: +75% per extra player. */
export const COOP_BOSS_HEALTH_PER_EXTRA_PLAYER = 0.75;

/** `1 + perExtra × (players − 1)`; exactly 1 for a solo run. */
export function coopMultiplier(players: number, perExtraPlayer: number): number {
  return 1 + perExtraPlayer * (players - 1);
}

/** A teammate within this distance of a downed player revives them. */
export const COOP_REVIVE_RADIUS_M = 2.5;
/** Ticks a teammate must stay in range to revive: 3 s at 60 Hz. */
export const COOP_REVIVE_TICKS = 180;
/** A revived player returns with this fraction of their maximum health. */
export const COOP_REVIVE_HEALTH_FRACTION = 0.5;
/** Ticks of invulnerability after a revive: 2 s at 60 Hz. */
export const COOP_REVIVE_INVULNERABLE_TICKS = 120;
