/**
 * `sim/player/kinematics` — the kinematic player controller (`R-2.9` amendment, `R-3.x`).
 * Re-exports by name only.
 */

export {
  CONTROLLER_STUNNED,
  COYOTE_TICKS,
  DASH_DURATION_TICKS,
  DASH_ENDED,
  DASH_RECHARGE_MIN_TICKS,
  DASH_RECHARGE_TICKS,
  DASH_SPEED_MPS,
  DASH_STARTED,
  JUMP_BUFFER_TICKS,
  KINEMATICS_DT_S,
  stepPlayerKinematics,
} from "./controller";
export type { KinematicBody, KinematicEnv, KinematicRow } from "./controller";
export { solidsFor } from "./solids";
