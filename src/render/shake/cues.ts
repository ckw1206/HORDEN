/**
 * `render/shake/cues` — the shake cue table of `R-28.4`. L4, headless.
 *
 * `02` §8.2 says no shake event exists, so the cues are derived here from what happened:
 * the player took a hit, took a heavy (knockback) hit, landed a critical hit, fired an
 * ultimate, or a boss fell. Each cue turns into one {@link ShakeController.addImpulse} call,
 * and the cues that can arrive many times a second carry a cooldown so a crowd cannot flush
 * the larger impulses out of the controller's ring (`R-4.5`). Time is the caller's render
 * clock in seconds; nothing here reads a clock or draws a random number.
 */

import type { ShakeController } from "./shake-controller";

/** `R-28.4` `SHAKE_HURT_MIN`: the impulse of the smallest hit the player takes. */
export const SHAKE_HURT_MIN = 0.06;
/** `R-28.4` `SHAKE_HURT_MAX`: the impulse of a hit of `SHAKE_HURT_FULL_AMOUNT` or more. */
export const SHAKE_HURT_MAX = 0.22;
/** `R-28.4` `SHAKE_HURT_FULL_AMOUNT`: the damage at which a hurt cue reaches its largest impulse. */
export const SHAKE_HURT_FULL_AMOUNT = 40;
/** `R-28.4` `SHAKE_HURT_COOLDOWN_S`, seconds. */
export const SHAKE_HURT_COOLDOWN_S = 0.1;
/** `R-28.4` `SHAKE_HEAVY`: the impulse of a knockback on the player. */
export const SHAKE_HEAVY = 0.2;
/** `R-28.4` `SHAKE_HEAVY_COOLDOWN_S`, seconds. */
export const SHAKE_HEAVY_COOLDOWN_S = 0.25;
/** `R-28.4` `SHAKE_CRIT`: the impulse of a critical hit the player lands. */
export const SHAKE_CRIT = 0.04;
/** `R-28.4` `SHAKE_CRIT_COOLDOWN_S`, seconds. */
export const SHAKE_CRIT_COOLDOWN_S = 0.15;
/** `R-28.4` `SHAKE_ULTIMATE`: the impulse of an ultimate. */
export const SHAKE_ULTIMATE = 0.3;
/** `R-28.4` `SHAKE_BOSS_DEFEAT`: the impulse of a boss falling. */
export const SHAKE_BOSS_DEFEAT = 0.35;

/** `R-28.9` `SHAKE_LEVEL_UP`: the impulse of a level-up. */
export const SHAKE_LEVEL_UP = 0.1;

/** The cue table: one method per row of `R-28.4`. Each returns whether an impulse was added. */
export interface ShakeCues {
  /** The player took `amount` damage at `nowS`. */
  playerHurt(amount: number, nowS: number): boolean;
  /** The player was knocked back at `nowS` (a boss slam, a charge). */
  heavyHit(nowS: number): boolean;
  /** The player landed a critical hit at `nowS`. */
  crit(nowS: number): boolean;
  /** An ultimate fired. */
  ultimate(): boolean;
  /** A boss was defeated. */
  bossDefeated(): boolean;
  /** The player reached a level (`R-28.9`). */
  levelUp(): boolean;
  /** Forget every cooldown (a new run). */
  reset(): void;
}

const HURT = 0;
const HEAVY = 1;
const CRIT = 2;
const NEVER = -1e9;

/** Build the cue table over `shake`. */
export function createShakeCues(
  shake: Pick<ShakeController, "addImpulse" | "liveImpulses">,
): ShakeCues {
  const last = new Float64Array(3).fill(NEVER);
  // The controller stores no impulse while disabled, so a live impulse after the call means
  // the cue was taken.
  const add = (amount: number): boolean => {
    shake.addImpulse(amount);
    return shake.liveImpulses > 0;
  };
  return {
    playerHurt(amount: number, nowS: number): boolean {
      if (nowS - last[HURT]! < SHAKE_HURT_COOLDOWN_S) return false;
      last[HURT] = nowS;
      const f =
        amount >= SHAKE_HURT_FULL_AMOUNT ? 1 : amount > 0 ? amount / SHAKE_HURT_FULL_AMOUNT : 0;
      return add(SHAKE_HURT_MIN + (SHAKE_HURT_MAX - SHAKE_HURT_MIN) * f);
    },
    heavyHit(nowS: number): boolean {
      if (nowS - last[HEAVY]! < SHAKE_HEAVY_COOLDOWN_S) return false;
      last[HEAVY] = nowS;
      return add(SHAKE_HEAVY);
    },
    crit(nowS: number): boolean {
      if (nowS - last[CRIT]! < SHAKE_CRIT_COOLDOWN_S) return false;
      last[CRIT] = nowS;
      return add(SHAKE_CRIT);
    },
    ultimate(): boolean {
      return add(SHAKE_ULTIMATE);
    },
    bossDefeated(): boolean {
      return add(SHAKE_BOSS_DEFEAT);
    },
    levelUp(): boolean {
      return add(SHAKE_LEVEL_UP);
    },
    reset(): void {
      last.fill(NEVER);
    },
  };
}
