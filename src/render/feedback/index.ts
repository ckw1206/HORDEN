// `render/feedback` barrel (10-modules.md §13, §4.1): combat feedback, damage numbers and the
// XP orb tiers (`09` §15, R-24.1–R-24.5).
export {
  ATLAS_COLS,
  CRIT_BURST_S,
  ESSENCE_WISP_FLIGHT_S,
  ESSENCE_WISP_LIVE_MAX,
  ESSENCE_WISP_TIER_LARGE,
  ESSENCE_WISP_TIER_MEDIUM,
  PRES_DMG_NUM_AGGREGATE_S,
  DMG_NUM_CRIT_SCALE,
  DMG_NUM_HEIGHT_M,
  DMG_NUM_JITTER_M,
  DMG_NUM_PLAYER_SCALE,
  FEEDBACK_COLORS,
  GLYPHS,
  MAX_GLYPHS,
  NUMBER_KIND,
  PERF_DAMAGE_NUMBERS_LIVE_MAX,
  POOL_DAMAGE_NUMBER_CAPACITY,
  XP_ORB_COLORS,
  XP_ORB_SCALE,
  elementTint,
  fadeAlpha,
  jitterM,
  numberStyle,
  popFactor,
  writeAmountGlyphs,
  writeEvadeGlyphs,
  xpOrbTier,
} from "./rules";
export type { NumberKind, NumberStyle } from "./rules";
export { GLYPH_FLOATS, createDamageNumberPool } from "./damage-numbers";
export type { DamageNumberPool, HeadLookup, HeadPoint } from "./damage-numbers";
export {
  WISP_ARC_M,
  WISP_HALO_SCALE,
  WISP_PULSE_AMP,
  WISP_PULSE_HZ,
  WISP_SIZE_M,
  WISP_TRAIL_ORBS,
  createWispPool,
  wispTier,
} from "./wisps";
export type { WispPool } from "./wisps";
export { NUMBER_ATLAS_CELL_PX, createNumberMesh } from "./number-mesh";
export type { NumberMesh } from "./number-mesh";
