/**
 * `render/harness/lab-driver` — the pure per-frame feedback bookkeeping for the
 * §11.3 harness (`09` §7.2/§7.3). L4, headless: it turns one tick's events into
 * the flash window the frame builder reads, and decays it. Kept pure so the
 * feedback rule is unit-testable and the WebGL entry holds no game logic.
 */

import type { GameEvent } from "@/core/events";
import { idx } from "@/core/ecs";
import { isDamageDealt } from "@/core/events";
import { HIT_FLASH_S } from "./lab-frame";

/**
 * Fold a tick's events into the flash window: every `DamageDealt` sets its
 * target's flash to the full window (`09` §7.3: a hit pulses the target bright
 * for `PRES_HIT_FLASH_S`). Returns a new map; the input is not mutated.
 */
export function watchDamageFeedback(
  events: readonly GameEvent[],
  previous: ReadonlyMap<number, number>,
): Map<number, number> {
  const next = new Map(previous);
  for (const event of events) {
    if (isDamageDealt(event)) next.set(idx(event.targetHandle), HIT_FLASH_S);
  }
  return next;
}

/**
 * Decay the flash window by one rendered frame (`secondsPerFrame`), dropping
 * entries that reach zero. Returns a new map; the input is not mutated.
 */
export function decayFlashWindow(
  previous: ReadonlyMap<number, number>,
  secondsPerFrame: number,
): Map<number, number> {
  const next = new Map<number, number>();
  for (const [index, remaining] of previous) {
    const value = remaining - secondsPerFrame;
    if (value > 0) next.set(index, value);
  }
  return next;
}
