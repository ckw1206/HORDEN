/**
 * `sim/world/ground` — the walkable-surface query of `R-2.5` (10-modules.md §3.1's
 * `sim/world`, `07` §4.1). Public export: `sampleGroundHeight`.
 *
 * **The rule (`R-2.5`, quoted by ID).** Static geometry is either **ground**
 * (`y = 0`), **platform** (flat top at a defined `y ∈ [0, MAX_ELEVATION_M]`), or
 * **blocking obstacle** (no walkable top). `07` §4.1 fixes the query: the walkable
 * surface at `(x,z)` is the **maximum** `maxY` among all `elevation[]` AABBs whose
 * XZ footprint contains `(x,z)`, defaulting to `floorY = 0` where no platform
 * covers. Maxima over a fixed list are order-independent, so "max" is itself the
 * determinism argument for this function.
 *
 * **Ramps.** A ramp is a platform with `isRamp = true` whose walkable face is a
 * slope between a low edge and a high edge (`07` §4.1). The slope is resolved by
 * **linear interpolation across the ramp's footprint**, toward the direction the
 * ramp's `riseAxis` names (`+x`, `-x`, `+z`, `-z`; `DECISIONS.md` D-133): the
 * height is `minY` on the opposite edge and `maxY` on that one. A volume with no
 * `riseAxis` (a hand-built fixture) falls back to rising toward the maximum face
 * of its longer XZ axis, which cannot divide by zero for any AABB a validator
 * admits; authored regions always name the direction.
 *
 * **Determinism (`AGENTS.md` §4, R-16.6).** Plain float comparisons and one
 * division; it reads no unseeded-entropy or wall-clock source, applies no
 * comparator-based ordering, uses no transcendental, and iterates nothing
 * order-sensitively — the input is an array walked by ascending index. Two runs
 * of the same seed sample identical heights.
 *
 * **No hot-path allocation (`AGENTS.md` §4).** `sampleGroundHeight` returns a
 * number, reads only its arguments, allocates nothing, and holds no module state.
 */

import { sampleTerrain, type TerrainGrid } from "@/core/math";

/**
 * One walkable elevation volume (`07` §2.4's `PlatformDef`, reduced to the fields
 * `R-2.5`'s ground query reads).
 *
 * Declared **structurally** — the same field names and types as `07` §2.4 — so a
 * value produced by `content/maps` or by `sim/combat`'s shape types is
 * assignable to it without a cast and without this module importing either
 * (`AGENTS.md` §3: a module imports only downward, through a barrel). An extra
 * field on the producer's record is harmless; a missing one is a compile error at
 * the call site, not a runtime surprise here.
 */
export interface ElevationVolume {
  /** Lower X edge of the platform footprint, metres. */
  readonly minX: number;
  /** Upper X edge of the platform footprint, metres. */
  readonly maxX: number;
  /** Lower Z edge of the platform footprint, metres. */
  readonly minZ: number;
  /** Upper Z edge of the platform footprint, metres. */
  readonly maxZ: number;
  /** Bottom of the platform box, metres. */
  readonly minY: number;
  /**
   * Top of the platform box, metres — the walkable height for a flat platform
   * (`07` §4.1: "walkable top at `maxY`"). For a ramp this is the **high** edge's
   * height and `minY` is the low edge's height.
   */
  readonly maxY: number;
  /** True when the walkable face is a slope rather than a flat top (`07` §2.4). */
  readonly isRamp: boolean;
  /**
   * The direction a ramp rises toward (D-133). Structurally the `content/maps`
   * `RiseAxis`; absent on a flat platform.
   */
  readonly riseAxis?: "+x" | "-x" | "+z" | "-z" | undefined;
}

/**
 * The static surface description `sampleGroundHeight` samples: the region's
 * default plane and its walkable volumes.
 *
 * `floorY` is `R-2.2`'s arena field and is **`0` in the MVP** (`R-2.5`'s ground
 * case). It is carried as a field rather than hardcoded so the query reads the
 * region's own value; the MVP regions supply `0`.
 */
export interface GroundSurface {
  /** Optional heightfield (`core/math/terrain`); absent on a flat region, so old behaviour is unchanged. */
  readonly terrain?: TerrainGrid | undefined;
  /** Walkable height where no platform covers `(x,z)`, metres (`R-2.2`). */
  readonly floorY: number;
  /** The region's walkable volumes (`07` §2.2's `elevation[]`). */
  readonly elevation: readonly ElevationVolume[];
}

/**
 * Whether `(x,z)` lies inside the volume's XZ footprint. Edges are **inclusive**,
 * so two abutting platforms share their boundary and the shared seam is continuous
 * rather than a one-unit-wide hole a walking unit could fall through.
 */
function coversXZ(volume: ElevationVolume, x: number, z: number): boolean {
  return x >= volume.minX && x <= volume.maxX && z >= volume.minZ && z <= volume.maxZ;
}

/**
 * The walkable height of a ramp at `(x,z)`, by linear interpolation across the
 * ramp's footprint (`07` §4.1).
 *
 * **Axis choice.** The ramp rises toward its `riseAxis` (D-133); `t` is the
 * normalised position along that axis, measured from the opposite edge, and the
 * height is `minY + t × (maxY - minY)`. With no `riseAxis` it rises along its longer
 * XZ axis toward the maximum face (a tie goes to X), so the result is total and
 * identical on every run.
 *
 * The denominator can only be zero if a caller passes a degenerate footprint,
 * which `07` §3.2's generator rejects; the guard returns the low edge rather than
 * producing `NaN`/`Infinity`, so a malformed record cannot poison simulation state.
 */
function rampHeightAt(volume: ElevationVolume, x: number, z: number): number {
  const axis = volume.riseAxis;
  let alongX: boolean;
  let reversed: boolean;
  if (axis !== undefined) {
    alongX = axis === "+x" || axis === "-x";
    reversed = axis === "-x" || axis === "-z";
  } else {
    alongX = volume.maxX - volume.minX >= volume.maxZ - volume.minZ;
    reversed = false;
  }
  const span = alongX ? volume.maxX - volume.minX : volume.maxZ - volume.minZ;
  if (!(span > 0)) return volume.minY;
  const from = alongX ? volume.minX : volume.minZ;
  const along = ((alongX ? x : z) - from) / span;
  const t = reversed ? 1 - along : along;
  const clamped = t < 0 ? 0 : t > 1 ? 1 : t;
  return volume.minY + clamped * (volume.maxY - volume.minY);
}

/** The highest platform or ramp top over `(x,z)`, or `floorY` where none covers: the ground without terrain. */
function platformHeightAt(surface: GroundSurface, x: number, z: number): number {
  let height = surface.floorY;
  const volumes = surface.elevation;
  for (let i = 0; i < volumes.length; i += 1) {
    const volume = volumes[i]!;
    if (!coversXZ(volume, x, z)) continue;
    const top = volume.isRamp ? rampHeightAt(volume, x, z) : volume.maxY;
    if (top > height) height = top;
  }
  return height;
}

/**
 * Sample the walkable surface height at `(x,z)` (`R-2.5`, `07` §4.1): the maximum
 * top among covering `elevation[]` volumes and the terrain, or `floorY` where none covers.
 *
 * Order-independent by construction — a running maximum over the array — so this
 * is deterministic without a sort (`R-16.4`). Allocates nothing.
 */
export function sampleGroundHeight(surface: GroundSurface, x: number, z: number): number {
  const height = platformHeightAt(surface, x, z);
  const terrain = surface.terrain;
  if (terrain === undefined) return height;
  const t = sampleTerrain(terrain, x, z) + surface.floorY;
  return t > height ? t : height;
}

/**
 * D-672: how far the terrain rises above the platforms and floor at `(x,z)`, or `0`. The sim moves
 * on the floor and platforms only, so a body it places is drawn this much higher to stand on a
 * hill rather than inside it. Publish-only; allocates nothing.
 */
export function terrainLiftAt(surface: GroundSurface, x: number, z: number): number {
  const terrain = surface.terrain;
  if (terrain === undefined) return 0;
  const t = sampleTerrain(terrain, x, z) + surface.floorY;
  const base = platformHeightAt(surface, x, z);
  return t > base ? t - base : 0;
}
