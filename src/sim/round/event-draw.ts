/**
 * `sim/round/event-draw` — the round-start event draw (`01` R-19.5, `10` §8 R19).
 *
 * Eligible: `minRound ≤ roundIndex` and `modes` contains the mode. With more than one
 * eligible, the event drawn at the preceding start is removed. One `u ∈ [0, 1)` is drawn from the
 * stream whenever the set is non-empty; the eligible events are walked in the order
 * `defs` lists them (ascending event id, R-16.4), accumulating `weight`, and the first
 * whose cumulative weight is `≥ u × Σweight` is picked. An empty set draws nothing.
 *
 * Two passes over `defs` and no allocation. The stream is passed in; this module
 * names no stream.
 */

import type { RoundEventDef, RoundEventId, RoundEventMode } from "@/content/keys";
import type { Rng } from "@/core/rng";

function isEligible(
  def: RoundEventDef,
  roundIndex: number,
  mode: RoundEventMode,
  excluded: RoundEventId | null,
): boolean {
  return def.minRound <= roundIndex && def.modes.includes(mode) && def.id !== excluded;
}

/**
 * Draw the event for a round start, or `null` when no event is eligible (and no draw
 * is made).
 */
export function drawRoundEvent(
  defs: readonly RoundEventDef[],
  roundIndex: number,
  mode: RoundEventMode,
  previousEventId: RoundEventId | null,
  rng: Rng,
): RoundEventDef | null {
  let eligibleCount = 0;
  for (let i = 0; i < defs.length; i += 1) {
    if (isEligible(defs[i] as RoundEventDef, roundIndex, mode, null)) eligibleCount += 1;
  }
  if (eligibleCount === 0) return null;
  const excluded = eligibleCount > 1 ? previousEventId : null;

  let total = 0;
  for (let i = 0; i < defs.length; i += 1) {
    const def = defs[i] as RoundEventDef;
    if (isEligible(def, roundIndex, mode, excluded)) total += def.weight;
  }

  const target = rng.nextFloat() * total;
  let cumulative = 0;
  let last: RoundEventDef | null = null;
  for (let i = 0; i < defs.length; i += 1) {
    const def = defs[i] as RoundEventDef;
    if (!isEligible(def, roundIndex, mode, excluded)) continue;
    cumulative += def.weight;
    last = def;
    if (cumulative >= target) return def;
  }
  return last;
}
