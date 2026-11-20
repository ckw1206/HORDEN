/**
 * `services/input` — the movement bits and the camera-look constants (`08` §10.2; R-4.2's
 * `camSensitivity` setting — the R-4.2 pitch clamp lives in `core/contracts`).
 * Data only; `input-service.ts` reads it. The key map itself is `action-bindings.ts`, the one
 * bindings table (R-33.6); keys are matched on `KeyboardEvent.code` (physical position), so WASD
 * stays WASD on a non-QWERTY layout.
 */

import { CAM_SENSITIVITY_RANGE } from "@/core/contracts";
import { INPUT_BUTTON } from "@/core/input";

/** Movement direction bits. They live above the `INPUT_BUTTON` bits so one mask holds every bound key. */
export const MOVE_BIT = {
  FORWARD: 1 << 8,
  BACK: 1 << 9,
  LEFT: 1 << 10,
  RIGHT: 1 << 11,
} as const;

/** Every bit that is a button on the `InputFrame` (`INPUT_BUTTON`), as opposed to a movement direction. */
export const BUTTON_MASK =
  INPUT_BUTTON.JUMP |
  INPUT_BUTTON.DASH |
  INPUT_BUTTON.ULTIMATE |
  INPUT_BUTTON.LOCK_ON |
  INPUT_BUTTON.INTERACT;

/** R-4.2: the `camSensitivity` range, lower bound. */
export const CAM_SENSITIVITY_MIN = CAM_SENSITIVITY_RANGE.min;
/** R-4.2: the `camSensitivity` range, upper bound. */
export const CAM_SENSITIVITY_MAX = CAM_SENSITIVITY_RANGE.max;
/** R-4.2: the `camSensitivity` default. */
export const CAM_SENSITIVITY_DEFAULT = 1.0;

/**
 * Radians of yaw or pitch per pixel of pointer delta at `camSensitivity` 1.0.
 * R-4.2 says sensitivity *scales* the deltas but states no base rate, so this is an
 * implementation default (about 0.14° per pixel) held in one place until the
 * rulebook names one.
 */
export const LOOK_RAD_PER_PIXEL = 0.0025;

// ---- Gamepad and input method (R-33.x, provisional: values tuned in the feel harness) ----

/** R-33.1: stick deflection that counts as pad activity. */
export const PAD_SWITCH_STICK = 0.5;
/** R-33.1: pointer travel inside the window that counts as mouse activity. */
export const PAD_SWITCH_MOUSE_PX = 40;
/** R-33.1: the pointer-travel window, in polled frames. */
export const PAD_SWITCH_WINDOW_FRAMES = 30;
/** R-33.1: polled frames after a switch in which the opposite switch is ignored. */
export const PAD_SWITCH_LOCKOUT_FRAMES = 30;
/** R-33.2: pads polled each frame (browser pad indices 0 to 3). */
export const PAD_SLOTS = 4;
/** R-33.3: stick deflection that reads as full. */
export const PAD_STICK_OUTER = 0.95;
/** R-33.3: the pad deadzone range. */
export const PAD_DEADZONE_RANGE = { min: 0.05, max: 0.4 } as const;
/** R-33.3: the response curve choices as blend weights. */
export const PAD_CURVE_CHOICES = { linear: 0, smooth: 0.5, precise: 1 } as const;
/** R-33.3: the default curve. */
export const PAD_CURVE_DEFAULT = PAD_CURVE_CHOICES.smooth;
/** R-33.4: look rate at full deflection and sensitivity 1, radians per second. */
export const PAD_LOOK_RATE_RAD_S = 3.0;
/** R-33.4: pitch rate as a share of the yaw rate. */
export const PAD_PITCH_RATE_RATIO = 0.6;
/** R-33.4: the look sensitivity range and its default. */
export const PAD_LOOK_SENS_RANGE = { min: 0.25, max: 3.0 } as const;
export const PAD_LOOK_SENS_DEFAULT = 1.0;
/** R-33.5: trigger value that presses, and the lower value that releases. */
export const PAD_TRIGGER_PRESS = 0.5;
export const PAD_TRIGGER_RELEASE = 0.35;
/** R-33.9: USB vendor ids that pick a glyph family. */
export const PAD_VENDOR_SONY = 0x054c;
export const PAD_VENDOR_MICROSOFT = 0x045e;
export const PAD_VENDOR_NINTENDO = 0x057e;
/** R-33.9: the glyph families and the style default. */
export const PAD_GLYPH_FAMILIES = ["letters", "swapped", "plain"] as const;
export const PAD_GLYPH_STYLE_DEFAULT = "auto";
/** R-33.10: menu stick press and release deflections, and the repeat delay and period in polled frames. */
export const PAD_NAV_STICK_PRESS = 0.6;
export const PAD_NAV_STICK_RELEASE = 0.4;
export const PAD_NAV_REPEAT_DELAY_FRAMES = 24;
export const PAD_NAV_REPEAT_FRAMES = 6;
/** R-33.16: how far from centre an unmapped XInput pad's hat axis presses its d-pad direction. */
export const PAD_XINPUT_HAT_PRESS = 0.5;
/** R-33.19: both raw axes 4 and 5 at or below this mark a standard xpad-class pad's trigger axes at rest. */
export const PAD_TRIGGER_AXIS_REST = -0.9;
/** R-33.15: how far below the mouse, in percent of directional casts per minute, the pad may fall before P3 builds aim assist. */
export const PAD_ASSIST_TRIGGER_GAP_PCT = 5;
/** R-33.15: the paired seeds (1 to this number) the aim measurement runs; the verdict is the lower bound of the 95% interval over them. */
export const PAD_ASSIST_MEASURE_SEEDS = 120;
/** R-14.6: the smallest nonzero `move` magnitude the producers may emit. */
export const INPUT_DEADZONE = 0.15;
/** R-33.3: the pad deadzone default, by reference to R-14.6. */
export const PAD_DEADZONE_DEFAULT = INPUT_DEADZONE;
