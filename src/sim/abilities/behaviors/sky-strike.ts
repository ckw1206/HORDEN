/**
 * `sim/abilities/behaviors/sky-strike` — the **`sky_strike`** delivery kind (Thunderfall).
 *
 * On fire it picks the `projectileCount` nearest living hostiles within `range` of the caster (ties to
 * the lowest entity id, as every nearest pick does) and drops one bolt on each: a one-wave circle of
 * `radiusM` centred on the target's position, resolving `impactDelayS` plus `i × lineStepS` seconds
 * after the fire tick so the bolts fall one after another. Each circle is a zone in the ability-zone
 * store, so it is pooled, delivered in ascending target order and hashed with the zones. A circle has
 * no target cap: every hostile inside `radiusM` takes the hit, which is how a large `radiusM` at the
 * top level becomes a screen-clearing strike.
 */

import { secondsToTicks } from "@/core/time";
import type { EntityHandle } from "@/core/ids";
import { spawnAbilityZone } from "../../systems/ability-zones";
import { gatherHostiles } from "../../systems/ability-targets";
import type { AbilityInstance } from "../instance";
import { createAbilityStats, fillAbilityStats } from "../stats";
import type { Behavior, BehaviorContext, BehaviorFactory } from "./behavior";
import type { ProjectileBehaviorContext } from "./projectile";

const LEVEL_ONE = createAbilityStats();

/** The most bolts one cast drops. */
export const SKY_STRIKE_MAX_BOLTS = 8;

/** Scratch: the handles already struck by this cast. Written and read inside one `fire`. */
const picked: EntityHandle[] = new Array<EntityHandle>(SKY_STRIKE_MAX_BOLTS).fill(
  0 as EntityHandle,
);

export const skyStrikeBehaviorFactory: BehaviorFactory = (ctx: BehaviorContext): Behavior => {
  const pctx = ctx as ProjectileBehaviorContext;
  const def = pctx.def;
  const delay = secondsToTicks(def.impactDelayS ?? 0);
  const step = secondsToTicks(def.lineStepS ?? 0);
  return {
    isReady(instance: AbilityInstance): boolean {
      return instance.firesAutomatically && instance.cooldownRemainingTicks === 0;
    },
    fire(instance: AbilityInstance): number {
      const area = pctx.area;
      if (area === null || area === undefined || area.sim === null) return 0;
      const sim = area.sim;
      const stats = pctx.stats ?? fillAbilityStats(def, 1, LEVEL_ONE);
      const list = area.hostiles;
      gatherHostiles(sim, area.originX, area.originZ, stats.range, list);
      const bolts =
        stats.projectileCount < SKY_STRIKE_MAX_BOLTS ? stats.projectileCount : SKY_STRIKE_MAX_BOLTS;
      let struck = 0;
      for (let b = 0; b < bolts; b += 1) {
        let best = -1;
        let bestD2 = 0;
        for (let i = 0; i < list.count; i += 1) {
          const hit = list.items[i]!;
          let already = false;
          for (let k = 0; k < struck; k += 1) {
            if (picked[k] === hit.handle) {
              already = true;
              break;
            }
          }
          if (already) continue;
          const dx = hit.x - area.originX;
          const dz = hit.z - area.originZ;
          const d2 = dx * dx + dz * dz;
          if (best < 0 || d2 < bestD2) {
            best = i;
            bestD2 = d2;
          }
        }
        if (best < 0) break;
        const target = list.items[best]!;
        picked[struck] = target.handle;
        struck += 1;
        spawnAbilityZone(sim, def, stats, area.ownerHandle, {
          x: target.x,
          z: target.z,
          follow: false,
          durationTicks: -1,
          hits: 1,
          intervalTicks: 1,
          refresh: false,
          startDelayTicks: delay + b * step,
        });
      }
      return struck > 0 ? instance.cadenceTicks : 0;
    },
    tick(): void {
      // The circles are advanced by the zone runtime.
    },
  };
};
