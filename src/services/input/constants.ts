/**
 * `services/input` — the key map and the camera-look constants (`08` §10.2, R-4.2).
 * Data only; `input-service.ts` reads it. Keys are matched on `KeyboardEvent.code`
 * (physical position), so WASD stays WASD on a non-QWERTY layout.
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

/**
 * The gameplay key map, `KeyboardEvent.code` → bit (`08` §10.2). The arrow keys are
 * not gameplay keys (the table binds them to level-up focus, owned by the UI), and
 * `INTERACT` and `LOCK_ON` are bound to no key (`08` §10.2: no MVP action consumes
 * them; lock-on deferred, `01` Deferred item 16). An unbound bit stays in
 * `BUTTON_MASK`: the mask is the bit contract (`02` §3.5), not the key map.
 */
export const KEY_BINDINGS: ReadonlyMap<string, number> = new Map<string, number>([
  ["KeyW", MOVE_BIT.FORWARD],
  ["KeyS", MOVE_BIT.BACK],
  ["KeyA", MOVE_BIT.LEFT],
  ["KeyD", MOVE_BIT.RIGHT],
  ["Space", INPUT_BUTTON.JUMP],
  ["ShiftLeft", INPUT_BUTTON.DASH],
  ["KeyR", INPUT_BUTTON.ULTIMATE],
]);

/** R-4.2: the lower pitch clamp, −35°, in radians. */
export const CAM_PITCH_MIN_RAD = (-35 * Math.PI) / 180;
/** R-4.2: the upper pitch clamp, +65°, in radians. */
export const CAM_PITCH_MAX_RAD = (65 * Math.PI) / 180;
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
