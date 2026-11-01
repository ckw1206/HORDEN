/**
 * `sim/combat/collision` — collision layers, the arena boundary clamp and the
 * narrow-phase shape tests T23 owns (03-combat.md §6, `R-2.4`, `R-2.8`).
 *
 * **Layers (`R-2.8`).** The bitmask vocabulary and the two movement masks are
 * declared here once. A projectile tests only its target-faction layer plus
 * `LAYER_WORLD`; the player tests `LAYER_WORLD | LAYER_ENEMY`; enemies test
 * `LAYER_WORLD | LAYER_PLAYER | LAYER_ENEMY`. Values are `R-2.8`'s and are not
 * restated anywhere else.
 *
 * **Boundary (`R-2.4`).** The arena edge is a hard wall; a unit's position is
 * clamped to `[minX+r, maxX-r] × [minZ+r, maxZ-r]`, where `r` is its collision
 * radius. `clampToBounds` is that clamp, and the only place positions leave the
 * arena.
 *
 * **Determinism (`AGENTS.md` §4).** Every test here is integer/float comparison
 * of squares and products: no non-deterministic randomness source, no
 * `Array.sort`, no transcendentals decided by a gameplay result.
 */

import { clamp, type Vec3 } from "@/core/math";

/**
 * `R-2.4`'s wall height, in metres (the boundary is a hard wall this tall).
 *
 * **Re-exported, not re-declared (`AGENTS.md` §1).** The declaration site is
 * `@/content/hazards`, which owns it because a `content` record's `wallHeightM`
 * field must be able to name it and `content` (L1) cannot import upward from
 * `sim` (L2). This module is L2 and imports downward, so it reads that one site.
 *
 * Re-exported rather than dropped so that a consumer holding a `sim/combat`
 * bound already has the wall height it is bounded by, without a second import.
 */
export { ARENA_WALL_HEIGHT_M } from "@/content/hazards";

/** The collision-layer bitmask of `R-2.8`'s seven layers. */
export const COLLISION_LAYER = {
  WORLD: 1,
  PLAYER: 2,
  ENEMY: 4,
  PROJECTILE_PLAYER: 8,
  PROJECTILE_ENEMY: 16,
  PICKUP: 32,
  TRIGGER: 64,
} as const;

/** A collision layer bit (`R-2.8`). */
export type CollisionLayer = (typeof COLLISION_LAYER)[keyof typeof COLLISION_LAYER];

/** The mask the player's movement tests against (`R-2.8`). */
export const PLAYER_MOVEMENT_MASK = COLLISION_LAYER.WORLD | COLLISION_LAYER.ENEMY;

/**
 * The mask an enemy's movement tests against (`R-2.8`). The `PLAYER` bit feeds
 * local avoidance probes only: enemies are not positionally blocked by the
 * player capsule (03 §6).
 */
export const ENEMY_MOVEMENT_MASK =
  COLLISION_LAYER.WORLD | COLLISION_LAYER.PLAYER | COLLISION_LAYER.ENEMY;

/**
 * The mask a projectile tests (`R-2.8`): its target-faction layer plus
 * `LAYER_WORLD`. A player-owned projectile tests enemies; an enemy-owned one
 * tests the player.
 */
export function projectileHitMask(owner: "player" | "enemy"): number {
  const targetLayer = owner === "player" ? COLLISION_LAYER.ENEMY : COLLISION_LAYER.PLAYER;
  return targetLayer | COLLISION_LAYER.WORLD;
}

/** Whether `a` and `b`'s layer masks share a bit (`R-2.8`). */
export function layersOverlap(a: number, b: number): boolean {
  return (a & b) !== 0;
}

/** An axis-aligned rectangular arena footprint (`R-2.2`, `R-2.4`). */
export interface Bounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/**
 * Clamp an XZ position to the arena interior for a unit of `radius` (`R-2.4`):
 * `[minX+r, maxX-r] × [minZ+r, maxZ-r]`. `y` is untouched — the boundary is a
 * vertical wall. A bounds narrower than `2×radius` collapses to its centre, so a
 * degenerate arena yields a single point rather than an inverted range.
 */
export function clampToBounds(
  position: Vec3,
  radius: number,
  bounds: Bounds,
): { x: number; z: number } {
  const minX = Math.min(bounds.minX + radius, bounds.maxX - radius);
  const maxX = Math.max(bounds.minX + radius, bounds.maxX - radius);
  const minZ = Math.min(bounds.minZ + radius, bounds.maxZ - radius);
  const maxZ = Math.max(bounds.minZ + radius, bounds.maxZ - radius);
  return {
    x: clamp(position.x, minX, maxX),
    z: clamp(position.z, minZ, maxZ),
  };
}

/** Whether an XZ point is inside the arena interior for a unit of `radius`. */
export function withinBounds(x: number, z: number, radius: number, bounds: Bounds): boolean {
  const c = clampToBounds({ x, y: 0, z }, radius, bounds);
  return c.x === x && c.z === z;
}

/** A vertical capsule's XZ footprint plus its vertical segment (`R-2.7`). */
export interface CapsuleXZ {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

/**
 * Whether two capsule XZ footprints overlap (`r1 + r2` on the XZ plane). Used
 * for enemy-vs-enemy separation probes (03 §6); squared comparisons only, so no
 * `sqrt` decides the result.
 */
export function capsulesOverlapXZ(a: CapsuleXZ, b: CapsuleXZ): boolean {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  const reach = a.radius + b.radius;
  return dx * dx + dz * dz <= reach * reach;
}

/**
 * Whether a sphere probe at `(x, z)` of `probeRadius` overlaps a capsule XZ
 * footprint (`R-5.11`). Serving a projectile's target test.
 */
export function sphereOverlapsCapsuleXZ(
  x: number,
  z: number,
  probeRadius: number,
  capsule: CapsuleXZ,
): boolean {
  const dx = x - capsule.x;
  const dz = z - capsule.z;
  const reach = probeRadius + capsule.radius;
  return dx * dx + dz * dz <= reach * reach;
}

/** An axis-aligned box in XZ (`R-2.7`: static geometry, obstacles, pickups). */
export interface AabbXZ {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/**
 * Whether an XZ circle overlaps an XZ AABB — the closest point on the box to
 * the circle centre, hit when within `radius` (`R-2.7`). Used for pickup
 * collection radii and obstacle overlap.
 */
export function circleOverlapsAabbXZ(x: number, z: number, radius: number, box: AabbXZ): boolean {
  const cx = clamp(x, box.minX, box.maxX);
  const cz = clamp(z, box.minZ, box.maxZ);
  const dx = x - cx;
  const dz = z - cz;
  return dx * dx + dz * dz <= radius * radius;
}
