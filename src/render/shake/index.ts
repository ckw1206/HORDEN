// `render/shake` barrel (10-modules.md §3.1, §4.1). The shake module's public surface: the
// trauma controller and its type. The budget it spends is the scene module's (`R-4.5`), and
// the impulses it is given come from whatever derives them from events (`02` §8.2).
export { createShakeController } from "./shake-controller";
export type { ShakeController } from "./shake-controller";
export {
  SHAKE_DECAY_S,
  SHAKE_IMPULSE_CAP,
  SHAKE_MAX_AMPLITUDE_M,
  SHAKE_MAX_YAW_RAD,
} from "./shake-controller";
export type { ShakePose } from "./shake-controller";
export {
  SHAKE_BOSS_DEFEAT,
  SHAKE_CRIT,
  SHAKE_CRIT_COOLDOWN_S,
  SHAKE_HEAVY,
  SHAKE_HEAVY_COOLDOWN_S,
  SHAKE_HURT_COOLDOWN_S,
  SHAKE_HURT_FULL_AMOUNT,
  SHAKE_HURT_MAX,
  SHAKE_HURT_MIN,
  SHAKE_LEVEL_UP,
  SHAKE_ULTIMATE,
  createShakeCues,
} from "./cues";
export type { ShakeCues } from "./cues";
