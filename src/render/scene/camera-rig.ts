/**
 * `render/scene/camera-rig` — the follow camera's maths (`09` §5, `R-4.1`, `R-4.2`).
 * L4, headless: it takes numbers and returns numbers, so it is unit-testable and cannot
 * reach sim state (`R-4.7`).
 *
 * The pivot follows `playerPos + (0, CAM_HEIGHT_M, 0)` with the rulebook's exponential
 * spring; yaw and pitch follow the aim with `CAM_ROT_SMOOTH_S`, pitch clamped to
 * `R-4.2`. The eye sits behind the pivot along the aim's forward axis `(sin yaw, 0, cos yaw)`
 * (`R-14.7`), raised by the pitch, `CAM_DISTANCE_M` away. The spring runs on real frame time,
 * which is presentation and outside the determinism domain (`09` §5.2).
 *
 * Not built, because each needs an input this module does not have: collision push-in
 * (`R-4.3`, needs the static collider list), shake (`R-4.5`, needs the event stream), boss
 * framing (`R-4.6`) and the lock-on yaw bias (`R-4.4`).
 */

import { CAMERA_CONFIG, TWO_PI } from "./scene-config";

/** The camera's placement for one frame, in metres and radians. Mutable and reused. */
export interface CameraPose {
  eyeX: number;
  eyeY: number;
  eyeZ: number;
  pivotX: number;
  pivotY: number;
  pivotZ: number;
  /** The smoothed yaw the eye was placed with. */
  yaw: number;
  /** The smoothed, clamped pitch the eye was placed with. */
  pitch: number;
}

/** The follow rig. */
export interface CameraRig {
  /** The pose from the last update. */
  readonly pose: Readonly<CameraPose>;
  /**
   * Advance by `dtSeconds` of real frame time and place the camera on the player at
   * `(playerX, playerY, playerZ)` for aim `(aimYaw, aimPitch)`. The first update after
   * construction or {@link CameraRig.reset} snaps to the target.
   */
  update(
    dtSeconds: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    aimYaw: number,
    aimPitch: number,
  ): Readonly<CameraPose>;
  /** Forget the smoothed state so the next update snaps (a new run, a long stall). */
  reset(): void;
}

/** One frame's spring factor `1 − exp(−dt / tau)` (`R-4.1`); `0` for a non-positive or non-finite `dt`. */
export function springFactor(dtSeconds: number, tauSeconds: number): number {
  if (!(dtSeconds > 0) || !Number.isFinite(dtSeconds)) return 0;
  return 1 - Math.exp(-dtSeconds / tauSeconds);
}

/** `pitch` clamped into `R-4.2`'s range; a non-finite pitch is level. */
export function clampPitch(pitch: number): number {
  if (!Number.isFinite(pitch)) return 0;
  if (pitch < CAMERA_CONFIG.pitchMinRad) return CAMERA_CONFIG.pitchMinRad;
  if (pitch > CAMERA_CONFIG.pitchMaxRad) return CAMERA_CONFIG.pitchMaxRad;
  return pitch;
}

/** The shortest signed angle from `from` to `to`, in `[−π, π]`. */
export function shortestAngleDelta(from: number, to: number): number {
  const delta = to - from;
  return delta - TWO_PI * Math.round(delta / TWO_PI);
}

/** Build the rig. */
export function createCameraRig(): CameraRig {
  const pose: CameraPose = {
    eyeX: 0,
    eyeY: 0,
    eyeZ: 0,
    pivotX: 0,
    pivotY: CAMERA_CONFIG.heightM,
    pivotZ: 0,
    yaw: 0,
    pitch: CAMERA_CONFIG.defaultPitchRad,
  };
  let settled = false;

  return {
    pose,

    reset(): void {
      settled = false;
    },

    update(
      dtSeconds: number,
      playerX: number,
      playerY: number,
      playerZ: number,
      aimYaw: number,
      aimPitch: number,
    ): Readonly<CameraPose> {
      const targetX = playerX;
      const targetY = playerY + CAMERA_CONFIG.heightM;
      const targetZ = playerZ;
      const targetYaw = Number.isFinite(aimYaw) ? aimYaw : 0;
      const targetPitch = clampPitch(aimPitch);

      if (!settled) {
        pose.pivotX = targetX;
        pose.pivotY = targetY;
        pose.pivotZ = targetZ;
        pose.yaw = targetYaw;
        pose.pitch = targetPitch;
        settled = true;
      } else {
        const follow = springFactor(dtSeconds, CAMERA_CONFIG.posSmoothS);
        pose.pivotX += (targetX - pose.pivotX) * follow;
        pose.pivotY += (targetY - pose.pivotY) * follow;
        pose.pivotZ += (targetZ - pose.pivotZ) * follow;
        const turn = springFactor(dtSeconds, CAMERA_CONFIG.rotSmoothS);
        pose.yaw += shortestAngleDelta(pose.yaw, targetYaw) * turn;
        pose.pitch += (targetPitch - pose.pitch) * turn;
      }

      const cosPitch = Math.cos(pose.pitch);
      const horizontal = CAMERA_CONFIG.distanceM * cosPitch;
      pose.eyeX = pose.pivotX - Math.sin(pose.yaw) * horizontal;
      pose.eyeY = pose.pivotY + CAMERA_CONFIG.distanceM * Math.sin(pose.pitch);
      pose.eyeZ = pose.pivotZ - Math.cos(pose.yaw) * horizontal;
      return pose;
    },
  };
}
