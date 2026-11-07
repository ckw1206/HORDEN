// `render/world` barrel (10-modules.md §4.1). The static world of a region: its floor, boxes,
// hazards, portal and telegraphs, drawn from the same data `buildColliderSet` reads, plus the
// pure boss-framing helpers. Exported by name so `render/scene` and headless tests reach them
// through this entrypoint (never `export *`).
export { createWorld } from "./create-world";
export type { World, WorldOptions } from "./create-world";
export { BOX_FLOATS, VERTS_PER_BOX, buildBoxSet } from "./boxes";
export type { BoxSet } from "./boxes";
export {
  DECAL_CONFIG,
  PORTAL_RING_RADIUS_M,
  REGION_LOOKS,
  TELEGRAPH_CAPACITY,
  TELEGRAPH_ROW_FLOATS,
} from "./config";
export type { GroundTokens, RegionLook } from "./config";
export { buildFloorGeometry, paintFloor } from "./floor";
export type { FloorStyle } from "./floor";
export { bossFramingActive, findEntityPosition } from "./boss-intro";
export type { PlanarPoint } from "./boss-intro";
export type { WorldBossIntro, WorldFrame, WorldPortal, WorldSnapshotFields } from "./types";
