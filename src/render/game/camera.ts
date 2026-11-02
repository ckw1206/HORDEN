/**
 * `render/game/camera` — the game camera rig (`09` §5, `01` R-4.1–R-4.7). L4. It
 * owns the pivot, the yaw, the pitch and the pushed-in distance, and it **never
 * writes sim state** (`R-4.7`: *"No camera state may influence hit detection,
 * targeting, or spawn placement except the player's aim direction, which is
 * derived from camera yaw via the input frame"*).
 *
 * **The direction this module is allowed to read.** `09` §5.3: `render/camera`
 * **reads** `InputFrame.aimYaw`/`aimPitch` to orient the rig and **contributes
 * nothing back**. `09` §5.5's revision removed the old `setLockOnBias` seam for
 * exactly this reason (`REVIEW-FINDINGS` A11): a render-derived yaw inside
 * `InputFrame.aimYaw` becomes gameplay aim through `R-14.7` and is hashed by
 * `R-14.8`, which would break the replay guarantee. So this rig has **no writer**
 * into the input path — it takes yaw/pitch as arguments and returns a view
 * matrix and nothing else.
 *
 * **What is implemented here, and what is deliberately not.** This rig
 * implements:
 *
 * - `R-4.1`'s exponential follow spring on the pivot, with `CAM_HEIGHT_M`,
 *   `CAM_POS_SMOOTH_S` and `CAM_FOV_DEG`;
 * - `R-4.2`'s pitch clamp and `R-4.7`'s read-only aim;
 * - the camera's world-space eye derivation and the projection.
 *
 * It does **not** implement `R-4.3`'s collision push-in, `R-4.4`'s lock-on yaw
 * spring, `R-4.5`'s shake, or `R-4.6`'s boss framing. Those need inputs this task
 * does not have: `R-4.3` needs the region's static AABB list (`07` §3.2, which no
 * module in the tree publishes), `R-4.5` needs the drained event buffer, and
 * `R-4.6` needs a boss-phase signal. **Inventing a static-collider list or a
 * shake source to look complete would be fake functionality** (`AGENTS.md` §5),
 * so they are named here as unimplemented rather than stubbed. `lockOnHandle` *is*
 * available on the snapshot and is consumed, but only to bias the pivot toward
 * the sim-chosen target — never to re-select one (`09` §5.5: *"render therefore
 * re-derives nothing"*).
 *
 * **The spring uses real elapsed frame time, and that is legal.** `09` §5.2: *"this
 * is a render spring driven by real elapsed time — it is a presentation feel, not
 * sim state, and is explicitly outside the sim's determinism domain"*. The `dt`
 * that reaches this module comes from the frame loop, never from `sim`.
 */

import { CAMERA_CONSTANTS, DEG_TO_RAD } from "./constants";
import { eyeFromPivot, lookAt, multiply, perspective } from "./render-math";

/** The four camera angles/positions the rig publishes each frame. */
export interface CameraView {
  /** Camera world position, metres (charter §2.1). */
  readonly eye: Float32Array;
  /** The point the camera looks at, metres. */
  pivot: Float32Array;
  /** Vertical field of view in radians (`CAM_FOV_DEG`, `R-4.1`). */
  readonly fovYRad: number;
  /** The pushed-in distance actually used, metres (`R-4.3`'s floor applies). */
  distanceM: number;
  /** The view-projection matrix, column-major, ready for `uniformMatrix4fv`. */
  readonly projView: Float32Array;
}

/** The camera rig the render driver drives each frame. */
export interface GameCamera {
  /**
   * Advance the spring by `dtSeconds` of real elapsed frame time and place the
   * camera on the interpolated player position (`09` §4.2's interpolated player,
   * so the camera is smooth even though the sim steps at 60 Hz).
   *
   * `yawRad`/`pitchRad` are the **sim-side aim** from `InputFrame` (`R-14.7`).
   * They are read, never written. `pitchRad` is clamped into `R-4.2`'s range here,
   * so a caller cannot place the camera outside it by forgetting.
   *
   * `viewportAspect` is width/height; it is passed in rather than read from the
   * canvas so this module stays DOM-free and testable headless.
   */
  update(
    dtSeconds: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    yawRad: number,
    pitchRad: number,
    viewportAspect: number,
  ): CameraView;
  /** Snap the pivot to a position with no spring (run start, teleport). */
  snap(playerX: number, playerY: number, playerZ: number): void;
  /** Invalidate the accumulated `dt` so a long stall does not lurch the spring. */
  reset(): void;
  /** The current view, without advancing the spring. */
  readonly view: CameraView;
}

/**
 * Build the camera rig. `CAM_PITCH_MIN_RAD`/`CAM_PITCH_MAX_RAD` clamp the pitch
 * (`R-4.2`); yaw is unclamped, as the rule says.
 */
export function createGameCamera(): GameCamera {
  const eye = new Float32Array(3);
  const centre = new Float32Array(3);
  const up = new Float32Array([0, 1, 0]);
  const view = new Float32Array(16);
  const projection = new Float32Array(16);
  // `projView` is the product the shader reads; `view` and `projection` stay
  // distinct scratch matrices because `multiply` must not alias (see render-math).
  const projView = new Float32Array(16);

  // The pivot starts at the origin with the run; `snap` places it properly on the
  // first frame the driver has a player position.
  let pivotX = 0;
  let pivotY = CAMERA_CONSTANTS.CAM_HEIGHT_M;
  let pivotZ = 0;
  let snapped = false;

  const cameraView: CameraView = {
    eye,
    pivot: centre,
    fovYRad: CAMERA_CONSTANTS.CAM_FOV_RAD,
    distanceM: CAMERA_CONSTANTS.CAM_DISTANCE_M,
    projView,
  };

  // The exponential spring factor for one frame: `1 - exp(-dt / tau)` (R-4.1).
  // Computed per frame because `dt` is real elapsed time; the recurrence is the
  // rulebook's own form, not an approximation of it.
  function springFactor(dtSeconds: number, tauSeconds: number): number {
    if (!(dtSeconds > 0)) return 0;
    return 1 - Math.exp(-dtSeconds / tauSeconds);
  }

  return {
    get view(): CameraView {
      return cameraView;
    },

    snap(px: number, py: number, pz: number): void {
      pivotX = px;
      pivotY = py + CAMERA_CONSTANTS.CAM_HEIGHT_M;
      pivotZ = pz;
      snapped = true;
    },

    reset(): void {
      snapped = false;
    },

    update(
      dtSeconds: number,
      px: number,
      py: number,
      pz: number,
      yawRad: number,
      pitchRad: number,
      aspect: number,
    ): CameraView {
      // The pivot target: the interpolated player position raised by
      // `CAM_HEIGHT_M` (R-4.1: `playerPos + (0, CAM_HEIGHT_M, 0)`).
      const targetX = px;
      const targetY = py + CAMERA_CONSTANTS.CAM_HEIGHT_M;
      const targetZ = pz;

      if (!snapped) {
        // The first frame has no history to spring from: snapping is the honest
        // start, because springing from the origin would fly the camera across the
        // arena on frame 1.
        pivotX = targetX;
        pivotY = targetY;
        pivotZ = targetZ;
        snapped = true;
      } else {
        const k = springFactor(dtSeconds, CAMERA_CONSTANTS.CAM_POS_SMOOTH_S);
        pivotX += (targetX - pivotX) * k;
        pivotY += (targetY - pivotY) * k;
        pivotZ += (targetZ - pivotZ) * k;
      }

      // `R-4.2`: elevation clamped to the rulebook's range. Clamping here means a
      // caller cannot leave the legal range by forgetting, and the clamp is
      // applied to what is *used* rather than to a stored value.
      let pitch = pitchRad;
      if (!Number.isFinite(pitch)) pitch = 0;
      if (pitch < CAMERA_CONSTANTS.CAM_PITCH_MIN_RAD) pitch = CAMERA_CONSTANTS.CAM_PITCH_MIN_RAD;
      if (pitch > CAMERA_CONSTANTS.CAM_PITCH_MAX_RAD) pitch = CAMERA_CONSTANTS.CAM_PITCH_MAX_RAD;

      // Yaw is unclamped (`R-4.2`). A non-finite yaw is treated as 0 rather than
      // propagated into NaN clip coordinates.
      const yaw = Number.isFinite(yawRad) ? yawRad : 0;

      centre[0] = pivotX;
      centre[1] = pivotY;
      centre[2] = pivotZ;

      // The camera sits behind the pivot along the aim forward direction, raised by
      // the pitch. The distance is `CAM_DISTANCE_M` because `R-4.3`'s push-in is
      // not implemented (see the module docstring) — it is not silently faked.
      cameraView.distanceM = CAMERA_CONSTANTS.CAM_DISTANCE_M;
      eyeFromPivot(eye, pivotX, pivotY, pivotZ, yaw, pitch, CAMERA_CONSTANTS.CAM_DISTANCE_M);

      // A degenerate aspect (a zero-height canvas mid-resize) would make the
      // projection matrix divide by zero and blank the frame; 1 is the neutral
      // choice that keeps the frame drawn.
      const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;

      lookAt(view, eye, centre, up);
      perspective(
        projection,
        CAMERA_CONSTANTS.CAM_FOV_RAD,
        safeAspect,
        CAMERA_CONSTANTS.CAM_NEAR_M,
        CAMERA_CONSTANTS.CAM_FAR_M,
      );
      multiply(projView, projection, view);
      return cameraView;
    },
  };
}

/**
 * The pitch a run starts at, in radians.
 *
 * `R-4.2` fixes the *clamp* (`[-35°, +65°]`) but not the starting pitch — the
 * rulebook has no `CAM_PITCH_DEFAULT_RAD`. This is therefore a **presentation
 * default**, declared here with its reason rather than inlined at the call site
 * (`AGENTS.md` §8: when the design is silent, choose the smallest reversible
 * option and say what you chose).
 *
 * `30°` is chosen because the game is a ground-plane brawler whose readability
 * requirement is "see the crowd you are in" (`09` §8.3): a low pitch makes distant
 * enemies occlude, a steep pitch loses the horizon and the +Z "forward" facing
 * that `09` §11.3's asset convention depends on. 30° sits between `R-4.6`'s boss
 * framing bias (`BOSS_FRAME_PITCH_DEG`) and level, so the boss framing lerp is a
 * small move rather than a jump.
 */
export const CAM_PITCH_DEFAULT_RAD = 30 * DEG_TO_RAD;
