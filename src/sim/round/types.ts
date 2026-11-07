/**
 * `sim/round/types` — the round state `world.round` holds (`01` R-19.3, `02` §2.2).
 *
 * `RoundSystem` is the single writer. Every field is hashed (R-16.5, `02` §7.4
 * step 3c) and none is read by `render`; other systems read only the event-set
 * modifiers (`eventSpawnMult`, `eventXpMult`) and the stat buff through
 * `world.round` (R-19.3).
 *
 * The record is flat and fully allocated at construction: an event starting or
 * ending sets fields in place and allocates nothing, because `RoundSystem` runs on
 * the tick hot path (`AGENTS.md` §4), and the fold reads each leaf by a plain path
 * (`sim/hash/hashed-fields`, `ROUND_STATE_PLACEMENT`).
 */

import type { EntityHandle } from "@/core/ids";
import type { RoundEventId } from "@/content/keys";

/**
 * The state of the round loop.
 *
 * The inert state ({@link createRoundState}) means "no round has started and no event
 * is active": `RoundSystem` reads it as idle, and every modifier is neutral.
 */
export interface RoundState {
  /**
   * The index of the round most recently started (R-19.1), 1-based; `0` before the
   * first round starts. A gate encounter is not a round and leaves the value at its
   * last one. A reader that needs a round while none has started clamps to 1, the
   * way R-19.1 clamps `waveIndex` with `max(waveIndex, 1)`.
   */
  roundIndex: number;
  /** The active event's id, or `null` while none is active (R-19.6: at most one). */
  eventId: RoundEventId | null;
  /** Ticks left on the active event; `0` while none is active. Counts only while `RoundSystem` runs. */
  eventTicksRemaining: number;
  /** Effect state, `spawn_fleeing_enemy`: the treasure imp's handle, or `null` (R-19.7). */
  eventImpHandle: EntityHandle | null;
  /** Effect state, `hazard_rain`: the tick of the next star placement; `0` while none is scheduled (R-19.7). */
  eventNextStarTick: number;
  /** Effect state, `hazard_rain`: the live star telegraph's handle, or `null`; at most one (R-19.7). */
  eventTelegraphHandle: EntityHandle | null;
  /** The id of the event drawn at the preceding round start, or `null`; the draw excludes it when more than one is eligible (R-19.5). */
  previousEventId: RoundEventId | null;
  /** True from a round clear until its round-end choice has opened (R-19.10). */
  pendingRoundChoice: boolean;
  /** The spawn-rate multiplier an event sets; `1` when none does (R-11.17, R-19.7). */
  eventSpawnMult: number;
  /** The XP-orb multiplier an event sets; `1` when none does (R-9.1, R-19.7). */
  eventXpMult: number;
  /** The `damagePct` entry of the event's in-run stat buff; `0` when none (R-19.7, `05` §5.4). */
  buffDamagePct: number;
  /** The regeneration entry, HP per second, of the event's in-run stat buff; `0` when none (R-19.7). */
  buffRegenPerS: number;
}

/** The inert round state a new world starts with: no round, no event, neutral modifiers. */
export function createRoundState(): RoundState {
  return {
    roundIndex: 0,
    eventId: null,
    eventTicksRemaining: 0,
    eventImpHandle: null,
    eventNextStarTick: 0,
    eventTelegraphHandle: null,
    previousEventId: null,
    pendingRoundChoice: false,
    eventSpawnMult: 1,
    eventXpMult: 1,
    buffDamagePct: 0,
    buffRegenPerS: 0,
  };
}
