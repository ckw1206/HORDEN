/**
 * `sim/abilities/behaviors/ground-zone` — the **`ground_zone`** delivery kind
 * (`04` §4.1, `R-5.6` `ground_targeted`, `R-5.13`): a persistent zone at the
 * ground point, the centroid of the hostile units within `range` of the caster
 * (the `ground_targeted` definition), ticking every `areaTickIntervalS` for
 * `areaDurationS`. With no unit in range nothing is placed.
 */

import { secondsToTicks } from "@/core/time";
import { RANGE_EPSILON_M } from "../../combat/targeting";
import { gatherHostiles } from "../../systems/ability-targets";
import { spawnAbilityZone } from "../../systems/ability-zones";
import type { AbilityInstance } from "../instance";
import { createAbilityStats, fillAbilityStats } from "../stats";
import type { Behavior, BehaviorContext, BehaviorFactory } from "./behavior";
import type { ProjectileBehaviorContext } from "./projectile";

const LEVEL_ONE = createAbilityStats();

export const groundZoneBehaviorFactory: BehaviorFactory = (ctx: BehaviorContext): Behavior => {
  const pctx = ctx as ProjectileBehaviorContext;
  const def = pctx.def;
  const interval = secondsToTicks(def.areaTickIntervalS);
  return {
    isReady(instance: AbilityInstance): boolean {
      return instance.firesAutomatically && instance.cooldownRemainingTicks === 0;
    },
    fire(instance: AbilityInstance): number {
      const area = pctx.area;
      if (area === null || area === undefined || area.sim === null) return 0;
      const stats = pctx.stats ?? fillAbilityStats(def, 1, LEVEL_ONE);
      const reach = stats.range + RANGE_EPSILON_M;
      const list = area.hostiles;
      gatherHostiles(area.sim, area.originX, area.originZ, reach, list);
      let sumX = 0;
      let sumZ = 0;
      let n = 0;
      for (let i = 0; i < list.count; i += 1) {
        const hit = list.items[i]!;
        const dx = hit.x - area.originX;
        const dz = hit.z - area.originZ;
        if (dx * dx + dz * dz > reach * reach) continue;
        sumX += hit.x;
        sumZ += hit.z;
        n += 1;
      }
      if (n === 0) return 0;
      spawnAbilityZone(area.sim, def, stats, area.ownerHandle, {
        x: sumX / n,
        z: sumZ / n,
        follow: false,
        durationTicks: secondsToTicks(stats.areaDurationS),
        hits: -1,
        intervalTicks: interval,
        refresh: false,
      });
      return instance.cadenceTicks;
    },
    tick(): void {
      // The zone runtime advances the zone.
    },
  };
};
