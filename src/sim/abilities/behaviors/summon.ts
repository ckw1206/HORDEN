/**
 * `sim/abilities/behaviors/summon` — the **`summon`** delivery kind (`04` §4.1,
 * `R-5.16`): instantiates `summon.count` player-owned entities at the caster, each
 * with a lifetime of `summon.lifetimeS`. At `SUMMON_MAX_ACTIVE` the oldest summon
 * is replaced (the store evicts it and the destroy queue frees it). The expiry
 * sweep is `AbilitySystem`'s (`expireSummons`).
 *
 * The guardian's cleave is a stationary ability zone at the cast point that lives as long as
 * the summon: every `areaTickIntervalS` it hits each hostile within `radiusM` for `baseDamage`
 * through the ordinary damage queue (`DECISIONS.md` D-273). A summon ability whose record
 * carries no `baseDamage` and `radiusM` raises no zone.
 */

import { idx } from "@/core/ecs";
import type { AbilityDefId } from "@/core/ids";
import { secondsToTicks } from "@/core/time";
import { spawnAbilityZone } from "../../systems/ability-zones";
import { createAbilityStats, fillAbilityStats } from "../stats";
import { summonStoreFor } from "../summon";
import type { AbilityInstance } from "../instance";
import type { Behavior, BehaviorContext, BehaviorFactory } from "./behavior";
import type { ProjectileBehaviorContext } from "./projectile";

const LEVEL_ONE = createAbilityStats();

/** The `Transform` write used to place a new summon. */
interface TransformWriter {
  set(
    index: number,
    row: {
      x: number;
      y: number;
      z: number;
      rotY: number;
      facingX: number;
      facingZ: number;
      prevX: number;
      prevZ: number;
      prevRotY: number;
    },
  ): void;
}

export const summonBehaviorFactory: BehaviorFactory = (ctx: BehaviorContext): Behavior => {
  const pctx = ctx as ProjectileBehaviorContext;
  const def = pctx.def;
  return {
    isReady(instance: AbilityInstance): boolean {
      return instance.firesAutomatically && instance.cooldownRemainingTicks === 0;
    },
    fire(instance: AbilityInstance): number {
      const area = pctx.area;
      if (area === null || area === undefined || area.sim === null) return 0;
      const spec = def.summon;
      if (spec === null || area.ownerHandle === null) return 0;
      const sim = area.sim;
      const store = summonStoreFor(sim.world);
      const transform = sim.world.stores.byName.get("Transform") as TransformWriter | undefined;
      const lifetimeTicks = secondsToTicks(spec.lifetimeS);
      for (let i = 0; i < spec.count; i += 1) {
        const handle = sim.world.handles.alloc();
        transform?.set(idx(handle), {
          x: area.originX,
          y: area.originY,
          z: area.originZ,
          rotY: 0,
          facingX: area.aimX,
          facingZ: area.aimZ,
          prevX: area.originX,
          prevZ: area.originZ,
          prevRotY: 0,
        });
        const evicted = store.spawn({
          ownerHandle: area.ownerHandle,
          summonHandle: handle,
          purpose: def.id as AbilityDefId,
          lifetimeTicks,
        });
        if (evicted !== null) sim.world.queues.destroy.destroy(evicted);
      }
      if (def.baseDamage > 0 && def.radiusM > 0) {
        const stats = pctx.stats ?? fillAbilityStats(def, 1, LEVEL_ONE);
        spawnAbilityZone(sim, def, stats, area.ownerHandle, {
          x: area.originX,
          z: area.originZ,
          follow: false,
          durationTicks: lifetimeTicks,
          hits: -1,
          intervalTicks: secondsToTicks(def.areaTickIntervalS),
          refresh: false,
          // R-5.19: the summon's damage zone starts when the maw has burst out.
          startDelayTicks: secondsToTicks(def.impactDelayS ?? 0),
        });
      }
      return instance.cadenceTicks;
    },
    tick(): void {
      // Lifetimes are swept by `AbilitySystem`.
    },
  };
};
