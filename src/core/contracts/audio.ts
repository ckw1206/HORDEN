/**
 * `core/contracts/audio` — the default audio slider positions (`R-31.3`). L0.
 *
 * They live in `core` because the save defaults (`services/save`) and the mixer
 * (`services/audio`) both need them and neither may import the other's internals.
 */

/** `R-31.3` `AUDIO_DEFAULT_MASTER`: the master slider of a fresh profile. */
export const AUDIO_DEFAULT_MASTER = 0.8;
/** `R-31.3` `AUDIO_DEFAULT_MUSIC`: the music slider of a fresh profile. */
export const AUDIO_DEFAULT_MUSIC = 0.6;
/** `R-31.3` `AUDIO_DEFAULT_SFX`: the SFX slider of a fresh profile. */
export const AUDIO_DEFAULT_SFX = 0.8;
