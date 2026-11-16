/**
 * `app/run/hit-flash-sink` — the run's per-frame hit-flash queue (`09` §7.3). L6.
 *
 * The sim emits its events tick by tick. A flash cue is not one uniform thing: what a hit
 * is worth depends on how hard it landed, whether it was a critical hit and who took it
 * (`09` §7.1, §7.3), so the sink keeps those payload fields of each `DamageDealt` beside
 * its packed target handle (R-16.7) instead of dropping them at intake. Every field has its
 * own preallocated column, so a queued hit allocates nothing, and the drain hands the
 * consumer one reused record for the whole queue. A frame with more hits than the buffer
 * holds drops the surplus: a flash is cosmetic and never feeds back into sim state
 * (R-2.12).
 */

import type { EventKind, GameEvent } from "@/core/events";
import { isDamageDealt, isDamageEvaded } from "@/core/events";
import type { EventSink } from "@/core/contracts";

/** Hits one frame can queue; later hits in the same frame are not flashed. */
export const HIT_FLASH_QUEUE_CAPACITY = 1024;

/**
 * What one queued hit carries to the flash cue: the payload fields a cue is made of, not
 * the target (the drain passes the target handle on its own). One record serves a whole
 * drain, so it is only valid while the callback runs — copy anything kept past it.
 */
export interface HitFlashRecord {
  /** The damage the hit dealt (`DamageDealt.amount`). */
  amount: number;
  /** Whether the hit was a critical hit. */
  wasCrit: boolean;
  /** The packed handle of the entity that dealt the hit (R-16.7). */
  sourceHandle: number;
  /** The hit was evaded (`DamageEvaded`, R-21.5): `amount` is 0 and `wasCrit` false. */
  evaded: boolean;
}

/** An event sink that queues `DamageDealt` and `DamageEvaded` hits until drained. */
export interface HitFlashSink extends EventSink {
  /** Pass every queued target and its hit record to `flash`, then empty the queue. */
  drain(flash: (handle: number, info: HitFlashRecord) => void): void;
}

/** Build a sink with a fixed-capacity queue. */
export function createHitFlashSink(capacity: number = HIT_FLASH_QUEUE_CAPACITY): HitFlashSink {
  // One column per field: a hit goes in without allocating, and a drain reads the columns
  // back in arrival order.
  const targets = new Float64Array(capacity);
  const amounts = new Float64Array(capacity);
  const sources = new Float64Array(capacity);
  const crits = new Uint8Array(capacity);
  const evades = new Uint8Array(capacity);
  const record: HitFlashRecord = { amount: 0, wasCrit: false, sourceHandle: 0, evaded: false };
  let count = 0;
  return {
    emit<K extends EventKind>(event: GameEvent<K>): void {
      // The sanctioned structural narrowing (NS-1: no branch on `.kind` outside a registry).
      if (count >= capacity) return;
      if (isDamageEvaded(event)) {
        targets[count] = event.targetHandle;
        amounts[count] = 0;
        sources[count] = event.sourceHandle;
        crits[count] = 0;
        evades[count] = 1;
        count += 1;
        return;
      }
      if (!isDamageDealt(event)) return;
      const i = count;
      evades[i] = 0;
      targets[i] = event.targetHandle;
      amounts[i] = event.amount;
      sources[i] = event.sourceHandle;
      crits[i] = event.wasCrit ? 1 : 0;
      count += 1;
    },
    drain(flash: (handle: number, info: HitFlashRecord) => void): void {
      for (let i = 0; i < count; i += 1) {
        record.amount = amounts[i]!;
        record.wasCrit = crits[i] === 1;
        record.sourceHandle = sources[i]!;
        record.evaded = evades[i] === 1;
        flash(targets[i]!, record);
      }
      count = 0;
    },
  };
}
