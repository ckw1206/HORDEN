/**
 * `sim/player/kinematics/solids` — the region's solid set for the player controller
 * (`07` §3.2: platforms ∪ obstacles). Built once per region record and cached by record
 * identity; the cache holds only a value derived from immutable content, never run state.
 */

import { buildSolidSet, type SolidSet } from "@/sim/world";

type Platforms = Parameters<typeof buildSolidSet>[1];
type Obstacles = Parameters<typeof buildSolidSet>[2];

interface RegionGeometry {
  readonly floorY: number;
  readonly elevation: Platforms;
  readonly obstacles: Obstacles;
}

const cache = new WeakMap<object, SolidSet>();

/** The solid set of `region`, built on first use. */
export function solidsFor(region: RegionGeometry): SolidSet {
  const hit = cache.get(region);
  if (hit !== undefined) return hit;
  const built = buildSolidSet(region.floorY, region.elevation, region.obstacles);
  cache.set(region, built);
  return built;
}
