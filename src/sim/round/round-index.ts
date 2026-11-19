/**
 * `sim/round/round-index` — the round index (`01` R-19.1).
 *
 * Classic: `(regionIndex − 1) × WAVES_PER_WAVE_REGION + max(waveIndex, 1)`.
 * Survival: `1 + floor(runTimeS / WAVE_DURATION_S)`. Both are pure functions of state
 * the stage machine and the run timer already hold.
 */

import { TICKS_PER_SECOND } from "@/core/time";
import { LIVE_TUNING } from "@/content/tuning";
import { WAVES_PER_WAVE_REGION, type StageFsm } from "../stage";

/** R-19.1's Classic index for the stage machine's current region and wave. */
export function classicRoundIndex(stage: StageFsm): number {
  return (stage.regionIndex - 1) * WAVES_PER_WAVE_REGION + Math.max(stage.waveIndex, 1);
}

/**
 * R-19.1's Survival index. `runTimeS` is a whole number of ticks over
 * `TICKS_PER_SECOND`, so the elapsed tick count is recovered by rounding and the
 * division is done in integers: a boundary lands on exactly the tick it should.
 */
export function survivalRoundIndex(runTimeS: number): number {
  const ticks = Math.round(runTimeS * TICKS_PER_SECOND);
  return 1 + Math.floor(ticks / LIVE_TUNING.waveDurationTicks);
}
