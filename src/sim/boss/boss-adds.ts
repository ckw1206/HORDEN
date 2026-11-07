/**
 * `sim/boss/boss-adds` — realising a boss's add packs as spawn requests
 * (`R-12.8`, `R-12.12`).
 *
 * A phase-entry burst, a summon move and a `bossRift` emission all produce the same
 * thing: `count` enemies of one archetype around the boss. This module appends them
 * to the world's `SpawnRequestBuffer`, which `BossStartSystem` drains into entities
 * through the one drain path (`R-16.7`), so a summoned add is an ordinary enemy
 * (it awards normal XP and Essence, `R-12.12`). The caller has already run the
 * request through `resolveSummon`, so `count` is what the caps granted.
 *
 * Positions come from a fixed eight-point compass table scaled by the spread, so no
 * trigonometry and no random draw is involved (`R-16.3`).
 */

/** The request-buffer shape this module writes (structural; `sim/spawn` owns the type). */
export interface AddRequestBuffer {
  count: number;
  archetypeIds: string[];
  xs: number[];
  ys: number[];
  zs: number[];
  costs: number[];
  promotions: number[];
  usedAnchor: boolean[];
  ds: number[];
}

const DIAGONAL = 0.7071067811865476;

/** Unit offsets of the eight compass points, in a fixed order. */
const COMPASS_X = [1, DIAGONAL, 0, -DIAGONAL, -1, -DIAGONAL, 0, DIAGONAL];
const COMPASS_Z = [0, DIAGONAL, 1, DIAGONAL, 0, -DIAGONAL, -1, -DIAGONAL];

/**
 * Append up to `count` requests for `archetypeId` on a ring of `spreadM` metres
 * around `(centreX, centreZ)`. Returns how many fit in the buffer. `promotionNone`
 * is the director's "no promotion" code, passed in so this module imports nothing
 * from `sim/spawn`.
 */
export function appendAddRequests(
  requests: AddRequestBuffer,
  archetypeId: string,
  count: number,
  centreX: number,
  centreZ: number,
  spreadM: number,
  difficulty: number,
  promotionNone: number,
): number {
  const capacity = requests.archetypeIds.length;
  let written = 0;
  for (let k = 0; k < count; k += 1) {
    if (requests.count >= capacity) break;
    const at = requests.count;
    const dir = (at + k) % COMPASS_X.length;
    requests.archetypeIds[at] = archetypeId;
    requests.xs[at] = centreX + COMPASS_X[dir]! * spreadM;
    requests.ys[at] = 0;
    requests.zs[at] = centreZ + COMPASS_Z[dir]! * spreadM;
    requests.costs[at] = 0;
    requests.promotions[at] = promotionNone;
    requests.usedAnchor[at] = false;
    requests.ds[at] = difficulty;
    requests.count = at + 1;
    written += 1;
  }
  return written;
}
