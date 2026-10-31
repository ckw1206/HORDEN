/**
 * `core/input` — the `InputFrame` type only (10-modules.md §3.2). Produced by
 * the L3 input service, consumed by the sim; declared at L0 so both may import
 * it downward (AGENTS.md §3). No sampling, no key handling — those are L3's.
 */

import type { Vec2 } from "@/core/math";

/**
 * The button bitfield layout, fixed by R-14.6 / `02` §3.5. Each action is one
 * bit position; the same layout applies to both `buttons` and `pressed`. The
 * numeric values are derived from the bit positions rather than copied from
 * the rule, so the layout has one owner and no restated literal.
 */
export const INPUT_BUTTON = {
  JUMP: 1 << 0,
  DASH: 1 << 1,
  ULTIMATE: 1 << 2,
  LOCK_ON: 1 << 3,
  INTERACT: 1 << 4,
} as const;

/**
 * One rendered frame of input, exactly as authored in R-14.6 and restated as
 * the consumer interface in `02` §3.5 (no new fields). Consumed by the sim, one
 * frame per rendered frame; every tick in a frame consumes the same latched
 * frame.
 */
export interface InputFrame {
  /** Strafe `x` (-1..1) and forward `y` (-1..1), already dead-zoned and clamped (R-14.6). */
  move: Vec2;
  /** Camera yaw in radians at frame time (R-14.7). */
  aimYaw: number;
  /** Camera pitch in radians. */
  aimPitch: number;
  /** u16 bitfield of held buttons, layout per `INPUT_BUTTON` (R-14.6). */
  buttons: number;
  /** u16 rising-edge bits this frame, same layout as `buttons` (R-14.6, R-18.2). */
  pressed: number;
  /** Monotonic u32 frame sequence, for replay (R-14.6). */
  seq: number;
}
