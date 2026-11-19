/**
 * `render/scene/feel-rules` — the numbers of the camera feel and the reward loop's presentation
 * (`R-4.8`–`R-4.12`, `R-24.12`–`R-24.15`, `R-28.9`–`R-28.12`; `09` §5.7, §15.4, §15.5). L4, headless:
 * plain data (the four effect lengths `PICKUP_SPARKLE_S`, `LOOT_COLLECT_S`, `LEVEL_UP_BURST_S` and
 * `DASH_CUE_S` live with the effects, in `render/effects/constants`). Every figure names its rule; the rulebook (`01`) owns the value and
 * `tests/unit/render/feel-rules.test.ts` pins this file to it.
 */

// -- camera (R-4.8–R-4.12) ----------------------------------------------------------------------

/** `R-4.8` `CAM_LOOKAHEAD_M`, metres: the far reach of the movement look-ahead. */
export const CAM_LOOKAHEAD_M = 1.2;
/** `R-4.8` `CAM_LOOKAHEAD_LEAD_S`, seconds: the look-ahead goal is the movement velocity times this. */
export const CAM_LOOKAHEAD_LEAD_S = 0.2;
/** `R-4.9` `CAM_FOV_KICK_DASH_DEG`, degrees. */
export const CAM_FOV_KICK_DASH_DEG = 3;
/** `R-4.9` `CAM_FOV_KICK_ULT_DEG`, degrees. */
export const CAM_FOV_KICK_ULT_DEG = 4;
/** `R-4.9` `CAM_FOV_KICK_LEVEL_DEG`, degrees. */
export const CAM_FOV_KICK_LEVEL_DEG = 2;
/** `R-4.9` `CAM_FOV_KICK_MAX_DEG`, degrees: the most the field of view ever opens. */
export const CAM_FOV_KICK_MAX_DEG = 4;
/** `R-4.9` `CAM_FOV_KICK_RISE_S`, seconds: the spring that opens the field of view. */
export const CAM_FOV_KICK_RISE_S = 0.05;
/** `R-4.9` `CAM_FOV_KICK_HOLD_S`, seconds: how long a kick's goal is held before it relaxes. */
export const CAM_FOV_KICK_HOLD_S = 0.12;
/** `R-4.9` `CAM_FOV_KICK_RETURN_S`, seconds: the spring that closes it again. */
export const CAM_FOV_KICK_RETURN_S = 0.3;
/** `R-4.10` `CAM_DENSITY_RADIUS_M`, metres: enemies inside this ring of the player count. */
export const CAM_DENSITY_RADIUS_M = 12;
/** `R-4.10` `CAM_DENSITY_LOW`: the count at and below which the camera does not pull back. */
export const CAM_DENSITY_LOW = 8;
/** `R-4.10` `CAM_DENSITY_HIGH`: the count at and above which the pull-back is full. */
export const CAM_DENSITY_HIGH = 40;
/** `R-4.10` `CAM_DENSITY_PULLBACK_M`, metres: the extra distance at full density. */
export const CAM_DENSITY_PULLBACK_M = 1.5;
/** `R-4.10` `CAM_DENSITY_SMOOTH_S`, seconds: the spring that follows the density. */
export const CAM_DENSITY_SMOOTH_S = 0.8;
/** `R-4.11` `CAM_THREAT_BIAS_FRAC`: the share of the way to the boss or lock-on target the pivot leans. */
export const CAM_THREAT_BIAS_FRAC = 0.15;
/** `R-4.11` `CAM_THREAT_BIAS_MAX_M`, metres. */
export const CAM_THREAT_BIAS_MAX_M = 2.5;
/** `R-4.11` `CAM_THREAT_BIAS_SMOOTH_S`, seconds: the spring that leans the pivot. */
export const CAM_THREAT_BIAS_SMOOTH_S = 0.4;
/** `R-4.11` `CAM_THREAT_BIAS_RANGE_M`, metres: a target farther than this does not bias (as `LOCKON_MAX_RANGE_M`). */
export const CAM_THREAT_BIAS_RANGE_M = 25;

// -- pickups (R-24.12–R-24.15) ------------------------------------------------------------------

/** `R-24.12` `XP_MAGNET_ARC_RADIUS_M`, metres: an orb this near the player curves in. */
export const XP_MAGNET_ARC_RADIUS_M = 5;
/** `R-24.12` `XP_MAGNET_ARC_AMP_M`, metres: the sideways swing of the arc. */
export const XP_MAGNET_ARC_AMP_M = 0.6;
/** `R-24.12` `XP_MAGNET_LIFT_M`, metres: the lift of the arc. */
export const XP_MAGNET_LIFT_M = 0.5;
/** `R-24.13` `PICKUP_SPARKLE_MIN_INTERVAL_S`, seconds: at most one sparkle this often. */
export const PICKUP_SPARKLE_MIN_INTERVAL_S = 0.06;
/** `R-24.14` `LOOT_COLLECT_MIN_INTERVAL_S`, seconds. */
export const LOOT_COLLECT_MIN_INTERVAL_S = 0.1;

// -- level-up, dash, ultimate, run end (R-28.9–R-28.12) -----------------------------------------

/** `R-28.9` `LEVEL_UP_BEAT_S`, seconds: the upgrade overlay arrives this long after the level-up. */
export const LEVEL_UP_BEAT_S = 0.35;
/** `R-28.10` `DASH_CUE_COOLDOWN_S`, seconds. */
export const DASH_CUE_COOLDOWN_S = 0.2;
/** `R-28.11` `HIT_PAUSE_ULTIMATE_S`, seconds: the time-of-impact emphasis of an ultimate. */
export const HIT_PAUSE_ULTIMATE_S = 0.07;
/** `R-28.12` `RUN_END_BEAT_VICTORY_S`, seconds. */
export const RUN_END_BEAT_VICTORY_S = 0.5;
/** `R-28.12` `RUN_END_BEAT_DEFEAT_S`, seconds. */
export const RUN_END_BEAT_DEFEAT_S = 0.6;
/** `R-28.12` `RUN_END_TIME_SCALE`: the presentation clock's rate at the bottom of the slow-down. */
export const RUN_END_TIME_SCALE = 0.35;
/** `R-28.12` `RUN_END_SLOW_IN_S`, seconds: the slow-down eases in over this. */
export const RUN_END_SLOW_IN_S = 0.12;
/** `R-28.12` `RUN_END_PUSH_IN_M`, metres: how far the camera closes in over the beat. */
export const RUN_END_PUSH_IN_M = 1.6;
/** `R-28.12` `RUN_END_BOSS_BLEND`: on a victory the pivot moves this share of the way to the fallen boss. */
export const RUN_END_BOSS_BLEND = 0.5;
/** `R-28.12` `RUN_END_LOW_POINT_M`, metres: the height above the player's feet that must stay unoccluded at the end of the beat. */
export const RUN_END_LOW_POINT_M = 0.4;
/** `R-4.13` `CAM_FRAME_BOUND`: the largest normalised screen offset (0 centre, 1 edge) the player's chest may reach. */
export const CAM_FRAME_BOUND = 0.6;
/** `R-28.12` `RUN_END_LOS_STEP_M`, metres: the step the eye is walked in by to clear a low solid. */
export const RUN_END_LOS_STEP_M = 0.25;
/** `R-28.12` `RUN_END_FOCUS_MAX_M`, metres: the most the pivot moves toward a fallen boss. */
export const RUN_END_FOCUS_MAX_M = 2;
/** `R-28.12` `RUN_END_FRAME_BOUND`: the largest normalised screen offset the player's centre (0.9 m up) may reach at the end of the beat. */
export const RUN_END_FRAME_BOUND = 0.5;
/** `R-28.14` `RUN_END_PITCH_RAD`, radians (60 degrees): the elevation the camera rises to over a defeat beat, so the eye looks down over the crowd around the fallen player. */
export const RUN_END_PITCH_RAD = (60 * Math.PI) / 180;
/** `R-28.14` `RUN_END_CLEAR_INNER_M`, metres: inside this ground distance of the player a crowd member is shrunk away by the end of the beat. */
export const RUN_END_CLEAR_INNER_M = 1.9;
/** `R-28.14` `RUN_END_CLEAR_OUTER_M`, metres: the shrink fades out to nothing at this ground distance. */
export const RUN_END_CLEAR_OUTER_M = 2.8;
/** `R-28.14` `RUN_END_PIVOT_HEIGHT_M`, metres: the height above the player's feet the pivot comes down to over the beat, the player's centre, so the rise in pitch keeps the player at the middle of the frame. */
export const RUN_END_PIVOT_HEIGHT_M = 0.9;
