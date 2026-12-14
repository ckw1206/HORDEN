/**
 * `sim/world` — the static world-query module barrel (10-modules.md §3.1's
 * `sim/world`; §4.1: a module's entrypoint is the `index.ts` at its
 * directory root, and cross-module imports terminate here).
 *
 * **What this module owns.** The queries every other sim module asks of the
 * *static* world, and nothing else:
 * - `ground` — the walkable-surface height (`R-2.5`, `07` §4.1).
 * - `bounds` — the arena boundary clamp (`R-2.4`).
 * - `static` — the static AABB set and its build-once grid (`R-2.7`, `R-2.10`,
 *   `07` §3.3, `13` §4.1/§4.2).
 *
 * `R-2.6`'s hazard tick (`07` §6) is a sibling file (`sim/world/hazards.ts`) that
 * is not built yet, and the barrel grows a line for
 * it then rather than exporting a name with no implementation (`AGENTS.md` §5:
 * no placeholder modules).
 *
 * **Barrel policy (`10` §4.1).** Re-exports by name only, never `export *`; no
 * logic, no constants, no side effects — only `export` statements. A caller uses
 * `import { sampleGroundHeight } from "@/sim/world"`, never a leaf file (IA-1).
 *
 * **Layer (`10` §2.1, `AGENTS.md` §3).** `sim` is L2: this module imports only
 * `core`, `content` and sim-sibling barrels — here, `sim/spatial` for `R-2.10`'s
 * cell size. It imports no `render`, `ui`, `app`, `three` or `react`.
 */

export { sampleGroundHeight, terrainLiftAt } from "./ground";
export type { ElevationVolume, GroundSurface } from "./ground";

export {
  buildSolidSet,
  capsuleOverlapsSolid,
  clipByBox,
  rampBlocks,
  sampleSupportHeight,
  sweepAxis,
} from "./sweep";
export type { SolidBox, SolidSet, SweepAxis } from "./sweep";

export { enemySolidsFor, groundFor, solidsFor, staticSetFor } from "./solids";
export type { RegionGeometry, StaticRegionGeometry } from "./solids";
export { enemyMoveBackend, setEnemyMoveBackend } from "./move-backend";
export type { EnemyMoveBackend } from "./move-backend";
export { probeBlocked, segmentBlocked, slideXZ } from "./slide";
export type { SlideOut } from "./slide";

export { ARENA_WALL_HEIGHT_M, clampToBounds } from "./bounds";
export type { Bounds, ClampedPosition } from "./bounds";

export {
  SPATIAL_HASH_CELL_M,
  StaticSet,
  createStaticCandidateBuffer,
  queryStatic,
  segmentBlocksLineOfSight,
  segmentHitsProjectileBlocker,
  staticCellIndex,
} from "./static";
export type {
  StaticBounds,
  StaticCandidateBuffer,
  StaticQueryFilter,
  StaticVolume,
} from "./static";

// NOTE: `SPATIAL_HASH_CELL_M` is re-exported here *by name from `sim/spatial`*, not
// redeclared — the cell size is `R-2.10`'s number with one declaration site. It is
// surfaced through this barrel because a caller that queries the static grid needs
// to reason about the cell size it was bucketed at, exactly as `sim/spatial`
// surfaces it for the dynamic grid (`AGENTS.md` §1: the number is stated once).
