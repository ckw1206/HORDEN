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
 * Collision push-in (`R-4.3`, `09` §5.4) sweeps from the pivot to the desired eye against the
 * region's static boxes (`setColliders`, the world's drawn set) and the floor plane: a hit
 * places the eye at the hit distance minus the pad, floored at the minimum distance, instantly;
 * the eye returns outward on a spring. Boss framing (`R-4.6`, `09` §5.5) blends the pivot to the
 * player/boss midpoint, the distance and pitch to the two-shot's, and the yaw toward the boss,
 * over `BOSS_INTRO_FRAME_S` (`setBossFocus`).
 *
 * Not built here: the lock-on yaw bias (`R-4.4`). Screen shake (`R-4.5`) is `render/shake`'s
 * own controller, applied to the pose this rig returns rather than composed inside it, so a
 * shake can never fight the push-in floor or the framing lerp (`09` §5.6).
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
  /** The pivot-to-eye distance the eye was placed at, after push-in and framing. */
  distance: number;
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
  /**
   * Set the static boxes the eye must not enter (`R-4.3`): `count` boxes of six numbers
   * `[minX, minY, minZ, maxX, maxY, maxZ]` in `boxes`, and the floor plane's height. The rig
   * keeps a reference, not a copy. `null` clears them.
   */
  setColliders(boxes: Float64Array | null, count: number, floorY: number): void;
  /**
   * Frame the boss at `(bossX, bossZ)` while `active` (`R-4.6`): the framing eases in over
   * `BOSS_INTRO_FRAME_S` and back out when `active` is false.
   */
  setBossFocus(active: boolean, bossX: number, bossZ: number): void;
}

/**
 * The distance along the unit direction `(dx, dy, dz)` from `(ox, oy, oz)` at which a sphere
 * of `radius` first touches a box of `boxes` (`count` of six numbers, `[minX, minY, minZ, maxX,
 * maxY, maxZ]`) or the plane `y = floorY`, or `Infinity` when nothing is touched within
 * `maxLength`. A start inside a box returns `0`. The sphere is swept as a ray against the
 * box grown by `radius`, which rounds no corners: it is the conservative side of a true sweep.
 * Allocates nothing.
 */
export function sweepDistance(
  boxes: Float64Array,
  count: number,
  floorY: number,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxLength: number,
  radius: number,
): number {
  let best = Number.POSITIVE_INFINITY;
  for (let b = 0; b < count; b += 1) {
    const at = b * 6;
    let enter = Number.NEGATIVE_INFINITY;
    let exit = Number.POSITIVE_INFINITY;
    let missed = false;
    for (let axis = 0; axis < 3; axis += 1) {
      const origin = axis === 0 ? ox : axis === 1 ? oy : oz;
      const dir = axis === 0 ? dx : axis === 1 ? dy : dz;
      const lo = boxes[at + axis]! - radius;
      const hi = boxes[at + 3 + axis]! + radius;
      if (Math.abs(dir) < 1e-12) {
        if (origin < lo || origin > hi) {
          missed = true;
          break;
        }
      } else {
        const t1 = (lo - origin) / dir;
        const t2 = (hi - origin) / dir;
        const near = t1 < t2 ? t1 : t2;
        const far = t1 < t2 ? t2 : t1;
        if (near > enter) enter = near;
        if (far < exit) exit = far;
      }
    }
    if (missed || enter > exit || exit < 0 || enter > maxLength) continue;
    const hit = enter > 0 ? enter : 0;
    if (hit < best) best = hit;
  }
  if (dy < 0) {
    const floorHit = oy > floorY + radius ? (floorY + radius - oy) / dy : 0;
    if (floorHit <= maxLength && floorHit < best) best = floorHit;
  }
  return best;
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

/** Optional overrides for {@link createCameraRig}; each defaults to the `CAMERA_CONFIG` value. */
export interface CameraRigOptions {
  /** Reach of the look-ahead lead offset, metres (`09` §5.2, `PRES_LOOKAHEAD_M`). */
  readonly lookAheadM?: number;
}

/** Build the rig. */
export function createCameraRig(options?: CameraRigOptions): CameraRig {
  const lookAheadM = options?.lookAheadM ?? CAMERA_CONFIG.lookAheadM;
  const pose: CameraPose = {
    eyeX: 0,
    eyeY: 0,
    eyeZ: 0,
    pivotX: 0,
    pivotY: CAMERA_CONFIG.heightM,
    pivotZ: 0,
    yaw: 0,
    pitch: CAMERA_CONFIG.defaultPitchRad,
    distance: CAMERA_CONFIG.distanceM,
  };
  let settled = false;
  let boxes: Float64Array | null = null;
  let boxCount = 0;
  let floorY = Number.NEGATIVE_INFINITY;
  let distance: number = CAMERA_CONFIG.distanceM;
  let bossActive = false;
  let bossX = 0;
  let bossZ = 0;
  let blend = 0;
  let lastPX = 0;
  let lastPZ = 0;
  let lookX = 0;
  let lookZ = 0;

  return {
    pose,

    reset(): void {
      settled = false;
      blend = 0;
    },

    setColliders(next: Float64Array | null, count: number, floor: number): void {
      boxes = next;
      boxCount = next === null ? 0 : count;
      floorY = floor;
    },

    setBossFocus(active: boolean, x: number, z: number): void {
      bossActive = active;
      bossX = x;
      bossZ = z;
    },

    update(
      dtSeconds: number,
      playerX: number,
      playerY: number,
      playerZ: number,
      aimYaw: number,
      aimPitch: number,
    ): Readonly<CameraPose> {
      if (dtSeconds > 0 && Number.isFinite(dtSeconds)) {
        const step = dtSeconds / CAMERA_CONFIG.bossFrameS;
        blend = bossActive ? Math.min(1, blend + step) : Math.max(0, blend - step);
      }
      const ease = blend * blend * (3 - 2 * blend);

      const aim = Number.isFinite(aimYaw) ? aimYaw : 0;
      const baseYaw = aim;
      const basePitch = clampPitch(aimPitch);
      const toBossX = bossX - playerX;
      const toBossZ = bossZ - playerZ;
      const bossYaw =
        toBossX * toBossX + toBossZ * toBossZ > 1e-6 ? Math.atan2(toBossX, toBossZ) : aim;

      // Look-ahead (`09` §5.2, `PRES_LOOKAHEAD_M`): a lead offset along the player's
      // render-side movement — never the aim, which input owns (`R-14.7`). The goal is the
      // movement velocity scaled by the follow spring's time constant, capped at the reach;
      // the offset eases toward that goal on the same spring, so direction flips pull the
      // camera without whipping it. Framing owns the pivot while it is on, so the offset
      // fades with `1 − ease` (`R-4.6`). At reach 0 the whole path is inert.
      if (lookAheadM > 0) {
        if (!settled || !(dtSeconds > 0)) {
          lastPX = playerX;
          lastPZ = playerZ;
          lookX = 0;
          lookZ = 0;
        } else {
          const scale = CAMERA_CONFIG.posSmoothS / dtSeconds;
          let goalX = (playerX - lastPX) * scale;
          let goalZ = (playerZ - lastPZ) * scale;
          lastPX = playerX;
          lastPZ = playerZ;
          const goalLen = Math.hypot(goalX, goalZ);
          if (goalLen > lookAheadM) {
            const cap = lookAheadM / goalLen;
            goalX *= cap;
            goalZ *= cap;
          }
          const follow = springFactor(dtSeconds, CAMERA_CONFIG.posSmoothS);
          lookX += (goalX - lookX) * follow;
          lookZ += (goalZ - lookZ) * follow;
        }
      }
      const lookFade = 1 - ease;

      const targetX = playerX + lookX * lookFade + toBossX * 0.5 * ease;
      const targetY = playerY + CAMERA_CONFIG.heightM;
      const targetZ = playerZ + lookZ * lookFade + toBossZ * 0.5 * ease;
      const targetYaw = baseYaw + shortestAngleDelta(baseYaw, bossYaw) * ease;
      const targetPitch = basePitch + (CAMERA_CONFIG.bossFramePitchRad - basePitch) * ease;
      const wanted =
        CAMERA_CONFIG.distanceM +
        (CAMERA_CONFIG.bossFrameDistanceM - CAMERA_CONFIG.distanceM) * ease;

      if (!settled) {
        pose.pivotX = targetX;
        pose.pivotY = targetY;
        pose.pivotZ = targetZ;
        pose.yaw = targetYaw;
        pose.pitch = targetPitch;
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
      const dirX = -Math.sin(pose.yaw) * cosPitch;
      const dirY = Math.sin(pose.pitch);
      const dirZ = -Math.cos(pose.yaw) * cosPitch;

      // R-4.3: sweep to the wanted eye; a hit pulls the eye in instantly, and the eye returns
      // outward on the push-out spring.
      let allowed = wanted;
      if (boxes !== null) {
        const hit = sweepDistance(
          boxes,
          boxCount,
          floorY,
          pose.pivotX,
          pose.pivotY,
          pose.pivotZ,
          dirX,
          dirY,
          dirZ,
          wanted,
          CAMERA_CONFIG.probeRadiusM,
        );
        if (hit < wanted) {
          allowed = Math.max(CAMERA_CONFIG.minDistanceM, hit - CAMERA_CONFIG.collisionPadM);
        }
      }
      if (!settled || allowed < distance) {
        distance = allowed;
      } else {
        distance += (allowed - distance) * springFactor(dtSeconds, CAMERA_CONFIG.pushoutSmoothS);
      }
      settled = true;

      pose.distance = distance;
      pose.eyeX = pose.pivotX + dirX * distance;
      pose.eyeY = pose.pivotY + dirY * distance;
      pose.eyeZ = pose.pivotZ + dirZ * distance;
      return pose;
    },
  };
}
