/**
 * `render/scene/scene-config` — the numbers the run renderer reads. L4, headless:
 * plain data with no DOM and no WebGL, so every figure is unit-testable.
 *
 * Rulebook values are not re-declared here when `content/balance` already owns them
 * (`R-11.14`, imported below). The camera table of `01` §4 has no importable
 * declaration site, so it is transcribed once in {@link CAMERA_CONFIG}, each field
 * naming its rule ID. Values that no document fixes are labelled as presentation
 * choices at the field.
 */

import { MAX_PROJECTILES_ALIVE, POOL_ENEMY_CAPACITY } from "@/content/balance";
import { DEFAULT_CAMERA_PITCH_RAD } from "@/core/contracts";

/** Degrees to radians. */
export const DEG_TO_RAD = Math.PI / 180;

/** Two pi, for yaw wrapping. */
export const TWO_PI = Math.PI * 2;

/** The follow camera (`09` §5, `R-4.1`–`R-4.2`). */
export const CAMERA_CONFIG = {
  /** `R-4.1` `CAM_DISTANCE_M`, metres: the rig's resting distance from the pivot. */
  distanceM: 7.0,
  /** `R-4.1` `CAM_HEIGHT_M`, metres: the pivot sits this far above the player origin. */
  heightM: 1.6,
  /** `R-4.1` `CAM_POS_SMOOTH_S`, seconds: the follow spring's time constant. */
  posSmoothS: 0.1,
  /** `R-4.1` `CAM_ROT_SMOOTH_S`, seconds: the yaw and pitch spring's time constant. */
  rotSmoothS: 0.06,
  /** `R-4.1` `CAM_FOV_DEG`, degrees: the vertical field of view. */
  fovDeg: 60,
  /** `R-4.2` `CAM_PITCH_MIN_RAD`: the lower pitch clamp, −35°. */
  pitchMinRad: -35 * DEG_TO_RAD,
  /** `R-4.2` `CAM_PITCH_MAX_RAD`: the upper pitch clamp, +65°. */
  pitchMaxRad: 65 * DEG_TO_RAD,
  /**
   * The pitch held until the first `InputFrame` arrives: the contract value
   * `services/input` also starts from (`core/contracts/camera`, `09` §5.3).
   */
  defaultPitchRad: DEFAULT_CAMERA_PITCH_RAD,
  /**
   * Presentation choice (no rule ID): the near plane, metres. A tenth of
   * `CAM_MIN_DISTANCE_M` (`R-4.3`) so nothing the rig can place is nearer.
   */
  nearM: 0.1,
  /**
   * Presentation choice (no rule ID): the far plane, metres. Clears the whole arena
   * from any camera position; it is a clip plane, not the `13` §7.5 render cull.
   */
  farM: 400,
} as const;

/**
 * `13` §7.5 `PERF_RENDER_DISTANCE_M`, High tier, metres: rows farther than this from
 * the player's snapshot position are not drawn (they are still simulated). The tier is fixed at
 * High until a tier selector exists.
 */
export const RENDER_DISTANCE_M = 120;

/** `13` §9.2 `PERF_RESOLUTION_SCALE`, High tier: the drawing buffer's scale over CSS pixels × DPR. */
export const RESOLUTION_SCALE = 1.0;

/** `13` §5.5 `POOL_ORB_CAPACITY`: XP orbs and heal globes. No importable declaration site exists. */
export const POOL_ORB_CAPACITY = 768;

/** `R-11.14` `POOL_ENEMY_CAPACITY`: instance slots for each enemy-class mesh kind. */
export const ENEMY_INSTANCE_CAPACITY = POOL_ENEMY_CAPACITY;

/** `R-11.14` `MAX_PROJECTILES_ALIVE` (`13` §5.5 `POOL_PROJECTILE_CAPACITY`): projectile instance slots. */
export const PROJECTILE_INSTANCE_CAPACITY = MAX_PROJECTILES_ALIVE;

/** `09` §3.1: one player per run, so its instance pool holds one slot. */
export const PLAYER_INSTANCE_CAPACITY = 1;

/**
 * Presentation choices (no rule IDs) for the ground: a square plane with a grid, laid
 * out so it can follow the camera while the grid stays fixed in the world.
 */
export const GROUND_CONFIG = {
  /** Grid cell edge, metres. The ground re-centres in whole cells, so the grid never slides. */
  cellM: 2,
  /** Cells per side. Edge length is `cells × cellM`, which exceeds twice {@link RENDER_DISTANCE_M}. */
  cells: 160,
} as const;

/** Fog start and end as fractions of {@link RENDER_DISTANCE_M}: distant rows fade into the clear colour. */
export const FOG_CONFIG = { nearFraction: 0.6, farFraction: 1.05 } as const;
