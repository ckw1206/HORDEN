/**
 * `sim/spatial` — the broad-phase grid module barrel (10-modules.md §4.1: a
 * module's entrypoint is the `index.ts` at its directory root). Re-exports by
 * name only, never `export *` (§4.1), and carries no logic.
 */
export {
  SPATIAL_HASH_CELL_M,
  SpatialHashGrid,
  cellIndex,
  createCandidateBuffer,
  entryIndex,
} from "./spatial-hash";
export type { CandidateBuffer, SpatialEntry } from "./spatial-hash";
