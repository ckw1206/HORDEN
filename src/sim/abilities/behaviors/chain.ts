/**
 * `sim/abilities/behaviors/chain` — the **`chain`** delivery kind (`04` §4.1,
 * `R-5.12`): the slot's resolved target takes a hit, then up to `chainCount`
 * jumps each go to the nearest not-yet-hit hostile within `chainRangeM` of the
 * unit just hit (ties to the lowest entity id, since candidates are ascending and
 * only a strictly nearer one replaces the pick). Every hit is one damage instance
 * from the same cast; follow-ups never recurse (`R-18.6`).
 */

import { gatherHostiles } from "../../systems/ability-targets";
import { enqueuePlayerHit } from "../../systems/ability-damage";
import type { AbilityInstance } from "../instance";
import { createAbilityStats, fillAbilityStats } from "../stats";
import type { Behavior, BehaviorContext, BehaviorFactory } from "./behavior";
import { CHAIN_HIT_CAPACITY } from "./area";
import type { ProjectileBehaviorContext } from "./projectile";

const LEVEL_ONE = createAbilityStats();

export const chainBehaviorFactory: BehaviorFactory = (ctx: BehaviorContext): Behavior => {
  const pctx = ctx as ProjectileBehaviorContext;
  const def = pctx.def;
  return {
    isReady(instance: AbilityInstance): boolean {
      return instance.firesAutomatically && instance.cooldownRemainingTicks === 0;
    },
    fire(instance: AbilityInstance): number {
      const area = pctx.area;
      if (area === null || area === undefined || area.sim === null) return 0;
      if (area.targetHandle === null) return 0;
      const sim = area.sim;
      const stats = pctx.stats ?? fillAbilityStats(def, 1, LEVEL_ONE);
      const list = area.hostiles;
      const hits = area.chainHits;

      // Locate the primary target's position.
      gatherHostiles(sim, area.originX, area.originZ, stats.range, list);
      let curX = 0;
      let curZ = 0;
      let found = false;
      for (let i = 0; i < list.count; i += 1) {
        const hit = list.items[i]!;
        if (hit.handle === area.targetHandle) {
          curX = hit.x;
          curZ = hit.z;
          found = true;
          break;
        }
      }
      if (!found) return 0;

      let hitCount = 0;
      hits[hitCount] = area.targetHandle;
      hitCount += 1;
      enqueuePlayerHit(
        sim,
        def,
        area.ownerHandle,
        area.targetHandle,
        stats.baseDamage,
        stats.critChanceBonus,
      );

      if (stats.unlimitedTargets) {
        // D-651: max level lifts the target cap: every hostile within range is struck once.
        gatherHostiles(sim, area.originX, area.originZ, stats.range, list);
        for (let i = 0; i < list.count; i += 1) {
          const hit = list.items[i]!;
          if (hit.handle === area.targetHandle) continue;
          const dx = hit.x - area.originX;
          const dz = hit.z - area.originZ;
          const reach = stats.range + hit.radius;
          if (dx * dx + dz * dz > reach * reach) continue;
          enqueuePlayerHit(
            sim,
            def,
            area.ownerHandle,
            hit.handle,
            stats.baseDamage,
            stats.critChanceBonus,
          );
        }
        return instance.cadenceTicks;
      }

      const jumps =
        stats.chainCount < CHAIN_HIT_CAPACITY - 1 ? stats.chainCount : CHAIN_HIT_CAPACITY - 1;
      const rangeSq = stats.chainRangeM * stats.chainRangeM;
      for (let j = 0; j < jumps; j += 1) {
        gatherHostiles(sim, curX, curZ, stats.chainRangeM, list);
        let bestIndex = -1;
        let bestD2 = 0;
        for (let i = 0; i < list.count; i += 1) {
          const hit = list.items[i]!;
          let already = false;
          for (let k = 0; k < hitCount; k += 1) {
            if (hits[k] === hit.handle) {
              already = true;
              break;
            }
          }
          if (already) continue;
          const dx = hit.x - curX;
          const dz = hit.z - curZ;
          const d2 = dx * dx + dz * dz;
          if (d2 > rangeSq) continue;
          if (bestIndex < 0 || d2 < bestD2) {
            bestIndex = i;
            bestD2 = d2;
          }
        }
        if (bestIndex < 0) break;
        const next = list.items[bestIndex]!;
        hits[hitCount] = next.handle;
        hitCount += 1;
        curX = next.x;
        curZ = next.z;
        enqueuePlayerHit(
          sim,
          def,
          area.ownerHandle,
          next.handle,
          stats.baseDamage,
          stats.critChanceBonus,
        );
      }
      return instance.cadenceTicks;
    },
    tick(): void {
      // Chains resolve within the cast tick.
    },
  };
};
