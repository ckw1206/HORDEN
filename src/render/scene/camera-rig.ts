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
 * Feel (`R-4.8`–`R-4.12`, `09` §5.7): the look-ahead, a field-of-view kick on a dash, an ultimate or
 * a level-up, a pull-back as the horde near the player thickens, a lean toward a living boss or a
 * lock-on target, and the run-end push-in. All are springs, so nothing pops, and `setMotion(false)`
 * (reduced motion) eases every one of them back to zero. The lock-on yaw (`R-4.4`) is not built;
 * only the pivot lean toward the target the snapshot names is. Screen shake (`R-4.5`) is `render/shake`'s
 * own controller, applied to the pose this rig returns rather than composed inside it, so a
 * shake can never fight the push-in floor or the framing lerp (`09` §5.6).
 */

import { clampCameraDistance } from "@/core/contracts";
import { sampleTerrainInto, type TerrainGrid } from "@/core/math";
import {
  CAM_DENSITY_PULLBACK_M,
  CAM_DENSITY_SMOOTH_S,
  CAM_FOV_KICK_HOLD_S,
  CAM_FOV_KICK_MAX_DEG,
  CAM_FOV_KICK_RETURN_S,
  CAM_FOV_KICK_RISE_S,
  CAM_THREAT_BIAS_FRAC,
  CAM_THREAT_BIAS_MAX_M,
  CAM_THREAT_BIAS_RANGE_M,
  CAM_THREAT_BIAS_SMOOTH_S,
  RUN_END_BOSS_BLEND,
  RUN_END_FOCUS_MAX_M,
  RUN_END_LOS_STEP_M,
  RUN_END_LOW_POINT_M,
  RUN_END_PITCH_RAD,
  RUN_END_PUSH_IN_M,
} from "./feel-rules";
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
  /** The vertical field of view, degrees: `CAM_FOV_DEG` plus the current kick (`R-4.9`). */
  fovDeg: number;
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
   * Like {@link CameraRig.reset} for the position and framing only: the smoothed yaw and pitch
   * are kept, so a stall never turns the view by the aim's lag in one frame.
   */
  resetPivot(): void;
  /**
   * Set the static boxes the eye must not enter (`R-4.3`): `count` boxes of six numbers
   * `[minX, minY, minZ, maxX, maxY, maxZ]` in `boxes`, and the floor plane's height. The rig
   * keeps a reference, not a copy. `null` clears them.
   */
  setColliders(boxes: Float64Array | null, count: number, floorY: number): void;
  /**
   * The map's heightfield (or `null` on flat ground): the eye is pulled in along its ray so it
   * never dips under a hill between the pivot and the wanted eye. `floorY` is the region's.
   */
  setTerrain(grid: TerrainGrid | null): void;
  /**
   * Frame the boss at `(bossX, bossZ)` while `active` (`R-4.6`): the framing eases in over
   * `BOSS_INTRO_FRAME_S` and back out when `active` is false.
   */
  setBossFocus(active: boolean, bossX: number, bossZ: number): void;
  /** The `cameraDistance` setting (`R-4.14`): the multiplier of the base distance, clamped to `[0.8, 1.25]`. */
  setDistanceScale(scale: number): void;
  /** Whether the feel effects run; `false` is reduced motion and eases each of them to nothing (`R-4.12`). */
  setMotion(on: boolean): void;
  /** Open the field of view by `deg` (`R-4.9`); the largest kick in flight wins, capped at `CAM_FOV_KICK_MAX_DEG`. */
  kickFov(deg: number): void;
  /** The crowd near the player as `0..1` (`R-4.10`); the rig pulls back by it. */
  setDensity(fraction: number): void;
  /** Lean toward a living boss or a lock-on target at `(x, z)` while `active` (`R-4.11`). */
  setThreat(active: boolean, x: number, z: number): void;
  /**
   * The run-end push-in (`R-28.12`): `progress` in `[0, 1]` closes the eye in by `RUN_END_PUSH_IN_M`
   * and, when `focus` is set, moves the pivot toward `(x, z)` by `RUN_END_BOSS_BLEND`.
   */
  setRunEnd(progress: number, focus: boolean, x: number, z: number): void;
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

/**
 * Whether the segment from `(ax, ay, az)` to `(bx, by, bz)` passes through any of the `count`
 * boxes (six numbers each, as {@link sweepDistance}). A box's own faces count as inside. Allocates
 * nothing.
 */
export function segmentBlocked(
  boxes: Float64Array,
  count: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
): boolean {
  for (let b = 0; b < count; b += 1) {
    const at = b * 6;
    let enter = 0;
    let exit = 1;
    let missed = false;
    for (let axis = 0; axis < 3; axis += 1) {
      const origin = axis === 0 ? ax : axis === 1 ? ay : az;
      const delta = (axis === 0 ? bx : axis === 1 ? by : bz) - origin;
      const lo = boxes[at + axis]!;
      const hi = boxes[at + 3 + axis]!;
      if (Math.abs(delta) < 1e-12) {
        if (origin < lo || origin > hi) {
          missed = true;
          break;
        }
      } else {
        const t1 = (lo - origin) / delta;
        const t2 = (hi - origin) / delta;
        const near = t1 < t2 ? t1 : t2;
        const far = t1 < t2 ? t2 : t1;
        if (near > enter) enter = near;
        if (far < exit) exit = far;
      }
    }
    if (!missed && enter <= exit) return true;
  }
  return false;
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
    fovDeg: CAMERA_CONFIG.fovDeg,
  };
  let settled = false;
  let hasPlaced = false;
  let keepRotation = false;
  let boxes: Float64Array | null = null;
  let boxCount = 0;
  let floorY = Number.NEGATIVE_INFINITY;
  let terrain: TerrainGrid | null = null;
  const terrainProbe = new Float64Array(1);
  let distance: number = CAMERA_CONFIG.distanceM;
  let bossActive = false;
  let bossX = 0;
  let bossZ = 0;
  let blend = 0;
  let lastPX = 0;
  let lastPZ = 0;
  let lookX = 0;
  let lookZ = 0;
  let motionOn = true;
  let distanceScale = 1;
  let kickGoal = 0;
  let kickNow = 0;
  let kickHold = 0;
  let densityGoal = 0;
  let density = 0;
  let threatOn = false;
  let threatX = 0;
  let threatZ = 0;
  let biasX = 0;
  let biasZ = 0;
  let endProgress = 0;
  let endFocus = false;
  let endX = 0;
  let endZ = 0;

  return {
    pose,

    reset(): void {
      settled = false;
      blend = 0;
    },

    resetPivot(): void {
      // Only the pivot and the framing blend snap. The yaw and pitch springs keep their pose:
      // snapping them after a long frame turned the view by the whole spring lag at once, which
      // read as the camera angle changing by itself mid-combat. They converge on the aim as usual.
      keepRotation = hasPlaced;
      settled = false;
      blend = 0;
    },

    setColliders(next: Float64Array | null, count: number, floor: number): void {
      boxes = next;
      boxCount = next === null ? 0 : count;
      floorY = floor;
    },

    setTerrain(grid: TerrainGrid | null): void {
      terrain = grid;
    },

    setBossFocus(active: boolean, x: number, z: number): void {
      bossActive = active;
      bossX = x;
      bossZ = z;
    },

    setDistanceScale(scale: number): void {
      distanceScale = clampCameraDistance(scale);
    },

    setMotion(on: boolean): void {
      motionOn = on;
    },

    kickFov(deg: number): void {
      if (!motionOn || !(deg > 0)) return;
      const next = Math.min(deg, CAM_FOV_KICK_MAX_DEG);
      if (next > kickGoal) kickGoal = next;
      kickHold = CAM_FOV_KICK_HOLD_S;
    },

    setDensity(fraction: number): void {
      densityGoal = fraction > 0 ? (fraction < 1 ? fraction : 1) : 0;
    },

    setThreat(active: boolean, x: number, z: number): void {
      threatOn = active;
      threatX = x;
      threatZ = z;
    },

    setRunEnd(progress: number, focus: boolean, x: number, z: number): void {
      endProgress = progress > 0 ? (progress < 1 ? progress : 1) : 0;
      endFocus = focus;
      endX = x;
      endZ = z;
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
          const scale = motionOn ? CAMERA_CONFIG.lookAheadLeadS / dtSeconds : 0;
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

      // Threat lean (`R-4.11`): the pivot's goal moves a share of the way to a living boss or the
      // lock-on target inside range, on the follow spring; boss framing owns the pivot when on.
      let biasGoalX = 0;
      let biasGoalZ = 0;
      if (threatOn && motionOn && dtSeconds > 0) {
        const tx = threatX - playerX;
        const tz = threatZ - playerZ;
        const dist = Math.hypot(tx, tz);
        if (dist > 1e-3 && dist <= CAM_THREAT_BIAS_RANGE_M) {
          const lean = Math.min(CAM_THREAT_BIAS_FRAC * dist, CAM_THREAT_BIAS_MAX_M) / dist;
          biasGoalX = tx * lean;
          biasGoalZ = tz * lean;
        }
      }
      if (!settled) {
        biasX = biasGoalX;
        biasZ = biasGoalZ;
      } else {
        const lean = springFactor(dtSeconds, CAM_THREAT_BIAS_SMOOTH_S);
        biasX += (biasGoalX - biasX) * lean;
        biasZ += (biasGoalZ - biasZ) * lean;
      }

      // Run-end push-in (`R-28.12`): toward the fallen boss on a victory.
      // The shift toward the fallen boss never exceeds RUN_END_FOCUS_MAX_M, so the player stays
      // in the middle of the frame however far the boss lay.
      let endBlendX = 0;
      let endBlendZ = 0;
      if (endFocus) {
        const fx = (endX - playerX) * RUN_END_BOSS_BLEND;
        const fz = (endZ - playerZ) * RUN_END_BOSS_BLEND;
        const flen = Math.hypot(fx, fz);
        const cap = flen > RUN_END_FOCUS_MAX_M ? RUN_END_FOCUS_MAX_M / flen : 1;
        endBlendX = fx * cap * endProgress;
        endBlendZ = fz * cap * endProgress;
      }

      const targetX = playerX + (lookX + biasX) * lookFade + toBossX * 0.5 * ease + endBlendX;
      // A boss focus keeps R-28.12's frame bound by a level look, so the run-end rise (`R-28.14`)
      // is for a beat with nothing to frame but the player.
      const rise = endFocus ? 0 : endProgress;
      const targetY = playerY + CAMERA_CONFIG.heightM;
      const targetZ = playerZ + (lookZ + biasZ) * lookFade + toBossZ * 0.5 * ease + endBlendZ;
      const targetYaw = baseYaw + shortestAngleDelta(baseYaw, bossYaw) * ease;
      const framedPitch = basePitch + (CAMERA_CONFIG.bossFramePitchRad - basePitch) * ease;
      // Run-end rise (`R-28.14`): the eye climbs to `RUN_END_PITCH_RAD` over the beat (never lower
      // than it already looks), so the line to the fallen player passes over the crowd around them.
      const targetPitch =
        framedPitch + (Math.max(framedPitch, RUN_END_PITCH_RAD) - framedPitch) * rise;
      // Density pull-back (`R-4.10`) and the run-end push-in (`R-28.12`) move the wanted distance.
      const densityNow = motionOn ? densityGoal : 0;
      density = settled
        ? density + (densityNow - density) * springFactor(dtSeconds, CAM_DENSITY_SMOOTH_S)
        : densityNow;
      const wanted = Math.max(
        CAMERA_CONFIG.minDistanceM,
        CAMERA_CONFIG.distanceM * distanceScale +
          (CAMERA_CONFIG.bossFrameDistanceM - CAMERA_CONFIG.distanceM * distanceScale) * ease +
          CAM_DENSITY_PULLBACK_M * density -
          RUN_END_PUSH_IN_M * endProgress,
      );

      // Field-of-view kick (`R-4.9`): the goal holds for `CAM_FOV_KICK_HOLD_S`, then relaxes; the
      // value follows it on a fast rise and a slower return, so the opening and closing are both damped.
      if (dtSeconds > 0 && Number.isFinite(dtSeconds)) {
        if (kickHold > 0) kickHold -= dtSeconds;
        else kickGoal += (0 - kickGoal) * springFactor(dtSeconds, CAM_FOV_KICK_RETURN_S);
        const tau = kickGoal > kickNow ? CAM_FOV_KICK_RISE_S : CAM_FOV_KICK_RETURN_S;
        kickNow += (kickGoal - kickNow) * springFactor(dtSeconds, tau);
        if (kickGoal < 1e-4 && kickNow < 1e-4) kickGoal = kickNow = 0;
      }
      if (!motionOn) {
        kickGoal = 0;
        kickNow *= 1 - springFactor(dtSeconds, CAM_FOV_KICK_RETURN_S);
      }
      pose.fovDeg = CAMERA_CONFIG.fovDeg + kickNow;

      if (!settled) {
        pose.pivotX = targetX;
        pose.pivotY = targetY;
        pose.pivotZ = targetZ;
        if (!keepRotation) {
          pose.yaw = targetYaw;
          pose.pitch = targetPitch;
        }
        keepRotation = false;
        hasPlaced = true;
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
        if (terrain !== null && floorY > Number.NEGATIVE_INFINITY) {
          // Four probes along the ray (the ground is smooth, 2 m cells); only a covered eye pays for
          // the 1 m march that finds the first covered point.
          const clearance = CAMERA_CONFIG.probeRadiusM + CAMERA_CONFIG.collisionPadM;
          let covered = false;
          for (let k = 1; k <= 4 && !covered; k += 1) {
            const t = (allowed * k) / 4;
            sampleTerrainInto(
              terrain,
              pose.pivotX + dirX * t,
              pose.pivotZ + dirZ * t,
              terrainProbe,
              0,
            );
            covered = pose.pivotY + dirY * t < floorY + terrainProbe[0]! + clearance;
          }
          if (covered) {
            for (let t = 1; t <= allowed; t += 1) {
              sampleTerrainInto(
                terrain,
                pose.pivotX + dirX * t,
                pose.pivotZ + dirZ * t,
                terrainProbe,
                0,
              );
              if (pose.pivotY + dirY * t < floorY + terrainProbe[0]! + clearance) {
                allowed = Math.max(CAMERA_CONFIG.minDistanceM, t - 1);
                break;
              }
            }
          }
        }
        // R-28.12: the eye must see the player's feet over any low solid between them (the player
        // lies on the ground after a defeat): walk the eye in along its ray, in steps, until the
        // line to the feet is clear. Blended in by the push-in's progress, so it eases in.
        if (endProgress > 0) {
          let clear = allowed;
          while (
            clear > CAMERA_CONFIG.minDistanceM &&
            segmentBlocked(
              boxes,
              boxCount,
              pose.pivotX + dirX * clear,
              pose.pivotY + dirY * clear,
              pose.pivotZ + dirZ * clear,
              pose.pivotX,
              playerY + RUN_END_LOW_POINT_M,
              pose.pivotZ,
            )
          ) {
            clear -= RUN_END_LOS_STEP_M;
          }
          if (clear < CAMERA_CONFIG.minDistanceM) clear = CAMERA_CONFIG.minDistanceM;
          if (clear < allowed) allowed -= (allowed - clear) * endProgress;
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

/**
 * The entity the pivot may lean toward (`R-4.11`): the first living boss, else none. The
 * ability auto-target (`lockOnHandle`) is deliberately not a camera input; it flips between
 * monsters constantly and would drag the view with it.
 */
export function cameraThreatHandle<T>(bosses: readonly { readonly handle: T }[]): T | null {
  return bosses.length > 0 ? bosses[0]!.handle : null;
}
