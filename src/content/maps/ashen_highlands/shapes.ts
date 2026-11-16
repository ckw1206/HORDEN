/**
 * `content/maps/ashen_highlands/shapes` — constructors for the region records' repeated
 * shapes. L1. They hold no value: every argument is the record's own authored number.
 */

import type { ObstacleDef, PlatformDef, RiseAxis } from "../verdant_wilds";

/** A blocking obstacle (taller than `MAX_STEP_HEIGHT_M`, `R-2.5`): blocks movement, sight and shots. */
export function blocking(
  id: string,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  height: number,
): ObstacleDef {
  return {
    id,
    aabb: { minX, maxX, minY: 0.0, maxY: height, minZ, maxZ },
    blocksLineOfSight: true,
    blocksProjectiles: true,
    blocksMovement: true,
  };
}

/** A step obstacle (at most `MAX_STEP_HEIGHT_M` tall, `R-2.5`): walked over, blocks nothing. */
export function step(
  id: string,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  height: number,
): ObstacleDef {
  return {
    id,
    aabb: { minX, maxX, minY: 0.0, maxY: height, minZ, maxZ },
    blocksLineOfSight: false,
    blocksProjectiles: false,
    blocksMovement: false,
  };
}

/** A flat, enemy-reachable platform (`R-2.5`, `R-11.8`). */
export function platform(
  id: string,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  top: number,
): PlatformDef {
  return {
    id,
    aabb: { minX, maxX, minY: 0.0, maxY: top, minZ, maxZ },
    isRamp: false,
    enemyReachable: true,
  };
}

/** A ramp rising toward `riseAxis` to `top` (`R-2.5`). */
export function ramp(
  id: string,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  top: number,
  riseAxis: RiseAxis,
): PlatformDef {
  return {
    id,
    aabb: { minX, maxX, minY: 0.0, maxY: top, minZ, maxZ },
    isRamp: true,
    riseAxis,
    enemyReachable: true,
  };
}
