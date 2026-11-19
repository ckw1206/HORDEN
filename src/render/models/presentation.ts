/**
 * `render/models/presentation` — the presentation tunables of `09` §10.10. L4, headless.
 *
 * These have no rulebook ID (`09` §10.10 registers them as presentation tunables, in the
 * register of `PRES_MESH_VARIANTS_MAX`); each value is the table row of that section.
 * Presentation only: nothing here reaches the simulation (`R-2.12`).
 */

/** `PRES_TOON_BANDS`: discrete light bands in the ramp. */
export const PRES_TOON_BANDS = 3;

/**
 * `R-29.5` `TOON_RAMP_SHADOW`, `TOON_RAMP_MID`, `TOON_RAMP_LIT`: the ramp's texel values, one per
 * band, dark to light (`09` §10.10 `PRES_TOON_BANDS` row).
 */
export const PRES_TOON_RAMP: readonly number[] = [0.3, 0.65, 1.0];

/** `R-29.5` `RIM_STRENGTH` (`PRES_RIM_STRENGTH`): the rim term's weight. */
export const PRES_RIM_STRENGTH = 0.35;

/** `PRES_OUTLINE_WIDTH_M`: the unit outline width, metres. */
export const PRES_OUTLINE_WIDTH_M = 0.035;

/** `PRES_OUTLINE_WIDTH_BOSS_M`: the boss outline width, metres. */
export const PRES_OUTLINE_WIDTH_BOSS_M = 0.06;

/** `PRES_GRASS_TUFT_MAX`: the most grass tufts instanced. */
export const PRES_GRASS_TUFT_MAX = 600;

/** `PRES_BOB_AMP_FRAC`: idle bob amplitude as a share of height. */
export const PRES_BOB_AMP_FRAC = 0.03;

/** `PRES_WALK_SQUASH_FRAC`: walk squash-and-stretch amplitude. */
export const PRES_WALK_SQUASH_FRAC = 0.1;

/** `PRES_LEAN_MAX_DEG`: the most a model leans toward its heading, degrees. */
export const PRES_LEAN_MAX_DEG = 10;

/** `PRES_HIT_FLASH_S`: how long a hit flash lasts, seconds. */
export const PRES_HIT_FLASH_S = 0.08;

/** `PRES_SPAWN_POP_S`: how long a new model takes to grow from nothing, seconds. */
export const PRES_SPAWN_POP_S = 0.2;

/** `PRES_HIT_PUNCH_FRAC`: how far a hit squashes a model at the start of its flash. */
export const PRES_HIT_PUNCH_FRAC = 0.15;

/** `PRES_WADDLE_MAX_DEG`: the most a walking model rolls side to side, degrees. */
export const PRES_WADDLE_MAX_DEG = 6;

/** `R-28.5` `RECOIL_S`: how long a hit's recoil and squash last, seconds. */
export const RECOIL_S = 0.22;

/** `R-28.6` `YAW_SMOOTH_S`: the time constant of an enemy's turn spring, seconds. */
export const YAW_SMOOTH_S = 0.08;

/** `R-28.6` `YAW_RATE_MAX_DEG_S`: the fastest an enemy turns, degrees per second. */
export const YAW_RATE_MAX_DEG_S = 630;

/** `R-28.6` `YAW_DEADZONE_DEG`: a heading change smaller than this does not retarget the turn, degrees. */
export const YAW_DEADZONE_DEG = 3;
