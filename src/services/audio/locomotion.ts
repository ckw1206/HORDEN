/**
 * `services/audio/locomotion` — dash, jump, land and footsteps from the player's drawn
 * motion (`R-31.11`). L3, pure.
 *
 * The sim publishes no dash or step events, so these are read off the snapshot the renderer
 * already draws from: ground speed from the position change, the grounded flag, the climb
 * rate. A frame after a teleport-sized gap or a restart only re-baselines. Nothing is fed
 * back to the sim.
 */

import { AUDIO_DASH_SPEED_MPS, AUDIO_JUMP_RISE_MPS, AUDIO_STEP_STRIDE_M } from "./constants";

/** The longest frame gap the tracker trusts; a longer one only sets the baseline. */
const MAX_GAP_S = 0.25;
/** The slowest ground speed that still counts as walking. */
const WALK_MIN_MPS = 0.5;

export interface Locomotion {
  /** Feed one drawn frame; `cue` is called with a cue id for each sound due. */
  update(
    x: number,
    y: number,
    z: number,
    grounded: boolean,
    dtSeconds: number,
    cue: (id: string) => void,
  ): void;
  /** Forget the last frame (a new run). */
  reset(): void;
}

export function createLocomotion(): Locomotion {
  let have = false;
  let px = 0;
  let py = 0;
  let pz = 0;
  let wasGrounded = true;
  let dashing = false;
  let stride = 0;
  return {
    update(x, y, z, grounded, dt, cue) {
      if (!have || dt <= 0 || dt > MAX_GAP_S) {
        have = true;
        px = x;
        py = y;
        pz = z;
        wasGrounded = grounded;
        dashing = false;
        stride = 0;
        return;
      }
      const dx = x - px;
      const dz = z - pz;
      const dist = Math.sqrt(dx * dx + dz * dz);
      const speed = dist / dt;
      const rise = (y - py) / dt;
      if (speed > AUDIO_DASH_SPEED_MPS) {
        if (!dashing) cue("dash");
        dashing = true;
      } else {
        dashing = false;
      }
      if (wasGrounded && !grounded && rise > AUDIO_JUMP_RISE_MPS) cue("jump");
      if (!wasGrounded && grounded) cue("land");
      if (grounded && !dashing && speed > WALK_MIN_MPS) {
        stride += dist;
        if (stride >= AUDIO_STEP_STRIDE_M) {
          stride -= AUDIO_STEP_STRIDE_M;
          cue("step");
        }
      } else if (!grounded) {
        stride = 0;
      }
      px = x;
      py = y;
      pz = z;
      wasGrounded = grounded;
    },
    reset() {
      have = false;
    },
  };
}
