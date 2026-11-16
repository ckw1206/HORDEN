/**
 * `sim/abilities/behaviors/ground-line` — the **`ground_line`** delivery kind (`R-21.8`).
 *
 * On fire it places `lineCount` circles of `radiusM` along the aim from the caster, the
 * `i`-th (0-based) centred `(i + 1) × lineSpacingM` away and resolving `i × lineStepS`
 * seconds after the fire tick. Each circle is a one-wave zone in the ability-zone store
 * (`sim/systems/ability-zones`), so it is pooled, delivered in ascending target order and
 * hashed with the zones. The line stops at the first circle whose centre is outside the
 * region's bounds or inside one of its obstacles (`R-2.2`); later circles are not placed.
 */

import { requireRegion } from "@/content/maps";
import type { RegionDef } from "@/content/maps/verdant_wilds";
import { secondsToTicks } from "@/core/time";
import { spawnAbilityZone } from "../../systems/ability-zones";
import type { AbilityInstance } from "../instance";
import { createAbilityStats, fillAbilityStats } from "../stats";
import type { Behavior, BehaviorContext, BehaviorFactory } from "./behavior";
import type { ProjectileBehaviorContext } from "./projectile";

const LEVEL_ONE = createAbilityStats();

/** Whether the point lies in the region's bounds and outside every obstacle (`R-2.2`). */
function isOpenGround(region: RegionDef, x: number, z: number): boolean {
  const bounds = region.bounds;
  if (x < bounds.minX || x > bounds.maxX || z < bounds.minZ || z > bounds.maxZ) return false;
  const obstacles = region.obstacles;
  for (let i = 0; i < obstacles.length; i += 1) {
    const box = obstacles[i]!.aabb;
    if (x >= box.minX && x <= box.maxX && z >= box.minZ && z <= box.maxZ) return false;
  }
  return true;
}

export const groundLineBehaviorFactory: BehaviorFactory = (ctx: BehaviorContext): Behavior => {
  const pctx = ctx as ProjectileBehaviorContext;
  const def = pctx.def;
  const spacing = def.lineSpacingM ?? 0;
  const step = def.lineStepS ?? 0;
  return {
    isReady(instance: AbilityInstance): boolean {
      return instance.firesAutomatically && instance.cooldownRemainingTicks === 0;
    },
    fire(instance: AbilityInstance): number {
      const area = pctx.area;
      if (area === null || area === undefined || area.sim === null) return 0;
      const sim = area.sim;
      const stats = pctx.stats ?? fillAbilityStats(def, 1, LEVEL_ONE);
      const region = requireRegion(sim.world.stage.regionId as RegionDef["id"]);
      for (let i = 0; i < stats.lineCount; i += 1) {
        const x = area.originX + area.aimX * (i + 1) * spacing;
        const z = area.originZ + area.aimZ * (i + 1) * spacing;
        if (!isOpenGround(region, x, z)) break;
        spawnAbilityZone(sim, def, stats, area.ownerHandle, {
          x,
          z,
          follow: false,
          durationTicks: -1,
          hits: 1,
          intervalTicks: 1,
          refresh: false,
          startDelayTicks: secondsToTicks(i * step),
        });
      }
      return instance.cadenceTicks;
    },
    tick(): void {
      // The circles are advanced by the zone runtime.
    },
  };
};
