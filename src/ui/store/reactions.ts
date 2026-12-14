/**
 * `ui/store/reactions` — the HUD's reaction view-model (`08` §6.9, `R-28.13`): the fields the
 * hurt vignette, the low-health pulse, the level flash and the off-screen threat arrows read.
 * L5, headless. Each field is a projection of data the run already publishes: a hit the player took
 * (an event), the level reached (an event), the projection's own `hp` and `hpMax`, and the
 * snapshot's boss and elite rows with the camera's yaw. The run owner (`app/run`) builds it; the
 * HUD only draws it, and nothing here is per-frame UI state: an element replays its animation when
 * a sequence number changes, and the arrows are re-published only when one moves a whole step.
 */

/** `R-28.13` `HUD_HURT_FLASH_S`, seconds: the hurt vignette's life. */
export const HUD_HURT_FLASH_S = 0.45;
/** `R-28.13` `HUD_HURT_MIN_STRENGTH`: the weakest vignette, `0..1`. */
export const HUD_HURT_MIN_STRENGTH = 0.35;
/** `R-28.13` `HUD_HURT_FULL_FRACTION`: the share of maximum health in one hit that draws the full vignette. */
export const HUD_HURT_FULL_FRACTION = 0.25;
/** `R-28.13` `HUD_LOW_HEALTH_FRACTION`: at or below this share of maximum health the edge pulses. */
export const HUD_LOW_HEALTH_FRACTION = 0.3;
/** `R-28.13` `HUD_LOW_HEALTH_PULSE_S`, seconds: one pulse. */
export const HUD_LOW_HEALTH_PULSE_S = 1.2;
/** `R-28.13` `HUD_LEVEL_FLASH_S`, seconds: the level and XP element's flash. */
export const HUD_LEVEL_FLASH_S = 0.6;
/** `R-28.13` `THREAT_ARROW_MIN_DIST_M`, metres: a boss or elite this far away gets an arrow. */
export const THREAT_ARROW_MIN_DIST_M = 24;
/** `R-28.13` `THREAT_ARROW_OFFSCREEN_DEG`, degrees: a boss or elite this far off the camera's heading gets one. */
export const THREAT_ARROW_OFFSCREEN_DEG = 50;
/** `R-28.13` `THREAT_ARROW_MAX`: arrows shown at once (the nearest). */
export const THREAT_ARROW_MAX = 3;
/** `R-28.13` `THREAT_ARROW_QUANTUM_DEG`, degrees: an arrow's bearing is published in steps of this. */
export const THREAT_ARROW_QUANTUM_DEG = 4;
/** `R-28.13` `THREAT_ARROW_PUBLISH_S`, seconds: the arrows are published at most this often. */
export const THREAT_ARROW_PUBLISH_S = 0.066;
/** `R-28.13` `HUD_NARROW_PX`: below this viewport width the dock fits the window instead of its 620 px floor. */
export const HUD_NARROW_PX = 670;

/**
 * What the presentation is holding back from the player for a beat (`R-28.9`, `R-28.12`), or
 * `loading` while the run waits for its models before its first frame (D-704).
 */
export type PresentationHold = "none" | "level_up" | "run_end" | "loading";

/** One off-screen arrow. */
export interface ThreatArrow {
  /** The threat's packed handle, so React keeps the element while the threat lives. */
  readonly id: number;
  readonly kind: "boss" | "elite";
  /** Where it lies on the screen's rim: 0 is straight up, clockwise positive, degrees `[0, 360)`. */
  readonly angleDeg: number;
}

/** The HUD reaction view-model. Replaced, never mutated. */
export interface HudReactions {
  /** Counts up on each hit the player takes; the vignette replays when it changes. */
  readonly hurtSeq: number;
  /** The last hit's strength, `HUD_HURT_MIN_STRENGTH..1` (`0` before any hit). */
  readonly hurtStrength: number;
  /** Counts up on each level reached; the level element's flash replays when it changes. */
  readonly levelSeq: number;
  readonly threats: readonly ThreatArrow[];
}

/** No reaction yet. */
export const EMPTY_REACTIONS: HudReactions = Object.freeze({
  hurtSeq: 0,
  hurtStrength: 0,
  levelSeq: 0,
  threats: Object.freeze([]) as readonly ThreatArrow[],
});

/** `R-28.13`: the strength of the vignette for a hit of `amount` against `hpMax`. */
export function hurtStrength(amount: number, hpMax: number): number {
  if (!(amount > 0) || !(hpMax > 0)) return 0;
  const f = amount / (hpMax * HUD_HURT_FULL_FRACTION);
  const strength = HUD_HURT_MIN_STRENGTH + (1 - HUD_HURT_MIN_STRENGTH) * (f > 1 ? 1 : f);
  return strength > 1 ? 1 : strength;
}

/** `R-28.13`: whether the low-health pulse is on: alive, and at or below the fraction of maximum health. */
export function isLowHealth(hp: number, hpMax: number): boolean {
  return hp > 0 && hpMax > 0 && hp / hpMax <= HUD_LOW_HEALTH_FRACTION;
}

/**
 * `R-28.13`: the bearing of a threat at `(dx, dz)` from the player, on a screen whose camera
 * looks along `(sin yaw, cos yaw)` (`R-4.1`): `0°` up the screen, clockwise positive, in `[0, 360)`.
 */
export function threatBearingDeg(dx: number, dz: number, yaw: number): number {
  const ahead = dx * Math.sin(yaw) + dz * Math.cos(yaw);
  const right = -dx * Math.cos(yaw) + dz * Math.sin(yaw);
  const deg = (Math.atan2(right, ahead) * 180) / Math.PI;
  const wrapped = ((deg % 360) + 360) % 360;
  // A bearing a rounding error short of a full turn is straight up.
  return wrapped > 360 - 1e-9 ? 0 : wrapped;
}

/** `R-28.13`: whether a threat at `distM` and `bearingDeg` is off the screen enough to get an arrow. */
export function threatIsOffScreen(distM: number, bearingDeg: number): boolean {
  const off = bearingDeg > 180 ? 360 - bearingDeg : bearingDeg;
  return distM >= THREAT_ARROW_MIN_DIST_M || off > THREAT_ARROW_OFFSCREEN_DEG;
}

/** `R-28.13`: a bearing snapped to `THREAT_ARROW_QUANTUM_DEG`. */
export function quantizeBearingDeg(bearingDeg: number): number {
  const q = Math.round(bearingDeg / THREAT_ARROW_QUANTUM_DEG) * THREAT_ARROW_QUANTUM_DEG;
  return q >= 360 ? q - 360 : q;
}
