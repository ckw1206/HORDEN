/**
 * `services/audio/constants` — the mixer's tunables, one export per `R-31.x` table row. L3.
 *
 * The values are the rulebook's (`01` §31); `tests/unit/rule-values.test.ts` pins each one to
 * the literal the rule states. Presentation only: nothing here is read by the sim.
 */

/** `R-31.2` `AUDIO_RANGE_DB`: the decibels between a full slider and the quietest audible one. */
export const AUDIO_RANGE_DB = 40;
/** `R-31.2` `AUDIO_SLIDER_FLOOR`: a slider at or below this position is silence. */
export const AUDIO_SLIDER_FLOOR = 0.01;
/** `R-31.2` `AUDIO_PARAM_RAMP_S`: the time a gain change takes, so a drag does not click. */
export const AUDIO_PARAM_RAMP_S = 0.03;
/** `R-31.3` `AUDIO_UI_BUS_GAIN`: the fixed trim on the UI bus, which follows the SFX slider. */
export const AUDIO_UI_BUS_GAIN = 0.8;
/** `R-31.3` `AUDIO_MUSIC_BUS_GAIN`: the fixed trim on the music bus. */
export const AUDIO_MUSIC_BUS_GAIN = 0.8;
/** `R-31.4` `AUDIO_LIMITER_THRESHOLD_DB`. */
export const AUDIO_LIMITER_THRESHOLD_DB = -12;
/** `R-31.4` `AUDIO_LIMITER_KNEE_DB`. */
export const AUDIO_LIMITER_KNEE_DB = 6;
/** `R-31.4` `AUDIO_LIMITER_RATIO`. */
export const AUDIO_LIMITER_RATIO = 12;
/** `R-31.4` `AUDIO_LIMITER_ATTACK_S`. */
export const AUDIO_LIMITER_ATTACK_S = 0.003;
/** `R-31.4` `AUDIO_LIMITER_RELEASE_S`. */
export const AUDIO_LIMITER_RELEASE_S = 0.15;
/** `R-31.5` `AUDIO_VOICES_SFX`: concurrent one-shots on the SFX bus. */
export const AUDIO_VOICES_SFX = 24;
/** `R-31.5` `AUDIO_VOICES_UI`: concurrent one-shots on the UI bus. */
export const AUDIO_VOICES_UI = 4;
/** `R-31.5` `AUDIO_VOICES_MUSIC`: concurrent stingers on the music bus. */
export const AUDIO_VOICES_MUSIC = 2;
/** `R-31.5` `AUDIO_NEVER_STEAL_PRIORITY`: a voice of this priority or higher is never evicted. */
export const AUDIO_NEVER_STEAL_PRIORITY = 2;
/** `R-31.6` `AUDIO_RATE_PER_BUS_S`: plays one bus admits in any one second (priority below the never-steal level). */
export const AUDIO_RATE_PER_BUS_S = 30;
/** `R-31.7` `AUDIO_GAIN_JITTER`: a play's gain varies by up to this fraction either way. */
export const AUDIO_GAIN_JITTER = 0.1;
/** `R-31.7` `AUDIO_JITTER_SEED`: the seed of the audio-only jitter stream. */
export const AUDIO_JITTER_SEED = 0x9e3779b1;
/** `R-31.8` `AUDIO_REF_DIST_M`: inside this distance a world sound is at full level. */
export const AUDIO_REF_DIST_M = 8;
/** `R-31.8` `AUDIO_MAX_DIST_M`: at this distance and beyond a world sound is not played. */
export const AUDIO_MAX_DIST_M = 45;
/** `R-31.8` `AUDIO_PAN_MAX`: the stereo pan of a sound straight to the listener's side. */
export const AUDIO_PAN_MAX = 0.7;
/** `R-31.9` `AUDIO_STREAK_WINDOW_S`: a pickup within this time of the last one extends the streak. */
export const AUDIO_STREAK_WINDOW_S = 0.6;
/** `R-31.9` `AUDIO_STREAK_STEP_SEMITONES`: the pitch rise per streak step. */
export const AUDIO_STREAK_STEP_SEMITONES = 1;
/** `R-31.9` `AUDIO_STREAK_MAX_STEPS`: the streak stops rising here. */
export const AUDIO_STREAK_MAX_STEPS = 12;
/** `R-31.10` `AUDIO_PAUSE_SFX_GAIN`: the world's SFX level while the run is paused (the UI bus is unaffected). */
export const AUDIO_PAUSE_SFX_GAIN = 0;
/** `R-31.10` `AUDIO_PAUSE_MUSIC_GAIN`: the music level while the run is paused. */
export const AUDIO_PAUSE_MUSIC_GAIN = 0.2;
/** `R-31.11` `AUDIO_STEP_STRIDE_M`: the distance on foot between two footsteps. */
export const AUDIO_STEP_STRIDE_M = 2.2;
/** `R-31.11` `AUDIO_DASH_SPEED_MPS`: a ground speed above this, newly reached, is a dash. */
export const AUDIO_DASH_SPEED_MPS = 25;
/** `R-31.11` `AUDIO_JUMP_RISE_MPS`: the climb rate that tells a jump from a step down. */
export const AUDIO_JUMP_RISE_MPS = 2;
/** `R-31.12` `AUDIO_HEAVY_HIT_AMOUNT`: a hit of at least this damage plays the heavy cue. */
export const AUDIO_HEAVY_HIT_AMOUNT = 40;
/** `R-31.13` `AUDIO_PRELOAD_CONCURRENCY`: files fetched at once after the unlock. */
export const AUDIO_PRELOAD_CONCURRENCY = 6;
/** `R-31.13` `AUDIO_QUEUE_CAPACITY`: events one frame can queue for the mixer; later ones are dropped. */
export const AUDIO_QUEUE_CAPACITY = 512;
