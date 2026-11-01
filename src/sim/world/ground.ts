/**
 * `sim/world/ground` — the walkable-surface query of `R-2.5` (10-modules.md §3.2's
 * `sim/world/ground` row, `07` §4.1). Public export: `sampleGroundHeight`.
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
 * **linear interpolation across the ramp's footprint**. Which axis the ramp rises
 * along is not stated by a rule, so this module fixes the minimal reversible
 * choice (`AGENTS.md` §8) and makes it explicit rather than implicit: **the ramp
 * rises along its longer XZ axis**, and therefore always interpolates from the
 * *lower* edge to the *higher* edge whichever way the author wound the box. The
 * choice is recorded here because it is observable behaviour, and it is
 * deliberately the one that cannot produce a divide-by-zero footprint (the longer
 * axis always has non-zero extent in any AABB a validator admits).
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

/**
 * One walkable elevation volume (`07` §2.4's `PlatformDef`, reduced to the fields
 * `R-2.5`'s ground query reads).
 *
 * Declared **structurally** — the same field names and types as `07` §2.4 — so a
 * value produced by `content/maps` (M5-T2) or by `sim/combat`'s shape types is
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
}

/**
 * The static surface description `sampleGroundHeight` samples: the region's
 * default plane and its walkable volumes.
 *
 * `floorY` is `R-2.2`'s arena field and is **`0` in the MVP** (`R-2.5`'s ground
 * case). It is carried as a field rather than hardcoded so the query reads the
 * region's own value; the MVP regions supply `0` (M5-T2).
 */
export interface GroundSurface {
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
 * **Axis choice.** The ramp rises along its longer XZ axis, from the low edge to
 * the high edge. On a square footprint the tie is broken to the **X** axis, so the
 * result is total and identical on every run rather than dependent on a comparison
 * order. `t` is the normalised position along that axis; the height is
 * `minY + t × (maxY - minY)`.
 *
 * The denominator can only be zero if a caller passes a degenerate footprint,
 * which `07` §3.2's generator rejects; the guard returns the low edge rather than
 * producing `NaN`/`Infinity`, so a malformed record cannot poison simulation state.
 */
function rampHeightAt(volume: ElevationVolume, x: number, z: number): number {
  const spanX = volume.maxX - volume.minX;
  const spanZ = volume.maxZ - volume.minZ;
  const alongX = spanX >= spanZ;
  const span = alongX ? spanX : spanZ;
  if (!(span > 0)) return volume.minY;
  const t = ((alongX ? x : z) - (alongX ? volume.minX : volume.minZ)) / span;
  const clamped = t < 0 ? 0 : t > 1 ? 1 : t;
  return volume.minY + clamped * (volume.maxY - volume.minY);
}

/**
 * Sample the walkable surface height at `(x,z)` (`R-2.5`, `07` §4.1): the maximum
 * top among covering `elevation[]` volumes, or `floorY` where none covers.
 *
 * Order-independent by construction — a running maximum over the array — so this
 * is deterministic without a sort (`R-16.4`). Allocates nothing.
 */
export function sampleGroundHeight(surface: GroundSurface, x: number, z: number): number {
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
