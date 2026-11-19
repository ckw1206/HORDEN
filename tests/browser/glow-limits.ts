/** The R-29.9 effect-legibility limits, shared by `glow-grading.spec.ts` and the rulebook pin test. */
export const LIMITS = {
  /** `FX_HUE_SHIFT_MAX_DEG`: the most an effect region's mean hue may move from the before value. */
  hueShiftMaxDeg: 25,
  /** `FX_SAT_RETAIN_MIN`: the least share of the before saturation an effect region keeps. */
  satRetainMin: 0.8,
  /** `FX_WHITE_MAX_FRAC`: the most effect pixels that may be near white. */
  whiteMaxFrac: 0.05,
  /** `FX_PLAYER_CONTRAST_RETAIN_MIN`: the least share of its own contrast the player keeps inside an effect. */
  playerContrastRetainMin: 0.6,
  /** `GRADE_ASHEN_LUMA_RETAIN_MIN`: the least share of its before brightness Ashen keeps. */
  ashenLumaRetainMin: 0.85,
} as const;
