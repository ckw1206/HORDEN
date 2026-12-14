// `render/models` barrel (10-modules.md §4.1, §3.1). The model recipes, the geometry builder,
// the palette, the lane registry and the animation driver, exported by name so `render/scene`
// and headless tests reach them through this entrypoint (never `export *`).
export type {
  JointName,
  JointSpec,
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
  RECOIL_S,
  YAW_DEADZONE_DEG,
  YAW_RATE_MAX_DEG_S,
  YAW_SMOOTH_S,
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
  laneRequiresJoints,
  modelExtentY,
} from "./registry";
export type { LaneClass, LaneModel } from "./registry";
export type { NatureProp, ObstacleModel } from "./nature-props";
export {
  NATURE_KIND_BASE,
  NATURE_PROPS,
  OBSTACLE_MODELS,
  natureDrawCalls,
  naturePropsOf,
  NATURE_DECOR_CULL_MARGIN_M,
  natureTriangles,
  obstacleModelsOf,
} from "./nature-props";
export {
  JOINT_NAMES,
  MODEL_JOINT_AMP_MAX,
  MODEL_PROC_PARTS_MAX,
  isJointName,
  jointSwingRad,
} from "./joints";
export {
  GLTF_BOSS_CLIPS,
  GLTF_CLIPS,
  GLTF_PLAYER_CLIPS,
  GLTF_REQUIRED_BONES,
  cloneCharacter,
  loadCharacterGltf,
  parseCharacterGltf,
  attachHeldProp,
  HELD_PROPS,
  loadGltfAsset,
  summarizeGltf,
  validateGltfCharacter,
} from "./gltf";
export type { GltfRole, GltfSummary, LoadedCharacter, LoadedGltf } from "./gltf";
export {
  BAKE_TEXELS_PER_BONE,
  ENEMY_BAKED_CLIPS,
  ENEMY_BAKE_FPS,
  ENEMY_CLIP_INDEX,
  ENEMY_MODEL_FILES,
  bakeEnemy,
  enemyColliderWidthM,
  validateEnemyFrame,
  validateEnemyModel,
} from "./enemy-models";
export type { BakedClip, BakedEnemy, EnemyClipName, EnemyModelEntry } from "./enemy-models";
export {
  MODEL_BONES_ENEMY_MAX,
  MODEL_ENEMY_FACE_AHEAD_MIN_M,
  MODEL_ENEMY_FILE_BYTES_MAX,
  MODEL_ENEMY_COARSE_TRIANGLES_MAX,
  MODEL_ENEMY_TRIANGLES_MAX,
  MODEL_FOOT_TOL_M,
} from "./joints";
export { assertModel, partBounds, validateModel } from "./validate";
export type { ModelCheckContext, ModelViolation } from "./validate";
export { ANIM_SLOTS, HIT_FLASH_GAIN_TIERS, createAnimator, hash01 } from "./animate";
export type { AnimProfile, Animator } from "./animate";
export type { UnlanedRecipe } from "./recipes/objects";

export { SOLENNE_MODEL } from "./recipes/goddess";
