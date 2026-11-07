/**
 * `app/run/hit-flash-sink` — the run's per-frame hit-flash queue (`09` §7.3). L6.
 *
 * The sim emits its events tick by tick. The app only needs the target of each
 * `DamageDealt`, so the sink records those packed handles (R-16.7) in one preallocated
 * buffer and the frame drains it into the renderer once per frame. Nothing is allocated
 * per event. A frame with more hits than the buffer holds drops the surplus: a flash is
 * cosmetic and never feeds back into sim state.
 */

import type { EventKind, GameEvent } from "@/core/events";
import { isDamageDealt } from "@/render/harness";
import type { EventSink } from "@/core/contracts";

/** Hits one frame can queue; later hits in the same frame are not flashed. */
export const HIT_FLASH_QUEUE_CAPACITY = 1024;

/** An event sink that queues `DamageDealt` targets until drained. */
export interface HitFlashSink extends EventSink {
  /** Pass every queued target to `flash`, then empty the queue. */
  drain(flash: (handle: number) => void): void;
}

/** Build a sink with a fixed-capacity queue. */
export function createHitFlashSink(capacity: number = HIT_FLASH_QUEUE_CAPACITY): HitFlashSink {
  const targets = new Float64Array(capacity);
  let count = 0;
  return {
    emit<K extends EventKind>(event: GameEvent<K>): void {
      // The sanctioned structural narrowing (NS-1: no branch on `.kind` outside a registry).
      if (count >= capacity || !isDamageDealt(event)) return;
      targets[count] = event.targetHandle;
      count += 1;
    },
    drain(flash: (handle: number) => void): void {
      for (let i = 0; i < count; i += 1) flash(targets[i]!);
      count = 0;
    },
  };
}
