/**
 * `content/player` module barrel (`10-modules.md` §4.1: a module's entrypoint is
 * the `index.ts` at its directory root, and `no-deep-import-into-content` requires
 * a cross-module import to terminate here).
 *
 * This subtree owns the player's base stat record. `sim/combat`
 * and `sim/player` read it through this barrel, never by deep path — the direction
 * `AGENTS.md` §3 permits (`sim` L2 imports `content` L1), which is why the
 * rulebook's `PLAYER_BASE_HEALTH` literal is declared here and re-exported by
 * `sim/combat/health`.
 */

export { PLAYER_BASE_HEALTH, PLAYER_BASE_STATS } from "./base-stats";
export type { PlayerBaseStats } from "./base-stats";
export {
  AIR_CONTROL_ACCEL_MPSS,
  AIR_CONTROL_SPEED_MULT,
  COYOTE_TIME_S,
  DASH_CHARGES_BASE,
  DASH_CHARGE_RECHARGE_S,
  DASH_COOLDOWN_S,
  DASH_DISTANCE_M,
  DASH_DISTANCE_MAX_M,
  DASH_DURATION_S,
  DASH_RECHARGE_FLOOR_MULT,
  GRAVITY_MPSS,
  GROUND_SNAP_TOLERANCE_M,
  JUMP_BUFFER_S,
  JUMP_RELEASE_VELOCITY_MPS,
  JUMP_VELOCITY_MPS,
  PLAYER_ACCEL_MPSS,
  PLAYER_CAPSULE_HEIGHT_M,
  PLAYER_CAPSULE_RADIUS_M,
  PLAYER_DECEL_MPSS,
  PLAYER_FRICTION_MPSS,
  PLAYER_MAX_SPEED_CAP_MPS,
  PLAYER_MAX_SPEED_MPS,
  TERMINAL_FALL_MPS,
} from "./kinematics-constants";
