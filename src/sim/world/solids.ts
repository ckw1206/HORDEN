/**
 * `sim/world/solids` — the region's solid set for every mover that needs the authored
 * geometry (`07` §3.2: platforms ∪ obstacles; `06` §4.4 gives the same set to enemy
 * movement). Built once per region record and cached by record identity; the cache holds
 * only a value derived from immutable content, never run state.
 *
 * A ramp rises toward the face its `PlatformDef.riseAxis` names (`07` §4.4), the same field
 * `sampleGroundHeight` reads, so the player's footing and the ground height agree. A ramp
 * with no `riseAxis` (a hand-built fixture; the region validator rejects one in content)
 * keeps the direction `buildSolidSet` infers.
 */

import { buildSolidSet, type SolidBox, type SolidSet } from "./sweep";

type SolidPlatforms = Parameters<typeof buildSolidSet>[1];
type Obstacles = Parameters<typeof buildSolidSet>[2];

/** The direction a ramp's top climbs toward (`PlatformDef.riseAxis`). */
type RiseAxis = "+x" | "-x" | "+z" | "-z";

type Platforms = readonly (SolidPlatforms[number] & { readonly riseAxis?: RiseAxis | undefined })[];

interface RegionGeometry {
  readonly floorY: number;
  readonly elevation: Platforms;
  readonly obstacles: Obstacles;
}

const cache = new WeakMap<object, SolidSet>();

/** The box with its rise taken from `axis`. */
function withRise(box: SolidBox, axis: RiseAxis): SolidBox {
  return { ...box, riseAlongX: axis === "+x" || axis === "-x", riseSign: axis[0] === "+" ? 1 : -1 };
}

/** The solid set of `region`, built on first use. */
export function solidsFor(region: RegionGeometry): SolidSet {
  const hit = cache.get(region);
  if (hit !== undefined) return hit;
  const base = buildSolidSet(region.floorY, region.elevation, region.obstacles);
  // `buildSolidSet` lists the platforms first, in order, so box `i` is platform `i`.
  const boxes = base.boxes.slice();
  for (let i = 0; i < region.elevation.length; i += 1) {
    const platform = region.elevation[i]!;
    if (platform.isRamp && platform.riseAxis !== undefined) {
      boxes[i] = withRise(boxes[i]!, platform.riseAxis);
    }
  }
  const built: SolidSet = { floorY: base.floorY, boxes };
  cache.set(region, built);
  return built;
}
