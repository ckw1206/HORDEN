// `render/models` barrel (10-modules.md §4.1, §3.1). The model recipes, the geometry builder,
// the palette, the lane registry and the animation driver, exported by name so `render/scene`
// and headless tests reach them through this entrypoint (never `export *`).
export type {
  ModelAnim,
  ModelOutline,
  ModelPart,
  ModelRecipe,
  ModelShape,
  ModelVec3,
  PaletteToken,
} from "./types";
export { PALETTE_HEX, PALETTE_LINEAR, PALETTE_TOKENS, srgbToLinear } from "./palette";
export type { LinearRgb } from "./palette";
export {
  PRES_BOB_AMP_FRAC,
  PRES_GRASS_TUFT_MAX,
  PRES_HIT_FLASH_S,
  PRES_HIT_PUNCH_FRAC,
  PRES_LEAN_MAX_DEG,
  PRES_OUTLINE_WIDTH_BOSS_M,
  PRES_OUTLINE_WIDTH_M,
  PRES_RIM_STRENGTH,
  PRES_SPAWN_POP_S,
  PRES_TOON_BANDS,
  PRES_TOON_RAMP,
  PRES_WADDLE_MAX_DEG,
  PRES_WALK_SQUASH_FRAC,
} from "./presentation";
export type { LodLevel } from "./build";
export {
  DEFAULT_PART_SEGMENTS,
  LOD_TRIANGLE_THRESHOLD,
  buildModelGeometry,
  buildOutlineGeometry,
  outlineWidthM,
  triangleCount,
} from "./build";
export {
  ALL_LANE_RECIPES,
  CENTRED_LIFT_M,
  LANE_COUNT,
  LANE_IDS,
  LANE_MODELS,
  PORTAL_MODEL,
  PROP_MODELS,
  laneIndexForMeshKind,
  modelExtentY,
} from "./registry";
export type { LaneClass, LaneModel } from "./registry";
export { ANIM_SLOTS, createAnimator, hash01 } from "./animate";
export type { AnimProfile, Animator } from "./animate";
export type { UnlanedRecipe } from "./recipes/objects";
