/**
 * `core/contracts/camera` — the camera values that `services/input` (L3) and `render` (L4)
 * must agree on, so they live below both (`AGENTS.md` §3): one owner, imported downward.
 *
 * `09` §5.3 puts the pitch accumulator in `services/input` and has the renderer read
 * `InputFrame.aimPitch`. If the accumulator started at 0 while the renderer assumed another
 * pitch before the first frame, the camera would jump on the first sample; both therefore
 * start from this one value.
 */

/**
 * Pitch, radians, the camera holds before the player has moved the mouse (30°, looking down
 * on the player). `R-4.2` fixes only the clamp `[CAM_PITCH_MIN_RAD, CAM_PITCH_MAX_RAD]`, so
 * this value has no rule ID: it is a presentation choice (`09` §5.3, §8.3 readability) for the
 * owner to confirm. It lies inside the clamp.
 */
export const DEFAULT_CAMERA_PITCH_RAD = (30 * Math.PI) / 180;

/**
 * `R-4.2` — the lower bound of the pitch clamp, radians. `services/input` clamps its
 * accumulator to it and `render` clamps the rig to it, so both bind to the one value.
 */
export const CAM_PITCH_MIN_RAD = (-35 * Math.PI) / 180;

/**
 * `R-4.2` — the upper bound of the pitch clamp, radians. `services/input` clamps its
 * accumulator to it and `render` clamps the rig to it, so both bind to the one value.
 */
export const CAM_PITCH_MAX_RAD = (65 * Math.PI) / 180;
