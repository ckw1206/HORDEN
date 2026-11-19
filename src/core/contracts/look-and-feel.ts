/**
 * `core/contracts/look-and-feel` — the player look-and-feel settings' rulebook values, shared by
 * the save, the settings panel and the renderer. Presentation only: nothing here reaches the sim.
 */

/** `R-28.15` `SHAKE_INTENSITY_CHOICES`: the shake multiplier choices, off first. */
export const SHAKE_INTENSITY_CHOICES = [0, 0.5, 1] as const;

/** `R-28.15` `SHAKE_INTENSITY_DEFAULT`. */
export const SHAKE_INTENSITY_DEFAULT = 1;

/** `R-4.14` `CAM_DISTANCE_SCALE_CHOICES`: the multipliers of the rig's base distance, close to far. */
export const CAM_DISTANCE_SCALE_CHOICES = [0.8, 1, 1.25] as const;

/** `R-4.14` `CAM_DISTANCE_SCALE_DEFAULT`. */
export const CAM_DISTANCE_SCALE_DEFAULT = 1;

/** `R-29.14` `BLOOM_SETTING_DEFAULT`. */
export const BLOOM_SETTING_DEFAULT = true;

/** `R-24.16` `DAMAGE_NUMBERS_DEFAULT`. */
export const DAMAGE_NUMBERS_DEFAULT = true;

/** Clamp a shake multiplier to `[0, 1]` (`R-28.15`); a non-finite value is the default. */
export function clampShakeIntensity(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : SHAKE_INTENSITY_DEFAULT;
}

/** Clamp a camera distance multiplier to `[0.8, 1.25]` (`R-4.14`); a non-finite value is the default. */
export function clampCameraDistance(value: number): number {
  return Number.isFinite(value) ? Math.min(1.25, Math.max(0.8, value)) : CAM_DISTANCE_SCALE_DEFAULT;
}
