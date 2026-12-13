/**
 * `core/math/terrain` — the heightfield a region's ground is sampled from (map redesign,
 * `docs/design/24-terrain-maps.md`). Pure data and one query; no gameplay.
 *
 * **Authored as data, never generated at runtime.** A region's heights are checked in as a string
 * of one base-36 digit per grid cell (`levels`), each digit a count of {@link TERRAIN_STEP_M}
 * above the floor, so a 121 × 121 grid is 14 641 characters. {@link decodeTerrain} turns it into
 * a `Float32Array` once.
 *
 * **Determinism (R-16.6).** {@link sampleTerrain} is bilinear interpolation: additions,
 * subtractions, multiplications and one division by the cell size. No transcendental, no
 * iteration order, no allocation. A query outside the grid reads the nearest edge cell.
 */

/** Height of one `levels` digit, metres. A digit `z` is `z × 0.25` m, so `z` runs 0..35 (8.75 m). */
export const TERRAIN_STEP_M = 0.25;

/** The authored form of a region's heightfield. */
export interface TerrainDef {
  /** Grid spacing, metres. */
  readonly cellM: number;
  /** Grid points per side (a square grid), so `cols - 1` cells span `(cols - 1) × cellM` metres. */
  readonly cols: number;
  /** World X of grid column 0, metres. */
  readonly originX: number;
  /** World Z of grid row 0, metres. */
  readonly originZ: number;
  /** `cols × cols` base-36 digits, row-major from row 0 (`z = originZ`), each in {@link TERRAIN_STEP_M}. */
  readonly levels: string;
}

/** The decoded, sample-ready heightfield. */
export interface TerrainGrid {
  readonly cellM: number;
  readonly cols: number;
  readonly originX: number;
  readonly originZ: number;
  /** Heights in metres, row-major (`row × cols + col`). */
  readonly heights: Float32Array;
}

const decoded = new WeakMap<TerrainDef, TerrainGrid>();

/** Decode `def` once; later calls return the cached grid. Throws a named diagnostic on a bad string. */
export function decodeTerrain(def: TerrainDef): TerrainGrid {
  const hit = decoded.get(def);
  if (hit !== undefined) return hit;
  const count = def.cols * def.cols;
  if (def.levels.length !== count) {
    throw new Error(
      `core/math/terrain: levels has ${def.levels.length} digits; a ${def.cols}×${def.cols} grid needs ${count}.`,
    );
  }
  const heights = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    const digit = parseInt(def.levels[i]!, 36);
    if (!(digit >= 0)) throw new Error(`core/math/terrain: bad level digit at ${i}.`);
    heights[i] = digit * TERRAIN_STEP_M;
  }
  const grid: TerrainGrid = {
    cellM: def.cellM,
    cols: def.cols,
    originX: def.originX,
    originZ: def.originZ,
    heights,
  };
  decoded.set(def, grid);
  return grid;
}

/** Ground height of `grid` at world `(x, z)`, metres: bilinear, edge-clamped, allocation-free. */
export function sampleTerrain(grid: TerrainGrid, x: number, z: number): number {
  const last = grid.cols - 1;
  let gx = (x - grid.originX) / grid.cellM;
  let gz = (z - grid.originZ) / grid.cellM;
  if (gx < 0) gx = 0;
  else if (gx > last) gx = last;
  if (gz < 0) gz = 0;
  else if (gz > last) gz = last;
  let ix = gx | 0;
  let iz = gz | 0;
  if (ix >= last) ix = last - 1;
  if (iz >= last) iz = last - 1;
  const fx = gx - ix;
  const fz = gz - iz;
  const h = grid.heights;
  const i00 = iz * grid.cols + ix;
  const a = h[i00]!;
  const b = h[i00 + 1]!;
  const c = h[i00 + grid.cols]!;
  const d = h[i00 + grid.cols + 1]!;
  const top = a + (b - a) * fx;
  const bottom = c + (d - c) * fx;
  return top + (bottom - top) * fz;
}

/**
 * `sampleTerrain` that writes the height to `out[at]` instead of returning it, for per-frame render
 * code that must not box a heap number per call. The body is repeated, not shared, so no call
 * returns a double through the heap.
 */
export function sampleTerrainInto(
  grid: TerrainGrid,
  x: number,
  z: number,
  out: Float64Array,
  at: number,
): void {
  const last = grid.cols - 1;
  let gx = (x - grid.originX) / grid.cellM;
  let gz = (z - grid.originZ) / grid.cellM;
  if (gx < 0) gx = 0;
  else if (gx > last) gx = last;
  if (gz < 0) gz = 0;
  else if (gz > last) gz = last;
  let ix = gx | 0;
  let iz = gz | 0;
  if (ix >= last) ix = last - 1;
  if (iz >= last) iz = last - 1;
  const fx = gx - ix;
  const fz = gz - iz;
  const h = grid.heights;
  const i00 = iz * grid.cols + ix;
  const a = h[i00]!;
  const b = h[i00 + 1]!;
  const c = h[i00 + grid.cols]!;
  const d = h[i00 + grid.cols + 1]!;
  const top = a + (b - a) * fx;
  const bottom = c + (d - c) * fx;
  out[at] = top + (bottom - top) * fz;
}
