// `render/world` barrel (10-modules.md §4.1). The static world of a region: its floor, boxes,
// hazards, portal and telegraphs, drawn from the same data `buildColliderSet` reads, plus the
// pure boss-framing helpers. Exported by name so `render/scene` and headless tests reach them
// through this entrypoint (never `export *`).
export { createWorld } from "./create-world";
export type { World, WorldOptions } from "./create-world";
export { BOX_FLOATS, VERTS_PER_BOX, buildBoxSet } from "./boxes";
export type { BoxSet } from "./boxes";
export { DECAL_CONFIG, PORTAL_RING_RADIUS_M, REGION_LOOKS, TELEGRAPH_ROW_FLOATS } from "./config";
export type { GroundTokens, RegionLook } from "./config";
export {
  TELEGRAPH_AIM_WIDTH_M,
  TELEGRAPH_ATTACK_ROWS_MAX,
  TELEGRAPH_BURST_TICKS,
  TELEGRAPH_CANCEL_FADE_TICKS,
  TELEGRAPH_COLOURS,
  TELEGRAPH_DECAL_CAP,
  TELEGRAPH_MELEE_ARC_HALF_DEG,
  TELEGRAPH_RING_INNER_FRAC,
  TELEGRAPH_START_FLASH_TICKS,
  TELL_EMISSIVE,
  TELL_TINT_MULT,
} from "./telegraph-config";
export type { TelegraphSeverity } from "./telegraph-config";
export {
  TELEGRAPH_KEYS,
  TELEGRAPH_STYLES,
  telegraphIndex,
  telegraphStyleAt,
} from "./telegraph-registry";
export type { TelegraphShape, TelegraphStyle } from "./telegraph-registry";
export { createTelegraphDecals } from "./telegraph-decals";
export type { TelegraphDecals, TelegraphFrame } from "./telegraph-decals";
export { attackTellOf, forEachAttackTell } from "./telegraph-tell";
export type { TellFrame } from "./telegraph-tell";
export { buildFloorGeometry, paintFloor } from "./floor";
export type { FloorStyle } from "./floor";
export { bossFramingActive, findEntityPosition } from "./boss-intro";
export type { PlanarPoint } from "./boss-intro";
export type { WorldBossIntro, WorldFrame, WorldPortal } from "./types";
export { createStarFallWatch } from "./star-fall-watch";
export type { StarFallFrame, StarFallPoint, StarFallWatch } from "./star-fall-watch";
