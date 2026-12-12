// `render/effects` barrel (10-modules.md §13): the skill effect sets, the shape union and the
// pool (`22`, R-25.1–R-25.7).
export {
  DASH_CUE_S,
  LEVEL_UP_BURST_S,
  LOOT_COLLECT_S,
  PICKUP_SPARKLE_S,
  STATUS_BURST_S,
  PHASE_CAST,
  PHASE_IMPACT,
  PHASE_LINGER,
  PHASE_TRAVEL,
  POOL_SKILL_VFX_CAPACITY,
  VFX_ATLAS_PX,
  VFX_CAST_MAX_S,
  VFX_COLOURS,
  VFX_COLOUR_TOKENS,
  FLIPBOOK_ATLAS_PX,
  MARK_LIVE_MAX,
  MARK_S,
  SOFT_FADE_M,
  FLIPBOOK_CELL_PX,
  FLIPBOOK_FPS_MAX,
  FLIPBOOK_FRAMES_MAX,
  FLIPBOOK_PAD_PX,
  FX_CORE_GAIN,
  FX_CORE_WHITE,
  VFX_IMPACT_COALESCE_S,
  VFX_IMPACT_MAX_S,
  VFX_INSTANCES_PER_SET_MAX,
  VFX_LAYERS_MAX,
  VFX_PARTS_MAX,
  VFX_PRIM_INSTANCES_PER_EFFECT_MAX,
  VFX_PRIM_KINDS,
  VFX_LINGER_MAX_S,
  VFX_ULT_CAST_MAX_S,
  VFX_ULT_IMPACT_MAX_S,
  VFX_ULT_LINGER_MAX_S,
  VFX_ULT_PARTS_MAX,
  VFX_ULT_TRAVEL_MAX_S,
  VFX_ULT_DRAW_CALLS_MAX,
  VFX_ULT_LIGHTS_MAX,
  VFX_ULT_SHOCKWAVES_MAX,
  VFX_ULT_STAGE_LINGER_MAX_S,
  VFX_LOW_PARTICLE_FRAC,
  VFX_DISTORT_SCALE,
  RING_INNER,
  VFX_PHASES,
  VFX_REDUCED_FLASH_MULT,
  VFX_SKILL_CPU_MS,
  VFX_SKILL_DRAW_CALLS_MAX,
  VFX_SKILL_LIVE_MAX,
} from "./constants";
export { createAttachedBodies } from "./attached";
export {
  ARROW_ATTRIBUTE_GLOW,
  ARROW_GLOW_HEX,
  ARROW_GLOW_RGB,
  arrowGlowFor,
  arrowGlowIndex,
} from "./arrow-glow";
export { FLIP, FLIP_FRAMES, VFX_FLIPS } from "./layer";
export { VFX_LOOKS, castLayers, hitLayers, withLooks } from "./looks";
export type { AttachedBodies } from "./attached";
export type { VfxColourToken, VfxPhase } from "./constants";
export { PRIM_AXIS, VFX_BURSTS, VFX_MUZZLES, VFX_PRIMS, VFX_SHAPES, VFX_SPRITES } from "./shapes";
export type { Layer, ShapeDef, VfxPrim, VfxShapeKey } from "./shapes";
export {
  VFX_SETS,
  clearSkillsMaxed,
  baseSetIndex,
  colourTokenOfElement,
  liveSetIndex,
  setSkillMaxed,
  vfxSetIndex,
} from "./sets";
export type { VfxLinger, VfxSetDef } from "./sets";
export { createEffectPool } from "./pool";
export type { EffectPool } from "./pool";
export {
  FX_FLOATS,
  MATRIX_FLOATS,
  RGB_FLOATS,
  SET_REACH,
  SIZE_BOOST,
  VFX_SHAPE_KEYS,
  layersOf,
  layoutAttached,
  layoutEffects,
  layoutWisps,
  shapeIndex,
} from "./layout";
export {
  DASH_SET,
  LEVEL_UP_SET,
  PICKUP_SET,
  STATUS_SET,
  SYSTEM_SET,
  SET_ATTACHED,
  playMark,
  playCast,
  playCritBurst,
  playDashCue,
  playDeathPuff,
  playImpact,
  playLevelUpBurst,
  playLootCollect,
  playPickupSparkle,
  playStatusBurst,
  playLinger,
  playLingerAtCast,
} from "./play";
export {
  FLIPBOOK_LAYOUT,
  SPRITE_CELL_PX,
  SPRITE_GRID,
  SPRITE_LAYERS,
  SPRITE_LAYOUT,
  createSpriteAtlas,
  fillSpriteAtlas,
  loadSpriteAtlas,
  splitAtlasLayers,
} from "./atlas";
export type { AtlasLayout } from "./atlas";
export { createEffectMesh } from "./mesh";
export type { EffectMesh } from "./mesh";
export {
  STATUS_KINDS,
  STATUS_LOOKS,
  STATUS_FX_LIVE_MAX,
  STATUS_FX_PER_ENTITY_MAX,
  STATUS_FX_RANGE_M,
} from "./status-looks";
export type { StatusLook } from "./status-looks";
export { createStatusFx } from "./status-fx";
export { STATUS_LAYER_PARTS, createStatusLayers } from "./status-layers";
export { createStatusShells } from "./status-shell";
export type { ShellSink, StatusShells } from "./status-shell";
export type { StatusLayerBuffers, StatusLayerSource, StatusLayers } from "./status-layers";
export {
  STATUS_MOMENT,
  STATUS_MOMENT_SET,
  STATUS_SHATTER_S,
  STATUS_TICK_PUFF_S,
  playStatusMoment,
} from "./status-moments";
export {
  STUN_ICON_SIZE_M,
  STUN_PULSE_PERIOD_TICKS,
  STUN_TINT_MULT,
  stunPulsePeriod,
  stunStrength,
  stunTintAt,
} from "./stun-look";
export type { StatusFx, StatusFrame, StatusGlow, StatusTintTarget } from "./status-fx";
export { ULT_DEFS, ultEndS, ultImpactAtS, ultIndex } from "./ult-data";
export type { UltDef, UltTimeline } from "./ult-data";
export { loadUltAssets } from "./ult-assets";
export { createUltShared, rampOf, ULT_RAMPS } from "./ult-material";
export type { UltRamp, UltShared } from "./ult-material";
export { ULT_BUILDERS, createUltStage } from "./ult-stage";
export type { UltStage } from "./ult-stage";
export type { UltAssets, UltBuilder, UltCast, UltFx, UltFxEnv, UltPost } from "./ult-fx";
export { SKILL_FX_DEFS, SKILL_FX_LAYERS_MAX, skillFxIndex } from "./skill-fx-data";
export type { SkillFxDef, SkillRampKey } from "./skill-fx-data";
export { SKILL_BUILDERS, createSkillStage } from "./skill-stage";
export type { SkillPost, SkillStage } from "./skill-stage";
export { SKILL_RAMPS, skillRamp } from "./skill-kit";
export type { InstLayer, SkillBuilder, SkillEnv, SkillFx } from "./skill-kit";
export {
  HIT_LAG_MAX_S,
  createHitLagQueue,
  hitLagOf,
  type HeldHit,
  type HitLagQueue,
} from "./hit-lag";
export {
  IMPACT_BUDGET_MAX,
  IMPACT_BUDGET_MIN,
  IMPACT_CROWD_FULL,
  IMPACT_CROWD_THIN,
  createImpactBudget,
  impactBudgetFor,
  type ImpactBudget,
} from "./impact-budget";
