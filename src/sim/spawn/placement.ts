/**
 * `sim/spawn/placement` — `R-11.15`'s spawn placement, exactly.
 *
 * Three mechanisms, in `R-11.15`'s own order:
 * 1. **Ring spawn** (default) — a point `SPAWN_RING_MIN_M`..`SPAWN_RING_MAX_M`
 *    from the player at a uniformly random angle, rejected if inside an obstacle
 *    or outside `bounds`, up to `SPAWN_PLACEMENT_MAX_TRIES` tries.
 * 2. **Anchor fallback** — the nearest ranked `spawnAnchor` within
 *    `SPAWN_ANCHOR_MAX_M`, used after the ring tries are exhausted.
 * 3. **Hard floor** — never within `SPAWN_MIN_PLAYER_DIST_M` of the player. This
 *    is a floor on *every* path, including the anchor fallback, which is why it is
 *    re-checked on the anchor result rather than assumed satisfied.
 *
 * If no placement succeeds the spawn is skipped for the tick and the points stay
 * in the accumulator (`R-18.3`) — the director retries next tick. This module
 * reports failure; it never retries within a tick.
 *
 * **Angle draws use `STREAM_SIM`.** `R-11.15` names that stream for the ring
 * angle, and `R-16.2` makes it the spawn consumer's stream. The draw picks an entry of
 * `core/math`'s unit-circle table, built with basic operations only: a ring point becomes an
 * enemy's position, which the physics engine resolves, so it must not come from `sin`/`cos`
 * (`R-16.6`'s platform-safe set, `DECISIONS.md` D-529). One draw per attempt, as before.
 *
 * **No off-camera rejection.** `06` §7.3 is explicit: a spawn is *not* rejected
 * for being on-camera, because that would couple the director to camera state,
 * which `R-4.7` forbids. The ring radius is the intended mechanism.
 *
 * **Allocation-free.** Every function here writes into caller-owned scratch or
 * returns a primitive; the per-tick path builds no objects.
 */

import { unitCircleIndex, unitCircleX, unitCircleZ, type Vec3 } from "@/core/math";
import type { EntityHandle } from "@/core/ids";
import type { Rng } from "@/core/rng";
import { TICKS_PER_SECOND } from "@/core/time";
import {
  SPAWN_ANCHOR_MAX_M,
  SPAWN_MIN_PLAYER_DIST_M,
  SPAWN_PLACEMENT_MAX_TRIES,
  SPAWN_RING_MAX_M,
  SPAWN_RING_MIN_M,
} from "@/content/balance";
import type { Bounds } from "./placement-geometry";
import { withinBounds } from "./placement-geometry";

/**
 * The arena surface placement reads: `bounds`, the obstacles, and the ranked
 * spawn anchors (`R-2.2`, `R-11.15`).
 *
 * A structural, read-only view rather than a concrete world type, so this module
 * stays a leaf: it needs these three things and nothing else, and a caller passes
 * whatever holds them. Everything here is read-only — placement never mutates the
 * arena.
 */
export interface PlacementSurface {
  /** The region's `ArenaDef.bounds` (`R-2.2`). */
  readonly bounds: Bounds;
  /**
   * Static obstacle boxes in XZ (`R-2.7`). A ring point overlapping one is
   * rejected. Read as an array and scanned in index order — never a `Map` or a
   * `Set`, and never sorted (`AGENTS.md` §4).
   */
  readonly obstacles: readonly ObstacleBox[];
  /**
   * The region's `spawnAnchors`, **in ranked order** — index 0 is the most
   * preferred (`R-11.15`'s *"nearest ranked `spawnAnchor`"*). Read by index.
   */
  readonly anchors: readonly Vec3[];
}

/** An axis-aligned obstacle box in XZ, with a radius margin applied by the test. */
export interface ObstacleBox {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/**
 * The caller-owned scratch record a placement attempt writes into.
 *
 * Filled by mutation because placement runs on the per-tick hot path, where no
 * allocation is permitted (`AGENTS.md` §4).
 */
export interface PlacementResult {
  /** The chosen position, or untouched when `ok` is `false`. */
  readonly pos: { x: number; y: number; z: number };
  /** `true` when a legal position was found. */
  ok: boolean;
  /** The number of ring tries actually consumed (`R-11.15`); diagnostics. */
  tries: number;
  /** `true` when the position came from the anchor fallback rather than the ring. */
  usedAnchor: boolean;
}

/**
 * `R-11.15` — places one spawn, ring-first then anchor.
 *
 * Writes into `out` and returns it for convenience; allocates nothing.
 *
 * The **hard floor** (`SPAWN_MIN_PLAYER_DIST_M`) is enforced twice: on every ring
 * candidate, and again on the anchor result. The second check matters because the
 * anchor fallback searches for the nearest ranked anchor *within*
 * `SPAWN_ANCHOR_MAX_M`, and an anchor is a property of the arena rather than of
 * the player's current position — so a player standing on an anchor would
 * otherwise produce a spawn inside the floor. `R-11.15` states the floor
 * unconditionally (*"Never spawn within …"*), so it is not waivable on the
 * fallback path.
 *
 * Note the deliberate asymmetry with the ring: an anchor outside the floor is
 * **rejected outright**, not replaced by a farther anchor. `R-11.15` specifies
 * *"nearest ranked `spawnAnchor` to the player within `SPAWN_ANCHOR_MAX_M`"* —
 * a single nearest eligible anchor — so searching onward would invent a rule.
 * If that anchor fails the floor, the spawn is skipped this tick (`R-18.3`).
 *
 * @param out the caller-owned scratch record to fill.
 * @param surface the arena's bounds, obstacles and ranked anchors.
 * @param playerX the player's X position, metres.
 * @param playerZ the player's Z position, metres.
 * @param rng the spawn stream (`STREAM_SIM`), for the angle and radius draws.
 */
export function placeSpawn(
  out: PlacementResult,
  surface: PlacementSurface,
  playerX: number,
  playerZ: number,
  rng: Rng,
): PlacementResult {
  out.tries = 0;
  out.usedAnchor = false;
  out.ok = false;

  // 1. Ring spawn (`R-11.15`): uniform angle, radius in the declared band.
  for (let attempt = 0; attempt < SPAWN_PLACEMENT_MAX_TRIES; attempt += 1) {
    out.tries = attempt + 1;
    const direction = unitCircleIndex(rng.nextFloat());
    const radius = SPAWN_RING_MIN_M + rng.nextFloat() * (SPAWN_RING_MAX_M - SPAWN_RING_MIN_M);
    const x = playerX + unitCircleX(direction) * radius;
    const z = playerZ + unitCircleZ(direction) * radius;

    if (!isLegalRingPoint(surface, x, z, playerX, playerZ)) continue;

    out.pos.x = x;
    out.pos.y = 0;
    out.pos.z = z;
    out.ok = true;
    return out;
  }

  // 2. Anchor fallback (`R-11.15`): nearest ranked anchor within the max range.
  const anchorIndex = nearestAnchorWithin(surface, playerX, playerZ);
  if (anchorIndex >= 0) {
    const anchor = surface.anchors[anchorIndex] as Vec3;
    const dx = anchor.x - playerX;
    const dz = anchor.z - playerZ;
    // 3. Hard floor, re-checked on the anchor result (`R-11.15`).
    if (dx * dx + dz * dz >= SPAWN_MIN_PLAYER_DIST_M * SPAWN_MIN_PLAYER_DIST_M) {
      out.pos.x = anchor.x;
      out.pos.y = anchor.y;
      out.pos.z = anchor.z;
      out.ok = true;
      out.usedAnchor = true;
      return out;
    }
  }

  // No legal placement: skip the tick, keep the points (`R-18.3`).
  out.ok = false;
  return out;
}

/**
 * Whether a ring point satisfies `R-11.15`'s two rejections plus the hard floor.
 *
 * - inside an obstacle → rejected (`R-11.15`);
 * - outside `bounds` → rejected (`R-11.15`, `R-2.2`/`R-2.4`);
 * - within `SPAWN_MIN_PLAYER_DIST_M` → rejected (`R-11.15`, `R-18.3`).
 *
 * The floor is checked first because it is the cheapest: a squared-distance
 * comparison with no loop.
 */
export function isLegalRingPoint(
  surface: PlacementSurface,
  x: number,
  z: number,
  playerX: number,
  playerZ: number,
): boolean {
  const dx = x - playerX;
  const dz = z - playerZ;
  if (dx * dx + dz * dz < SPAWN_MIN_PLAYER_DIST_M * SPAWN_MIN_PLAYER_DIST_M) return false;

  // Bounds: `R-2.4` clamps to `bounds`; a point the arena would have to move is
  // not a legal spawn position.
  if (!withinBounds(x, z, 0, surface.bounds)) return false;

  const obstacles = surface.obstacles;
  for (let i = 0; i < obstacles.length; i += 1) {
    const box = obstacles[i] as ObstacleBox;
    if (x >= box.minX && x <= box.maxX && z >= box.minZ && z <= box.maxZ) return false;
  }
  return true;
}

/**
 * `R-11.15` — the index of the nearest ranked anchor within `SPAWN_ANCHOR_MAX_M`,
 * or `-1`.
 *
 * "Nearest" is by squared XZ distance. The scan runs in **index order** and
 * replaces the incumbent only on a **strictly smaller** distance, so an exact tie
 * resolves to the lowest index — the anchor ranked higher (`R-11.15`'s "ranked"
 * order). That makes the result independent of iteration order in the tie case,
 * which a `<=` comparison would not (`AGENTS.md` §4, `R-16.4`).
 *
 * Squared distances avoid a `sqrt` and keep the comparison exact.
 */
export function nearestAnchorWithin(
  surface: PlacementSurface,
  playerX: number,
  playerZ: number,
): number {
  const anchors = surface.anchors;
  const maxSq = SPAWN_ANCHOR_MAX_M * SPAWN_ANCHOR_MAX_M;
  let bestIndex = -1;
  let bestSq = maxSq;
  for (let i = 0; i < anchors.length; i += 1) {
    const anchor = anchors[i] as Vec3;
    const dx = anchor.x - playerX;
    const dz = anchor.z - playerZ;
    const sq = dx * dx + dz * dz;
    if (sq <= maxSq && (bestIndex < 0 || sq < bestSq)) {
      bestIndex = i;
      bestSq = sq;
    }
  }
  return bestIndex;
}

/**
 * The spawn's anchor index to record on the entity, or `-1` for a ring spawn.
 *
 * `Enemy.spawnAnchorIdx` is a hashed field (`sim/hash/hashed-fields.ts`), so a
 * ring spawn must record a stable, non-random value rather than 0 — 0 would be
 * indistinguishable from "anchored at index 0" in the hash and in the `R-11.7`
 * leash-return behaviour.
 */
export const NO_ANCHOR_INDEX = -1;

/**
 * The handle a placement does not produce.
 *
 * Placement chooses a *position*; spawning the entity is the director's call
 * through the enemy pool (`R-11.14`). Re-exported here so a caller links
 * placement to entity creation through one named sentinel rather than a literal.
 */
export type SpawnAnchorIndex = number;

/** The tick duration in seconds, re-exported for callers building `dtS` from ticks. */
export { TICKS_PER_SECOND };

/** The handle type placement does not itself allocate (`R-11.14`). */
export type PlacedEntityHandle = EntityHandle;
