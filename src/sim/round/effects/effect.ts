/**
 * `sim/round/effects/effect` — the round-event effect contract (`01` R-19.8, `10` §8
 * R18).
 *
 * An effect implements `start`, `tick` and `end`. It is stateless: everything it
 * keeps lives in `world.round` (hashed) or in the per-system {@link RoundScratch}
 * (buffers every use overwrites before it reads). It reads its parameters from the
 * event record, which the content validator has already checked (`AGENTS.md` §4).
 *
 * `STREAM_EVENT` is the only gameplay stream an effect may draw from (R-19.4, R-16.2).
 */

import type { RoundEventDef } from "@/content/keys";
import { secondsToTicks } from "@/core/time";
import type { Sim } from "../../bootstrap";
import type { RoundScratch } from "./scratch";

/** What an effect step is handed. */
export interface RoundEffectContext {
  readonly sim: Sim;
  /** The active event's record. */
  readonly def: RoundEventDef;
  /** Reusable buffers, never read before they are written. */
  readonly scratch: RoundScratch;
}

/** The three steps of an effect (R-19.8). */
export interface RoundEventEffect {
  /**
   * Whether the event can take effect now. A round start that draws an event whose
   * `canStart` is `false` redraws once, then runs no event, so a banner is never shown
   * for an event that cannot happen (R-19.5). Absent means always startable.
   */
  canStart?(ctx: RoundEffectContext): boolean;
  /** Called once, on the tick the event starts. */
  start(ctx: RoundEffectContext): void;
  /** Called once per tick the event stays active, after the start tick. */
  tick(ctx: RoundEffectContext): void;
  /** Called once when the event ends, by elapsed ticks or by its round clearing (R-19.6). */
  end(ctx: RoundEffectContext): void;
}

/** A numeric effect parameter; the validator guarantees it is present and numeric. */
export function numberParam(def: RoundEventDef, name: string): number {
  return def.effect.params[name] as number;
}

/** A string effect parameter; the validator guarantees it is present and a string. */
export function stringParam(def: RoundEventDef, name: string): string {
  return def.effect.params[name] as string;
}

/** The event's duration in ticks (R-19.6, converted once per use by R-1.1's rounding). */
export function eventDurationTicks(def: RoundEventDef): number {
  return secondsToTicks(def.durationS);
}
