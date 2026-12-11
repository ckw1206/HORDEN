/**
 * `sim/abilities/behaviors/aoe-burst` — the **`aoe_burst`** delivery kind
 * (`04` §4.1, `R-5.12`, `R-5.13`).
 *
 * An area centred on the caster that delivers `multiHitTicks` waves spaced
 * `multiHitIntervalS` apart. Wave 0 lands on the cast tick; the zone runtime
 * (`sim/systems/ability-zones`) delivers every wave, each one damage instance per
 * intersecting hostile in ascending id order.
 */

import { secondsToTicks } from "@/core/time";
import { spawnAbilityZone } from "../../systems/ability-zones";
import type { AbilityInstance } from "../instance";
import { createAbilityStats, fillAbilityStats } from "../stats";
import type { Behavior, BehaviorContext, BehaviorFactory } from "./behavior";
import { strikeSector } from "./sector-strike";
import type { ProjectileBehaviorContext } from "./projectile";

const LEVEL_ONE = createAbilityStats();
/** The linger zone's stats: the burst's, with the tick damage; filled per fire, never kept. */
const lingerStats = createAbilityStats();

export const aoeBurstBehaviorFactory: BehaviorFactory = (ctx: BehaviorContext): Behavior => {
  const pctx = ctx as ProjectileBehaviorContext;
  const def = pctx.def;
  const spacing = secondsToTicks(def.multiHitIntervalS);
  // R-5.19: the first wave waits this many ticks, so damage, knockback and hit flash land on the impact.
  const delay = secondsToTicks(def.impactDelayS ?? 0);
  const cone = def.shape === "cone";
  const lingerMult = def.lingerDamageMult ?? 0;
  const lingerInterval = secondsToTicks(def.areaTickIntervalS);
  return {
    isReady(instance: AbilityInstance): boolean {
      return instance.firesAutomatically && instance.cooldownRemainingTicks === 0;
    },
    fire(instance: AbilityInstance): number {
      const area = pctx.area;
      if (area === null || area === undefined || area.sim === null) return 0;
      const stats = pctx.stats ?? fillAbilityStats(def, 1, LEVEL_ONE);
      if (cone) {
        // A cone burst resolves about the caster's aim, with knockback and stun: at once, or (R-5.19)
        // as one sector wave after the impact delay.
        if (delay === 0) {
          strikeSector(area.sim, def, area, stats, stats.radiusM);
          return instance.cadenceTicks;
        }
        spawnAbilityZone(area.sim, def, stats, area.ownerHandle, {
          x: area.originX,
          z: area.originZ,
          follow: false,
          durationTicks: -1,
          hits: 1,
          intervalTicks: 1,
          refresh: false,
          startDelayTicks: delay,
          aimX: area.aimX,
          aimZ: area.aimZ,
        });
        return instance.cadenceTicks;
      }
      spawnAbilityZone(area.sim, def, stats, area.ownerHandle, {
        x: area.originX,
        z: area.originZ,
        follow: false,
        durationTicks: -1,
        hits: stats.multiHitTicks > 1 ? stats.multiHitTicks : 1,
        intervalTicks: spacing,
        refresh: false,
        startDelayTicks: delay,
      });
      if (lingerMult > 0 && stats.areaDurationS > 0) {
        // D-651: the flames stay on the ground; each tick hurts whoever stands in them.
        Object.assign(lingerStats, stats);
        lingerStats.baseDamage = stats.baseDamage * lingerMult;
        spawnAbilityZone(area.sim, def, lingerStats, area.ownerHandle, {
          x: area.originX,
          z: area.originZ,
          follow: false,
          durationTicks: delay + secondsToTicks(stats.areaDurationS) + 1, // the last tick lands on the end
          hits: -1,
          intervalTicks: lingerInterval,
          refresh: false,
          startDelayTicks: delay + lingerInterval,
        });
      }
      return instance.cadenceTicks;
    },
    tick(): void {
      // Waves are advanced by the zone runtime.
    },
  };
};
