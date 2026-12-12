/**
 * `render/scene/scene-config` — the numbers the run renderer reads. L4, headless:
 * plain data with no DOM and no WebGL, so every figure is unit-testable.
 *
 * Rulebook values are not re-declared here when `content/balance` already owns them
 * (`R-11.14`, imported below). The `R-4.2` pitch clamp arrives the same way, owned by
 * `core/contracts`; the rest of the camera table of `01` §4 has no importable
 * declaration site, so it is transcribed once in {@link CAMERA_CONFIG}, each field
 * naming its rule ID. Values that no document fixes are labelled as presentation
 * choices at the field.
 */

import { MAX_PROJECTILES_ALIVE, POOL_ENEMY_CAPACITY } from "@/content/balance";
import { GOLD_PICKUP_LIVE_MAX, LOOT_PICKUP_LIVE_MAX } from "@/content/gear";
import { ARENA_EXTENT_MAIN_M } from "@/content/hazards";
import { PROP_CLEAR_RADIUS_M, PROP_SPREAD_M } from "@/content/maps";
import { CAM_PITCH_MAX_RAD, CAM_PITCH_MIN_RAD, DEFAULT_CAMERA_PITCH_RAD } from "@/core/contracts";
import { CAM_LOOKAHEAD_LEAD_S, CAM_LOOKAHEAD_M } from "./feel-rules";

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
  /**
   * The largest frame delta, seconds, the presentation may see (`09` §5.2; no rulebook
   * ID). A stall longer than this must not move the follow spring or the framing blend
   * a whole step; the sim's own delta clamp is owned by `services/clock` (`R-14.2`)
   * and is separate from this render-side ceiling.
   */
  maxDrawDtS: 0.25,
  /**
   * The far reach, metres, of the look-ahead lead offset along the player's movement
   * (`09` §5.2, `PRES_LOOKAHEAD_M`; no rulebook ID). While the player runs, the pivot's
   * target leads them by up to this much; the offset eases toward its goal on the follow
   * spring's own time constant (`R-4.1`), so direction flips pull the camera without
   * whipping it, and boss framing fades it out (`R-4.6`). `R-4.8`'s `CAM_LOOKAHEAD_M`; a
   * rig built with reach 0 sits exactly at the `R-4.1` law point.
   */
  lookAheadM: CAM_LOOKAHEAD_M,
  /** `R-4.8` `CAM_LOOKAHEAD_LEAD_S`, seconds: the look-ahead goal is the movement velocity times this. */
  lookAheadLeadS: CAM_LOOKAHEAD_LEAD_S,
  /** `R-4.1` `CAM_FOV_DEG`, degrees: the vertical field of view. */
  fovDeg: 60,
  /** `R-4.2` `CAM_PITCH_MIN_RAD` from `core/contracts`: the lower pitch clamp. */
  pitchMinRad: CAM_PITCH_MIN_RAD,
  /** `R-4.2` `CAM_PITCH_MAX_RAD` from `core/contracts`: the upper pitch clamp. */
  pitchMaxRad: CAM_PITCH_MAX_RAD,
  /** `R-4.3` `CAM_PROBE_RADIUS_M`, metres: the radius of the sweep from the pivot to the eye. */
  probeRadiusM: 0.3,
  /** `R-4.3` `CAM_COLLISION_PAD_M`, metres: the gap left between a hit and the eye. */
  collisionPadM: 0.2,
  /** `R-4.3` `CAM_MIN_DISTANCE_M`, metres: the nearest the eye is pushed in to. */
  minDistanceM: 1.5,
  /** `R-4.3` `CAM_PUSHOUT_SMOOTH_S`, seconds: the push-out spring's time constant. */
  pushoutSmoothS: 0.25,
  /** `R-4.6` `BOSS_INTRO_FRAME_S`, seconds: the lerp into and out of the two-shot. */
  bossFrameS: 1.5,
  /** `R-4.6` `BOSS_FRAME_DISTANCE_M`, metres: the two-shot's distance. */
  bossFrameDistanceM: 12.0,
  /** `R-4.6` `BOSS_FRAME_PITCH_DEG`, degrees as radians: the two-shot's pitch. */
  bossFramePitchRad: 25 * DEG_TO_RAD,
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
 * The shake budget (`R-4.5`, `09` §5.6) is owned by `render/shake`, which spends it; it is
 * re-exported here so the scene's public surface keeps naming it.
 */
export {
  SHAKE_DECAY_S,
  SHAKE_IMPULSE_CAP,
  SHAKE_MAX_AMPLITUDE_M,
  SHAKE_MAX_YAW_RAD,
} from "@/render/shake";

/** A performance tier's render-side knobs (`13` §9.2). */
export interface PerfTierConfig {
  /** `PERF_RENDER_DISTANCE_M`, metres (`13` §7.5). */
  readonly renderDistanceM: number;
  /** `PERF_LOD_BIAS` (`13` §7.5): a higher bias switches to the coarse level sooner. */
  readonly lodBias: number;
  /** `PERF_TRIANGLE_BUDGET_*`: visible triangles per frame (`13` §7.2). */
  readonly triangleBudget: number;
}

/** The three tiers of `13` §9.2; the run renderer is fixed at High until a tier selector exists. */
export const PERF_TIERS = {
  high: { renderDistanceM: 120, lodBias: 1.0, triangleBudget: 1_500_000 },
  medium: { renderDistanceM: 80, lodBias: 1.5, triangleBudget: 800_000 },
  low: { renderDistanceM: 55, lodBias: 2.2, triangleBudget: 400_000 },
} as const satisfies Readonly<Record<string, PerfTierConfig>>;

/** The tiers' names. */
export type PerfTierName = keyof typeof PERF_TIERS;

/**
 * Presentation choice (no rule ID): the distance from the player at which a lane switches
 * to its coarse level at `PERF_LOD_BIAS` 1.0, metres. The switch distance is this divided
 * by the tier's bias, so a higher bias switches sooner (`13` §7.5).
 */
export const LOD_BASE_DISTANCE_M = 30;

/** The distance beyond which a row draws its coarse level at `lodBias`, metres. */
export function lodDistanceM(lodBias: number): number {
  return LOD_BASE_DISTANCE_M / lodBias;
}

/**
 * `13` §7.5 `PERF_RENDER_DISTANCE_M`, High tier, metres: rows farther than this from
 * the player's snapshot position are not drawn (they are still simulated). The tier is fixed at
 * High until a tier selector exists.
 */
export const RENDER_DISTANCE_M: number = PERF_TIERS.high.renderDistanceM;

/** `13` §9.2 `PERF_RESOLUTION_SCALE`, High tier: the drawing buffer's scale over CSS pixels × DPR. */
export const RESOLUTION_SCALE = 1.0;

/**
 * The device-pixel-ratio ceiling for the drawing buffer (`09` §10.10). `13` §1.3 routes
 * a high-DPR panel to the §9.2 tier ladder, and `13` §12.1 records that ladder as not
 * built; this cap stands in until it ships. No rulebook ID — `09` owns this number.
 */
export const PRES_MAX_DPR = 1.5;

/** `13` §5.5 `POOL_ORB_CAPACITY`: XP orbs and heal globes. No importable declaration site exists. */
export const POOL_ORB_CAPACITY = 768;

/** `R-23.12`, `R-23.19`: instance slots for each loot-pickup mesh kind, gear and gold together. */
export const LOOT_INSTANCE_CAPACITY = LOOT_PICKUP_LIVE_MAX + GOLD_PICKUP_LIVE_MAX;

/** `R-11.14` `POOL_ENEMY_CAPACITY`: instance slots for each enemy-class mesh kind. */
export const ENEMY_INSTANCE_CAPACITY = POOL_ENEMY_CAPACITY;

/** `R-11.14` `MAX_PROJECTILES_ALIVE` (`13` §5.5 `POOL_PROJECTILE_CAPACITY`): projectile instance slots. */
export const PROJECTILE_INSTANCE_CAPACITY = MAX_PROJECTILES_ALIVE;

/** `09` §3.1: one player per run, so its instance pool holds one slot. */
export const PLAYER_INSTANCE_CAPACITY = 1;

/** `R-2.3`: half of `ARENA_EXTENT_MAIN_M`; the main arena is origin-centred. */
export const ARENA_HALF_EXTENT_M = ARENA_EXTENT_MAIN_M / 2;

/**
 * Presentation choices (no rule IDs) for the ground (`09` §10.9): one static plane whose
 * vertex colours form a patchwork, a pure function of position. It reaches well past the
 * arena edge, so the fog hides where it ends.
 */
export const GROUND_CONFIG = {
  /** Grid cell edge, metres. */
  cellM: 2,
  /** Cells per side. Edge length is `cells × cellM`. */
  cells: 160,
  /** Patch lattice spacing, metres: one colour patch is about this wide. */
  patchM: 12,
  /** Width of the `path_sand` band round the arena edge, metres. */
  edgeBandM: 4,
} as const;

/** `R-29.6` `FOG_NEAR_FRAC` and `FOG_FAR_FRAC`: Verdant Wilds' fog range as fractions of {@link RENDER_DISTANCE_M}. */
export const FOG_CONFIG = { nearFraction: 0.6, farFraction: 1.05 } as const;

/**
 * Presentation choices (no rule IDs) for the sky dome (`09` §10.9). The radius sits inside
 * the camera's far plane ({@link CAMERA_CONFIG}`.farM`).
 */
export const SKY_CONFIG = { radiusM: 350, segments: 24, rings: 8 } as const;

/**
 * `R-29.5`, `R-29.6`: the lights (`09` §10.9). Toon lighting divides by pi in three.js, so a fully
 * lit mid-tone albedo lands just under `BLOOM_THRESHOLD`. `keyDirDefault` is the direction the key
 * light travels on a map with no `worldLighting` (`KEY_DIR_DEFAULT`); `exposureDefault` is
 * `EXPOSURE_DEFAULT`; `keyDistanceM` is a presentation choice: how far the light sits from the origin.
 */
export const LIGHT_CONFIG = {
  keyIntensity: 2.4,
  hemisphereIntensity: 1.0,
  hemisphereSkyHex: 0xa9c2ee,
  keyDirDefault: [-30, -60, -20],
  keyDistanceM: 70,
  exposureDefault: 1.0,
  /** `R-29.11` `AMBIENT_LUMA_FLOOR`: the least linear luminance of a map's ambient colour. */
  ambientLumaFloor: 0.4,
} as const;

/** `R-29.2`: the thresholded half-resolution bloom. */
export const BLOOM_THRESHOLD = 1.5;
/** `R-29.2`. */
export const BLOOM_STRENGTH = 0.25;
/** `R-29.2`. */
export const BLOOM_RADIUS = 0.0;
/** `R-29.3`: the vignette's darkening at the corner. */
export const VIGNETTE_STRENGTH = 0.3;
/** `R-29.3`: where the vignette starts, as a share of the half-diagonal. */
export const VIGNETTE_INNER = 0.5;
/** `R-29.1`: samples of the post chain's multisampled half-float target. */
export const POST_MSAA_SAMPLES = 4;
/** `R-29.4`: gain of loot beams and rings. */
export const LOOT_LIGHT_GAIN = 3.0;

/**
 * Presentation choices (no rule IDs) for the scattered decoration: how many of each prop
 * kind (by recipe id) the ground carries, their scale range in metres, and the radius
 * round the origin kept clear. A kind not listed is not placed (the crystal cluster is a
 * region 3 prop). Tufts stay within `PRES_GRASS_TUFT_MAX` (`09` §10.10).
 */
export const PROP_CONFIG = {
  clearRadiusM: PROP_CLEAR_RADIUS_M,
  spreadM: PROP_SPREAD_M,
  kinds: {
    tree_round: { count: 55, minScale: 3, maxScale: 5 },
    rock: { count: 35, minScale: 0.9, maxScale: 2.2 },
    bush: { count: 55, minScale: 1.1, maxScale: 2 },
    flower_pink: { count: 70, minScale: 0.7, maxScale: 1.1 },
    flower_gold: { count: 70, minScale: 0.7, maxScale: 1.1 },
    flower_white: { count: 70, minScale: 0.7, maxScale: 1.1 },
    grass_tuft: { count: 320, minScale: 0.8, maxScale: 1.4 },
  },
} as const;

/** `R-28.1` `SHADOW_LIFT_M`, metres: a blob shadow's height above the ground under it. */
export const SHADOW_LIFT_M = 0.03;
/** `R-28.1` `SHADOW_RADIUS_FRAC`: a shadow's radius as a share of the model's footprint radius. */
export const SHADOW_RADIUS_FRAC = 1.3;
/** `R-28.1` `SHADOW_RADIUS_MIN_M`, metres: the smallest base shadow radius. */
export const SHADOW_RADIUS_MIN_M = 0.25;
/** `R-28.1` `SHADOW_RADIUS_MAX_M`, metres: the largest base shadow radius. */
export const SHADOW_RADIUS_MAX_M = 4.0;
/** `R-28.1` `SHADOW_OPACITY`: a shadow's opacity on the ground. */
export const SHADOW_OPACITY = 0.45;
/** `R-28.1` `SHADOW_FADE_HEIGHT_M`, metres: the height above the ground at which a shadow is gone. */
export const SHADOW_FADE_HEIGHT_M = 2.4;
/** `R-28.1` `SHADOW_HEIGHT_SHRINK`: how much of its radius a shadow loses by the fade height. */
export const SHADOW_HEIGHT_SHRINK = 0.35;
/** `R-28.1` `SHADOW_INSTANCES_MAX`: the most shadow discs drawn. */
export const SHADOW_INSTANCES_MAX = ENEMY_INSTANCE_CAPACITY + PLAYER_INSTANCE_CAPACITY;

/** `R-29.10` `SHADOW_BLEND_EXP`: the exponent that keeps a blob shadow as dark in linear light as it was in sRGB. */
export const SHADOW_BLEND_EXP = 2.2;

/** `R-28.2` `DEATH_GHOST_POOL_MAX`: live death ghosts, the oldest dropped past it. */
export const DEATH_GHOST_POOL_MAX = 48;
/** `R-28.2` `DEATH_GHOST_S`, seconds: how long a death ghost lasts. */
export const DEATH_GHOST_S = 0.3;
/** `R-28.2` `DEATH_GHOST_WIDEN`: how far past its width a death ghost spreads as it flattens. */
export const DEATH_GHOST_WIDEN = 1.25;

/** `R-28.8` `HIT_PAUSE_CRIT_KILL_S`, seconds: the picture's hold on a player crit kill. */
export const HIT_PAUSE_CRIT_KILL_S = 0.06;
/** `R-28.8` `HIT_PAUSE_BOSS_HIT_S`, seconds: the hold on a critical hit on a boss. */
export const HIT_PAUSE_BOSS_HIT_S = 0.04;
/** `R-28.8` `HIT_PAUSE_BOSS_DEFEAT_S`, seconds: the hold when a boss is defeated. */
export const HIT_PAUSE_BOSS_DEFEAT_S = 0.08;
/** `R-28.8` `HIT_PAUSE_COOLDOWN_S`, seconds: the least between two pauses starting. */
export const HIT_PAUSE_COOLDOWN_S = 0.4;
