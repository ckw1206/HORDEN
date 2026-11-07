/**
 * `sim/abilities/behaviors/aura` — the **`aura`** delivery kind (`04` §4.1,
 * `R-5.13`): a persistent self-centred zone for `areaDurationS`, ticking every
 * `areaTickIntervalS` and following the player. A re-cast while the ability's aura
 * is live refreshes its expiry instead of stacking a second one, so the aura
 * persists for as long as the ability keeps firing.
 */

import { secondsToTicks } from "@/core/time";
import { spawnAbilityZone } from "../../systems/ability-zones";
import type { AbilityInstance } from "../instance";
import { createAbilityStats, fillAbilityStats } from "../stats";
import type { Behavior, BehaviorContext, BehaviorFactory } from "./behavior";
import type { ProjectileBehaviorContext } from "./projectile";

const LEVEL_ONE = createAbilityStats();

export const auraBehaviorFactory: BehaviorFactory = (ctx: BehaviorContext): Behavior => {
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
      spawnAbilityZone(area.sim, def, stats, area.ownerHandle, {
        x: area.originX,
        z: area.originZ,
        follow: true,
        durationTicks: secondsToTicks(stats.areaDurationS),
        hits: -1,
        intervalTicks: interval,
        refresh: true,
      });
      return instance.cadenceTicks;
    },
    tick(): void {
      // The zone runtime advances the aura.
    },
  };
};
