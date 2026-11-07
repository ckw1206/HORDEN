/**
 * `sim/spawn/round-burst` — `R-11.24`'s round-start spawn burst.
 *
 * At each round start (`R-19.2`) the round system calls {@link applyRoundBurst}:
 * the accumulator gains `ROUND_BURST_BASE_POINTS + ROUND_BURST_STEP_POINTS ×
 * (roundIndex − 1)` points, then the `R-11.13` backlog clamp applies, so the burst
 * never lifts the accumulator past `SPAWN_BUDGET_BACKLOG_MAX`.
 *
 * The burst draws nothing and places nothing: the points sit in the accumulator
 * and the ordinary director path (`R-11.15` placement, `STREAM_SIM`) spends them,
 * under the `R-11.14` caps (at cap, spawns pause and the points wait, clamped).
 */

import {
  ROUND_BURST_BASE_POINTS,
  ROUND_BURST_STEP_POINTS,
  SPAWN_BUDGET_BACKLOG_MAX,
} from "@/content/balance";

/** The slice of the director state the burst writes. */
export interface RoundBurstTarget {
  /** The spawn accumulator, in points (`R-11.13`). */
  budget: number;
}

/** `R-11.24` — the points a round's burst adds, before the clamp. A round below 1 counts as 1. */
export function roundBurstPoints(roundIndex: number): number {
  const round = roundIndex < 1 ? 1 : roundIndex;
  return ROUND_BURST_BASE_POINTS + ROUND_BURST_STEP_POINTS * (round - 1);
}

/**
 * `R-11.24` — adds the round's burst to the accumulator and clamps it to
 * `SPAWN_BUDGET_BACKLOG_MAX`. Allocates nothing and draws no random number.
 */
export function applyRoundBurst(target: RoundBurstTarget, roundIndex: number): void {
  const next = target.budget + roundBurstPoints(roundIndex);
  target.budget = next > SPAWN_BUDGET_BACKLOG_MAX ? SPAWN_BUDGET_BACKLOG_MAX : next;
}
