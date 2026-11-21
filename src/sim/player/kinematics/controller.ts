/**
 * `sim/player/kinematics/controller` — the custom kinematic player controller
 * (`R-2.9` amendment, `R-3.1`–`R-3.10`, `R-3.14`–`R-3.17`, `R-2.13`).
 *
 * One call advances the player one fixed tick in `R-3.14`'s order: (1) read the frame, (2)
 * stun/freeze gating, (3) dash state, (4) integrate the desired horizontal velocity, (5)
 * gravity and jump, (6) move-and-collide (X, then Z, then Y, each a continuous sweep), (7)
 * ground snap. State lives on the `Player` row and on the run's body fields; the function holds
 * none.
 *
 * ## Row encoding
 *
 * `controllerState` packs the controller's discrete state: bit 0 is the **stunned** flag
 * (`R-8.9`, written by whoever applies a stun), and the rest is `seq + 1` of the last frame
 * whose `pressed` edges were read. The latched frame repeats for every tick of a render frame
 * (`R-14.6`), so an edge is honoured on the first tick that sees a new `seq` only
 * (`DECISIONS.md` D-110).
 *
 * ## Determinism (`R-16.6`)
 *
 * `+ - * /`, comparisons and `Math.sqrt` only, plus `sin`/`cos` for the aim direction (`R-14.7`).
 * No clock, no randomness, no iteration order. The only allocation is `clampToBounds`' result.
 */

import {
  AIR_CONTROL_ACCEL_MPSS,
  AIR_CONTROL_SPEED_MULT,
  COYOTE_TIME_S,
  DASH_CHARGE_RECHARGE_S,
  DASH_RECHARGE_FLOOR_MULT,
  GRAVITY_MPSS,
  GROUND_SNAP_TOLERANCE_M,
  JUMP_BUFFER_S,
  JUMP_RELEASE_VELOCITY_MPS,
  PLAYER_ACCEL_MPSS,
  PLAYER_CAPSULE_HEIGHT_M,
  PLAYER_CAPSULE_RADIUS_M,
  PLAYER_DECEL_MPSS,
  PLAYER_FRICTION_MPSS,
  TERMINAL_FALL_MPS,
} from "@/content/player";
import { MAX_STEP_HEIGHT_M } from "@/content/hazards";
import { LIVE_TUNING } from "@/content/tuning";
import { INPUT_BUTTON, type InputFrame } from "@/core/input";
import { moveTowards, sinCosOf, type SinCos, type Vec3 } from "@/core/math";
import { TICKS_PER_SECOND, secondsToTicks } from "@/core/time";
import {
  capsuleOverlapsSolid,
  clampToBounds,
  enemyMoveBackend,
  rampBlocks,
  sampleSupportHeight,
  sweepAxis,
  type Bounds,
  type RegionGeometry,
  type SlideOut,
  type SolidSet,
} from "@/sim/world";
import { dashStyle as defaultDashStyle } from "../dash-styles/dash";
import type { DashStyle } from "../dash-styles/types";

export { DASH_DURATION_TICKS, DASH_SPEED_MPS } from "../dash-styles/dash";

/** One fixed timestep in seconds (`R-1.1`). */
export const KINEMATICS_DT_S = 1 / TICKS_PER_SECOND;

/** `R-3.6` — coyote window in ticks. */
export const COYOTE_TICKS = secondsToTicks(COYOTE_TIME_S);
/** `R-3.6` — jump buffer in ticks. */
export const JUMP_BUFFER_TICKS = secondsToTicks(JUMP_BUFFER_S);
/** `R-3.16` — the chained recharge timer's period in ticks. */
export const DASH_RECHARGE_TICKS = secondsToTicks(DASH_CHARGE_RECHARGE_S);
/** `R-3.16` — the shortest recharge period, in ticks. */
export const DASH_RECHARGE_MIN_TICKS = secondsToTicks(
  DASH_CHARGE_RECHARGE_S * DASH_RECHARGE_FLOOR_MULT,
);
/** {@link stepPlayerKinematics} result bit: a dash started this tick. */
export const DASH_STARTED = 1;
/** {@link stepPlayerKinematics} result bit: a dash's travel ended this tick. */
export const DASH_ENDED = 2;

/** `controllerState` bit 0: the player is stunned (`R-8.9`). */
export const CONTROLLER_STUNNED = 1;
/** `controllerState` is `flags + (seq + 1) × SEQ_UNIT`. */
const SEQ_UNIT = 2;

/** The run-body fields the controller reads and writes (a slice of `RunProgression`). */
export interface KinematicBody {
  playerX: number;
  playerY: number;
  playerZ: number;
  playerVelX: number;
  playerVelY: number;
  playerVelZ: number;
  playerGrounded: boolean;
}

/** The `Player` row columns the controller reads and writes (`PlayerRow`). */
export interface KinematicRow {
  controllerState: number;
  dashTicksLeft: number;
  dashDirX: number;
  dashDirZ: number;
  dashCharges: number;
  dashRechargeTicks: number;
  coyoteTicks: number;
  jumpBufferTicks: number;
}

/** What the tick needs from the world; one reusable object per caller. */
export interface KinematicEnv {
  solids: SolidSet;
  /**
   * The region record the solids derive from. With it and an installed move backend, each axis of
   * the horizontal step resolves in the engine's static world; without it (a pure-function
   * fixture) the stock sweep resolves it. Ramps and the ground height stay analytic either way.
   */
  region?: RegionGeometry;
  bounds: Bounds;
  /** `R-3.1` — the speed cap for this tick, m/s. */
  maxSpeed: number;
  /** `ΣbonusCharges` (`R-3.9`). */
  bonusCharges: number;
  /** `ΣdashRechargePct` (`R-3.16`). */
  dashRechargePct: number;
  /** `R-8.6` — the player is frozen. */
  frozen: boolean;
  /** `R-21.2` — the class's dash style; absent is the `R-3.8` dash. */
  dashStyle?: DashStyle;
  /**
   * `R-3.18` — the dash distance as a multiple of `DASH_DISTANCE_M`, already capped at
   * `DASH_DISTANCE_MAX_M`; absent is 1. Read only by a style that scales with it.
   */
  dashDistanceMult?: number;
  /** Per-sim scratch for the `R-3.3` direction (`SystemScratch.movement.desiredDir`). */
  desired: Vec3;
  /** Per-sim scratch for the arena clamp's input position. */
  probe: Vec3;
}

/**
 * Scratch for `sinCosOf`: written and read inside one call, never held across one, so the sims that
 * share this module cannot interleave on it.
 */
const trig: SinCos = { sin: 0, cos: 0 };

/**
 * The `R-3.3` camera-relative unit direction; zero when the input is zero. Forward is the aim
 * `(sin yaw, 0, cos yaw)` (`R-14.7`); in the right-handed, Y-up world (`R-2.1`) the camera's
 * screen-right is forward × up `= (-cos yaw, 0, sin yaw)`, so at yaw 0 screen-right is -X.
 */
function desiredInto(desired: Vec3, aimYaw: number, inputX: number, inputY: number): void {
  sinCosOf(aimYaw, trig);
  const forwardX = trig.sin;
  const forwardZ = trig.cos;
  const x = forwardX * inputY - forwardZ * inputX;
  const z = forwardZ * inputY + forwardX * inputX;
  const lengthSq = x * x + z * z;
  if (lengthSq <= 1e-12) {
    desired.x = 0;
    desired.z = 0;
    return;
  }
  const inverse = 1 / Math.sqrt(lengthSq);
  desired.x = x * inverse;
  desired.z = z * inverse;
}

/**
 * Move the body horizontally by `(dx, dz)`: X, then Z (each swept), then the arena clamp
 * (`R-2.9`). Returns whether anything stopped the move short. With `zeroVelocity` the
 * velocity into a contacted surface is removed (`R-3.10`).
 */
function sweepHorizontal(
  body: KinematicBody,
  env: KinematicEnv,
  dx: number,
  dz: number,
  zeroVelocity: boolean,
): boolean {
  const feet = body.playerY;
  const r = PLAYER_CAPSULE_RADIUS_M;
  const startX = body.playerX;
  const startZ = body.playerZ;
  const wantX = startX + dx;
  const backend = env.region === undefined ? null : enemyMoveBackend();
  const slid = env.probe as SlideOut;
  let newX: number;
  if (backend !== null) {
    backend.slidePlayerAxis(
      env.region!,
      env.bounds,
      startX,
      feet,
      startZ,
      dx,
      0,
      r,
      PLAYER_CAPSULE_HEIGHT_M,
      slid,
    );
    newX = slid.x;
  } else {
    newX = sweepAxis(
      env.solids,
      "x",
      startX,
      startZ,
      feet,
      dx,
      r,
      PLAYER_CAPSULE_HEIGHT_M,
      MAX_STEP_HEIGHT_M,
    );
  }
  if (rampBlocks(env.solids, newX, startZ, feet, r, MAX_STEP_HEIGHT_M)) newX = startX;
  const hitX = newX !== wantX;

  const wantZ = startZ + dz;
  let newZ: number;
  if (backend !== null) {
    backend.slidePlayerAxis(
      env.region!,
      env.bounds,
      newX,
      feet,
      startZ,
      0,
      dz,
      r,
      PLAYER_CAPSULE_HEIGHT_M,
      slid,
    );
    newZ = slid.z;
  } else {
    newZ = sweepAxis(
      env.solids,
      "z",
      startZ,
      newX,
      feet,
      dz,
      r,
      PLAYER_CAPSULE_HEIGHT_M,
      MAX_STEP_HEIGHT_M,
    );
  }
  if (rampBlocks(env.solids, newX, newZ, feet, r, MAX_STEP_HEIGHT_M)) newZ = startZ;
  const hitZ = newZ !== wantZ;

  const probe = env.probe;
  probe.x = newX;
  probe.y = feet;
  probe.z = newZ;
  const clamped = clampToBounds(probe, r, env.bounds);
  const clampedX = clamped.x !== newX;
  const clampedZ = clamped.z !== newZ;
  if (zeroVelocity) {
    if (hitX || clampedX) body.playerVelX = 0;
    if (hitZ || clampedZ) body.playerVelZ = 0;
  }
  body.playerX = clamped.x;
  body.playerZ = clamped.z;
  return hitX || hitZ || clampedX || clampedZ;
}

/**
 * `R-21.3` — the blink's move: the farthest of `d, d − r, d − 2r, …` along `(dirX, dirZ)`, each
 * clamped to the arena (`R-2.4`), where the capsule at its current feet height overlaps no solid
 * box and no ramp side blocks it; `0` when none does. The path between is not tested, so the
 * blink passes through obstacles, solid props and platform sides.
 */
function blinkThrough(
  body: KinematicBody,
  env: KinematicEnv,
  dirX: number,
  dirZ: number,
  distanceM: number,
): void {
  const r = PLAYER_CAPSULE_RADIUS_M;
  const feet = body.playerY;
  const b = env.bounds;
  const minX = Math.min(b.minX + r, b.maxX - r);
  const maxX = Math.max(b.minX + r, b.maxX - r);
  const minZ = Math.min(b.minZ + r, b.maxZ - r);
  const maxZ = Math.max(b.minZ + r, b.maxZ - r);
  for (let k = 0; distanceM - k * r > 0; k += 1) {
    const d = distanceM - k * r;
    let x = body.playerX + dirX * d;
    let z = body.playerZ + dirZ * d;
    x = x < minX ? minX : x > maxX ? maxX : x;
    z = z < minZ ? minZ : z > maxZ ? maxZ : z;
    if (capsuleOverlapsSolid(env.solids, x, z, feet, r, PLAYER_CAPSULE_HEIGHT_M, MAX_STEP_HEIGHT_M))
      continue;
    if (rampBlocks(env.solids, x, z, feet, r, MAX_STEP_HEIGHT_M)) continue;
    body.playerX = x;
    body.playerZ = z;
    return;
  }
}

/**
 * Advance the player one tick. Returns a bit set: {@link DASH_STARTED} on the tick a dash
 * starts, so the caller can grant the style's `R-7.5` i-frame window, and
 * {@link DASH_ENDED} on the tick its travel ends (`R-21.4`'s landing tick).
 */
export function stepPlayerKinematics(
  body: KinematicBody,
  row: KinematicRow,
  input: InputFrame,
  env: KinematicEnv,
): number {
  const dt = KINEMATICS_DT_S;
  const { desired } = env;
  const style = env.dashStyle ?? defaultDashStyle;
  // R-3.18: the style's reach scales with the run's dash distance, or not at all.
  const reach = style.scalesWithDashDistance ? (env.dashDistanceMult ?? 1) : 1;

  // (1) Read the frame. `pressed` counts only on the first tick of a new frame (`R-14.6`).
  const stored = Math.floor(row.controllerState / SEQ_UNIT);
  const flags = row.controllerState - stored * SEQ_UNIT;
  const seqKey = input.seq + 1;
  const pressed = stored === seqKey ? 0 : input.pressed;
  row.controllerState = flags + seqKey * SEQ_UNIT;
  const jumpHeld = (input.buttons & INPUT_BUTTON.JUMP) !== 0;

  // (2) Stun and freeze gating: no input-driven action, a running dash ends.
  const blocked = env.frozen || (flags & CONTROLLER_STUNNED) !== 0;
  const jumpEdge = !blocked && (pressed & INPUT_BUTTON.JUMP) !== 0;
  const dashEdge = !blocked && (pressed & INPUT_BUTTON.DASH) !== 0;
  if (blocked) {
    row.dashTicksLeft = 0;
    desired.x = 0;
    desired.z = 0;
  } else {
    desiredInto(desired, input.aimYaw, input.move.x, input.move.y);
  }
  const hasInput = desired.x !== 0 || desired.z !== 0;

  // (3) Dash state: the chained recharge timer (`R-3.16`), then the start test.
  const maxCharges = LIVE_TUNING.dashChargesBase + env.bonusCharges;
  // R-3.16: the period shrinks by `ΣdashRechargePct`, never below the floor.
  let period = Math.round(LIVE_TUNING.dashRechargeTicks * (1 - env.dashRechargePct));
  if (period < LIVE_TUNING.dashRechargeMinTicks) period = LIVE_TUNING.dashRechargeMinTicks;
  if (row.dashCharges > maxCharges) row.dashCharges = maxCharges;
  if (row.dashCharges < maxCharges) {
    if (row.dashRechargeTicks <= 0) row.dashRechargeTicks = period;
    row.dashRechargeTicks -= 1;
    if (row.dashRechargeTicks <= 0) {
      row.dashCharges += 1;
      row.dashRechargeTicks = row.dashCharges < maxCharges ? period : 0;
    }
  } else {
    row.dashRechargeTicks = 0;
  }

  let result = 0;
  if (dashEdge && row.dashTicksLeft === 0 && row.dashCharges > 0) {
    row.dashCharges -= 1;
    if (row.dashRechargeTicks <= 0) row.dashRechargeTicks = period;
    row.dashTicksLeft = style.travelTicks;
    // R-3.15: the movement direction, else the aim direction; fixed for the whole dash.
    if (hasInput) {
      row.dashDirX = desired.x;
      row.dashDirZ = desired.z;
    } else {
      sinCosOf(input.aimYaw, trig);
      row.dashDirX = trig.sin;
      row.dashDirZ = trig.cos;
    }
    result = DASH_STARTED;
    const instantM = style.instantDistanceM * reach;
    if (instantM > 0) {
      // Velocities are untouched, so the vertical velocity is kept.
      if (style.passesSolids) {
        blinkThrough(body, env, row.dashDirX, row.dashDirZ, instantM);
      } else {
        // One swept move, in capsule-radius steps so it stops at the first contact.
        const steps = Math.ceil(instantM / PLAYER_CAPSULE_RADIUS_M);
        const stepM = instantM / steps;
        for (let i = 0; i < steps; i += 1) {
          if (sweepHorizontal(body, env, row.dashDirX * stepM, row.dashDirZ * stepM, false)) break;
        }
      }
    }
    if (style.travelTicks === 0) result += DASH_ENDED;
  }
  const dashing = row.dashTicksLeft > 0;
  const wasGrounded = body.playerGrounded;

  // (4) Horizontal velocity.
  if (dashing) {
    body.playerVelX = row.dashDirX * style.speedMps * reach;
    body.playerVelZ = row.dashDirZ * style.speedMps * reach;
  } else {
    // R-3.4: airborne authority is reduced.
    const speedMult = wasGrounded ? 1 : AIR_CONTROL_SPEED_MULT;
    let rate = hasInput
      ? desired.x * body.playerVelX + desired.z * body.playerVelZ < 0
        ? PLAYER_DECEL_MPSS
        : PLAYER_ACCEL_MPSS
      : PLAYER_FRICTION_MPSS;
    if (!wasGrounded && rate > AIR_CONTROL_ACCEL_MPSS) rate = AIR_CONTROL_ACCEL_MPSS;
    if (!hasInput) {
      const speed = Math.sqrt(
        body.playerVelX * body.playerVelX + body.playerVelZ * body.playerVelZ,
      );
      if (speed > 0) {
        const scale = moveTowards(speed, 0, rate * dt) / speed;
        body.playerVelX *= scale;
        body.playerVelZ *= scale;
      }
    } else {
      const targetX = desired.x * env.maxSpeed * speedMult;
      const targetZ = desired.z * env.maxSpeed * speedMult;
      const dx = targetX - body.playerVelX;
      const dz = targetZ - body.playerVelZ;
      const distance = Math.sqrt(dx * dx + dz * dz);
      if (distance > 0) {
        const step = Math.min(distance, rate * dt) / distance;
        body.playerVelX += dx * step;
        body.playerVelZ += dz * step;
      }
    }
  }

  // (5) Jump and gravity. The buffer is set on a press and read on that tick, so a press is
  // honoured up to `JUMP_BUFFER_TICKS` ticks later; the coyote counter is `COYOTE_TICKS + 1`
  // while grounded, so a jump is legal up to `COYOTE_TICKS` ticks after leaving a surface.
  if (jumpEdge) row.jumpBufferTicks = JUMP_BUFFER_TICKS + 1;
  let grounded = wasGrounded;
  if (row.jumpBufferTicks > 0) {
    if (!dashing && !blocked && (grounded || row.coyoteTicks > 0)) {
      body.playerVelY = LIVE_TUNING.jumpVelocityMps;
      grounded = false;
      row.coyoteTicks = 0;
      row.jumpBufferTicks = 0;
    } else {
      row.jumpBufferTicks -= 1;
    }
  }
  let dy: number;
  if (dashing) {
    // R-3.17: no gravity and no release clamp; a ground dash keeps vy at 0.
    if (grounded) body.playerVelY = 0;
    dy = body.playerVelY * dt;
  } else if (grounded) {
    body.playerVelY = 0;
    dy = 0;
  } else {
    // R-3.7: releasing the key before the apex caps the upward velocity.
    if (!jumpHeld && body.playerVelY > JUMP_RELEASE_VELOCITY_MPS) {
      body.playerVelY = JUMP_RELEASE_VELOCITY_MPS;
    }
    // R-3.5: constant acceleration, positions on the exact parabola.
    const v0 = body.playerVelY;
    let v1 = v0 + GRAVITY_MPSS * dt;
    if (v1 < -TERMINAL_FALL_MPS) v1 = -TERMINAL_FALL_MPS;
    dy = 0.5 * (v0 + v1) * dt;
    body.playerVelY = v1;
  }

  // (6) Move and collide: X, then Z (each swept), then the arena clamp, then Y.
  const feet = body.playerY;
  const r = PLAYER_CAPSULE_RADIUS_M;
  const contact = sweepHorizontal(body, env, body.playerVelX * dt, body.playerVelZ * dt, true);

  // (6)/(7) Vertical move and ground snap (`R-2.5`, `R-2.13`).
  const support = sampleSupportHeight(
    env.solids,
    body.playerX,
    body.playerZ,
    r,
    feet + MAX_STEP_HEIGHT_M,
  );
  if (grounded && body.playerVelY <= 0) {
    // Step up, or step down by at most one step; further down is a fall.
    if (feet - support <= MAX_STEP_HEIGHT_M) {
      body.playerY = support;
      body.playerVelY = 0;
    } else {
      body.playerY = feet;
      grounded = false;
    }
  } else {
    const next = feet + dy;
    if (next <= support) {
      body.playerY = support;
      if (body.playerVelY <= 0) {
        body.playerVelY = 0;
        grounded = true;
      }
    } else if (body.playerVelY <= 0 && next - support <= GROUND_SNAP_TOLERANCE_M) {
      body.playerY = support;
      body.playerVelY = 0;
      grounded = true;
    } else {
      body.playerY = next;
      grounded = false;
    }
  }
  body.playerGrounded = grounded;

  if (grounded) row.coyoteTicks = COYOTE_TICKS + 1;
  else if (row.coyoteTicks > 0) row.coyoteTicks -= 1;

  // A dash tick is spent; the last one hands back ground-speed momentum along the dash.
  if (row.dashTicksLeft > 0) {
    row.dashTicksLeft -= 1;
    // R-21.4: a style that ends at a solid stops travelling on the contact tick.
    if (contact && style.endsAtContact) row.dashTicksLeft = 0;
    if (row.dashTicksLeft === 0) {
      body.playerVelX = row.dashDirX * env.maxSpeed;
      body.playerVelZ = row.dashDirZ * env.maxSpeed;
      result += DASH_ENDED;
    }
  }
  return result;
}
