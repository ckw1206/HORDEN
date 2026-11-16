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

import type { AbilityDef } from "@/content/abilities";
import { idx } from "@/core/ecs";
import type { EntityHandle } from "@/core/ids";
import type { Sim } from "../../bootstrap";
import { STUN_BASE_DURATION_TICKS, type StatusStore } from "../../combat";
import { RANGE_EPSILON_M } from "../../combat/targeting";
import { gatherHostiles } from "../../systems/ability-targets";
import { enqueuePlayerHit } from "../../systems/ability-damage";
import type { AbilityInstance } from "../instance";
import { createAbilityStats, fillAbilityStats, type AbilityStats } from "../stats";
import type { Behavior, BehaviorContext, BehaviorFactory } from "./behavior";
import { applyKnockback, type AreaFire } from "./area";
import type { ProjectileBehaviorContext } from "./projectile";

const LEVEL_ONE = createAbilityStats();

/**
 * Hit every hostile whose capsule meets the sector of `reachM` and `stats.angleDeg` about
 * the fire's aim (`R-5.13`), in gather order: one instance each, then knockback (`R-3.12`)
 * and the record's stun roll. Shared by the melee arc and the cone burst.
 */
export function strikeSector(
  sim: Sim,
  def: AbilityDef,
  area: AreaFire,
  stats: AbilityStats,
  reachM: number,
): void {
  const reach = reachM + RANGE_EPSILON_M;
  const list = area.hostiles;
  gatherHostiles(sim, area.originX, area.originZ, reach, list);
  const cosHalf = Math.cos((stats.angleDeg * 0.5 * Math.PI) / 180);
  for (let i = 0; i < list.count; i += 1) {
    const hit = list.items[i]!;
    const dx = hit.x - area.originX;
    const dz = hit.z - area.originZ;
    const limit = reach + hit.radius;
    const d2 = dx * dx + dz * dz;
    if (d2 > limit * limit) continue;
    const len = Math.sqrt(d2);
    if (len > 0 && (dx * area.aimX + dz * area.aimZ) / len < cosHalf) continue;
    enqueuePlayerHit(
      sim,
      def,
      area.ownerHandle,
      hit.handle,
      stats.baseDamage,
      stats.critChanceBonus,
    );
    if (len > 0)
      applyKnockback(sim, hit.handle, dx / len, dz / len, stats.knockback, area.ownerHandle);
    rollStun(sim, hit.handle, def.stunChance);
  }
}

/**
 * `R-8.9` — a knockback ability's stun. A chance in `(0,1)` draws once from
 * `STREAM_COMBAT` per unit hit, in the sweep's ascending target order (`R-16.1`);
 * `1` stuns without a draw and `0` never draws. A boss is immune (`R-12.10`).
 */
export function rollStun(sim: Sim, target: EntityHandle, chance: number): void {
  if (chance <= 0) return;
  const boss = sim.world.stores.byName.get("Boss") as { has(index: number): boolean } | undefined;
  if (boss !== undefined && boss.has(idx(target))) return;
  if (chance < 1 && sim.world.rng.STREAM_COMBAT.nextFloat() >= chance) return;
  const statuses = sim.world.stores.byName.get("StatusEffects") as StatusStore | undefined;
  statuses?.containerFor(target).applyStun(sim.world.tick, STUN_BASE_DURATION_TICKS);
}

export const meleeArcBehaviorFactory: BehaviorFactory = (ctx: BehaviorContext): Behavior => {
  const pctx = ctx as ProjectileBehaviorContext;
  const def = pctx.def;
  return {
    isReady(instance: AbilityInstance): boolean {
      return instance.firesAutomatically && instance.cooldownRemainingTicks === 0;
    },
    fire(instance: AbilityInstance): number {
      const area = pctx.area;
      if (area === null || area === undefined || area.sim === null) return 0;
      const stats = pctx.stats ?? fillAbilityStats(def, 1, LEVEL_ONE);
      strikeSector(area.sim, def, area, stats, stats.range);
      return instance.cadenceTicks;
    },
    tick(): void {
      // No per-instance state: the sweep is instantaneous.
    },
  };
};
