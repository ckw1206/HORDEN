/**
 * `sim/abilities/behaviors/sector-strike` — one `melee_arc` sweep (`R-5.12`, `R-5.13`), shared
 * by the melee arc, the cone burst and the sector waves of the ability-zone store. A leaf, so
 * the zone runtime can sweep without importing a factory that imports it.
 */

import type { AbilityDef } from "@/content/abilities";
import { idx } from "@/core/ecs";
import { sinCosOf, type SinCos } from "@/core/math";
import type { EntityHandle } from "@/core/ids";
import type { Sim } from "../../bootstrap";
import { STUN_BASE_DURATION_TICKS, type StatusStore } from "../../combat";
import { RANGE_EPSILON_M } from "../../combat/targeting";
import { gatherHostiles } from "../../systems/ability-targets";
import { enqueuePlayerHit } from "../../systems/ability-damage";
import type { AbilityStats } from "../stats";
import { applyKnockback, type AreaFire } from "./area";

/** Scratch for `sinCosOf`, written and read inside one call (`R-16.6`'s platform-safe set). */
const trig: SinCos = { sin: 0, cos: 0 };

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
  const cosHalf = sinCosOf((stats.angleDeg * 0.5 * Math.PI) / 180, trig).cos;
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
