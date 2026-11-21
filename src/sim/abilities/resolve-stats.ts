/**
 * `sim/abilities/resolve-stats` — a player ability's numbers as the run fires them: the level
 * track (`fillAbilityStats`), then the tree tunings (`R-22.16`), then the class's reach ceiling
 * on `range` (`R-20.13`). Every cast and targeting read goes through here, so the ceiling cannot
 * be skipped. Allocation-free.
 */

import type { AbilityDef } from "@/content/abilities";
import type { BuildTuning } from "@/content/skill-trees";
import { fillAbilityStats, type AbilityStats } from "./stats";
import { applyTunings } from "./tunings";

/**
 * Fill `out` with `def`'s numbers at `level` under the run's `tunings`, with `range` held at or
 * below `attackRangeMax` (`R-20.13`). `radiusM` and `chainRangeM` are not reach and are left as
 * they are.
 */
export function resolveAbilityStats(
  def: AbilityDef,
  level: number,
  tunings: readonly BuildTuning[],
  attackRangeMax: number,
  out: AbilityStats,
): AbilityStats {
  fillAbilityStats(def, level, out);
  applyTunings(tunings, def.id, out);
  if (out.range > attackRangeMax) out.range = attackRangeMax;
  return out;
}
