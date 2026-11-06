/**
 * `content/balance/placement-constants` — the **single declaration site** for
 * `R-11.15`'s spawn-placement constants (L1).
 *
 * **Why this file exists.** `R-11.15` fixes the ring band, the try budget, the
 * anchor range and — critically — the hard floor `SPAWN_MIN_PLAYER_DIST_M`.
 * `sim/spawn/placement.ts` reads them all, and the floor is asserted by test, so
 * the values need one home rather than a literal per use site. Placement geometry
 * is balance data, so it belongs to L1 `content` (`10` §2.1, §3.1), read downward by
 * `sim` (`AGENTS.md` §3).
 *
 * **Names are the rulebook's own.** **Values are the rulebook's and must not be
 * changed** (`AGENTS.md` §4).
 */

/** `R-11.15` — the ring's inner radius from the player, in metres. */
export const SPAWN_RING_MIN_M = 18.0;

/** `R-11.15` — the ring's outer radius from the player, in metres. */
export const SPAWN_RING_MAX_M = 30.0;

/**
 * `R-11.15` — the hard floor: **never** spawn within this distance of the player,
 * in metres. `R-11.15` states it unconditionally (*"Never spawn within
 * `SPAWN_MIN_PLAYER_DIST_M` … of the player"*), so it holds on the ring path and
 * on the anchor fallback alike.
 */
export const SPAWN_MIN_PLAYER_DIST_M = 15.0;

/** `R-11.15` — ring tries before the anchor list is used. */
export const SPAWN_PLACEMENT_MAX_TRIES = 8;

/** `R-11.15` — the maximum distance to an anchor the fallback will use, in metres. */
export const SPAWN_ANCHOR_MAX_M = 45.0;
