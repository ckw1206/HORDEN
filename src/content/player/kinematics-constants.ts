/**
 * `content/player/kinematics-constants` — the rulebook literals of the kinematic player
 * controller (`R-2.5`, `R-2.7`, `R-3.1`–`R-3.9`), each pinned to its rule by
 * `tests/unit/player/kinematics-constants.test.ts`. Declared here so the controller and its
 * tests read one definition (`AGENTS.md` §1). `MAX_STEP_HEIGHT_M` and `JUMP_APEX_HEIGHT_M`
 * (`R-2.5`, `R-3.6`) are declared in `content/hazards`; `DASH_IFRAME_WINDOW_S` (`R-3.8`) in
 * `sim/combat/health`.
 */

/** `R-3.1` — base ground speed, m/s. */
export const PLAYER_MAX_SPEED_MPS = 6.0;
/** `R-3.1` — clamp on `PLAYER_MAX_SPEED_MPS × (1 + ΣmoveSpeedPct)`, m/s. */
export const PLAYER_MAX_SPEED_CAP_MPS = 14.0;
/** `R-3.2` — acceleration toward the desired velocity, m/s². */
export const PLAYER_ACCEL_MPSS = 42.0;
/** `R-3.2` — deceleration when input opposes velocity, m/s². */
export const PLAYER_DECEL_MPSS = 34.0;
/** `R-3.2` — decay to zero with no input, m/s². */
export const PLAYER_FRICTION_MPSS = 26.0;
/** `R-3.4` — acceleration cap while airborne, m/s². */
export const AIR_CONTROL_ACCEL_MPSS = 18.0;
/** `R-3.4` — airborne horizontal speed target as a fraction of ground speed. */
export const AIR_CONTROL_SPEED_MULT = 0.85;
/** `R-3.5` — gravity, m/s² (negative is down). */
export const GRAVITY_MPSS = -22.0;
/** `R-3.5` — terminal fall speed, m/s. */
export const TERMINAL_FALL_MPS = 40.0;
/** `R-3.6` — instant upward velocity of a jump, m/s. */
export const JUMP_VELOCITY_MPS = 8.9;
/** `R-3.6` — grace after leaving a surface in which a jump is still legal, s. */
export const COYOTE_TIME_S = 0.1;
/** `R-3.6` — how long a jump press stays pending before landing, s. */
export const JUMP_BUFFER_S = 0.12;
/** `R-3.7` — upward velocity cap applied on early jump release, m/s. */
export const JUMP_RELEASE_VELOCITY_MPS = 3.0;
/** `R-3.8` — distance covered by one dash, m. */
export const DASH_DISTANCE_M = 5.5;
/** `R-3.18` — the longest a `dashDistancePct` bonus can make the dash or blink, m. */
export const DASH_DISTANCE_MAX_M = 8.0;
/** `R-3.8` — dash duration, s. */
export const DASH_DURATION_S = 0.2;
/** `R-3.8`, `R-3.16` — the base charge's recharge, s (one timer with `DASH_CHARGE_RECHARGE_S`). */
export const DASH_COOLDOWN_S = 2.5;
/** `R-3.8` — dash charges the player starts with. */
export const DASH_CHARGES_BASE = 1;
/** `R-3.8`, `R-3.16` — seconds for the chained timer to grant one charge. */
export const DASH_CHARGE_RECHARGE_S = 2.5;
/** `R-3.16` — the recharge period never falls below this fraction of the base. */
export const DASH_RECHARGE_FLOOR_MULT = 0.5;
/** `R-2.5` — a capsule bottom this close to a surface top is grounded, m. */
export const GROUND_SNAP_TOLERANCE_M = 0.05;
/** `R-2.7` — player capsule radius, m. */
export const PLAYER_CAPSULE_RADIUS_M = 0.4;
/** `R-2.7` — player capsule height, m. */
export const PLAYER_CAPSULE_HEIGHT_M = 1.7;
