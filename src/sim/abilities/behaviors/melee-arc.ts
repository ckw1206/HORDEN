/**
 * `sim/abilities/behaviors/melee-arc` — the **`melee_arc`** delivery kind
 * (`04` §4.1, `R-5.6` directional, `R-5.12`).
 *
 * An instantaneous sweep at the caster: one damage instance per hostile unit whose
 * centre is within `range` (plus its capsule radius) and within half the arc's
 * `angleDeg` of the aim, ascending by entity index. Knockback is a `R-3.12`
 * impulse along caster-to-victim (bosses are immune, `R-12.10`). The arc test is a
 * dot product against `cos` of the authored half-angle; no selection depends on a
 * transcendental of a runtime value (`R-16.6`).
 */

import { secondsToTicks } from "@/core/time";
import { spawnAbilityZone } from "../../systems/ability-zones";
import type { AbilityInstance } from "../instance";
import { createAbilityStats, fillAbilityStats } from "../stats";
import type { Behavior, BehaviorContext, BehaviorFactory } from "./behavior";
import { strikeSector } from "./sector-strike";
import type { ProjectileBehaviorContext } from "./projectile";

const LEVEL_ONE = createAbilityStats();

export const meleeArcBehaviorFactory: BehaviorFactory = (ctx: BehaviorContext): Behavior => {
  const pctx = ctx as ProjectileBehaviorContext;
  const def = pctx.def;
  const spacing = secondsToTicks(def.multiHitIntervalS);
  return {
    isReady(instance: AbilityInstance): boolean {
      return instance.firesAutomatically && instance.cooldownRemainingTicks === 0;
    },
    fire(instance: AbilityInstance): number {
      const area = pctx.area;
      if (area === null || area === undefined || area.sim === null) return 0;
      const stats = pctx.stats ?? fillAbilityStats(def, 1, LEVEL_ONE);
      strikeSector(area.sim, def, area, stats, stats.range);
      // `R-5.12`: the later hits sweep the same origin and aim, `multiHitIntervalS` apart.
      if (stats.multiHitTicks > 1) {
        spawnAbilityZone(area.sim, def, stats, area.ownerHandle, {
          x: area.originX,
          z: area.originZ,
          follow: false,
          durationTicks: -1,
          hits: stats.multiHitTicks - 1,
          intervalTicks: spacing,
          refresh: false,
          startDelayTicks: spacing,
          aimX: area.aimX,
          aimZ: area.aimZ,
        });
      }
      return instance.cadenceTicks;
    },
    tick(): void {
      // No per-instance state: the sweep is instantaneous.
    },
  };
};
