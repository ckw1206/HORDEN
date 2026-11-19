// `render/effects` barrel (10-modules.md §13): the skill effect sets, the shape union and the
// pool (`22`, R-25.1–R-25.7).
export {
  PHASE_CAST,
  PHASE_IMPACT,
  PHASE_LINGER,
  PHASE_TRAVEL,
  POOL_SKILL_VFX_CAPACITY,
  VFX_ATLAS_PX,
  VFX_CAST_MAX_S,
  VFX_COLOURS,
  VFX_COLOUR_TOKENS,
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
  VFX_PHASES,
  VFX_REDUCED_FLASH_MULT,
  VFX_SKILL_CPU_MS,
  VFX_SKILL_DRAW_CALLS_MAX,
  VFX_SKILL_LIVE_MAX,
} from "./constants";
export type { VfxColourToken, VfxPhase } from "./constants";
export { PRIM_AXIS, VFX_BURSTS, VFX_MUZZLES, VFX_PRIMS, VFX_SHAPES, VFX_SPRITES } from "./shapes";
export type { Layer, ShapeDef, VfxPrim, VfxShapeKey } from "./shapes";
export { VFX_SETS, colourTokenOfElement, vfxSetIndex } from "./sets";
export type { VfxLinger, VfxSetDef } from "./sets";
export { createEffectPool } from "./pool";
export type { EffectPool } from "./pool";
export {
  FX_FLOATS,
  MATRIX_FLOATS,
  RGB_FLOATS,
  VFX_SHAPE_KEYS,
  layersOf,
  layoutEffects,
  layoutWisps,
  shapeIndex,
} from "./layout";
export {
  SYSTEM_SET,
  playCast,
  playCritBurst,
  playDeathPuff,
  playImpact,
  playLinger,
  playLingerAtCast,
} from "./play";
export { createEffectMesh } from "./mesh";
export type { EffectMesh } from "./mesh";
