/**
 * `sim/abilities/behaviors/summon` — the **`summon`** delivery kind (`04` §4.1,
 * `R-5.16`): instantiates `summon.count` player-owned entities at the caster, each
 * with a lifetime of `summon.lifetimeS`. At `SUMMON_MAX_ACTIVE` the oldest summon
 * is replaced (the store evicts it and the destroy queue frees it). The expiry
 * sweep is `AbilitySystem`'s (`expireSummons`).
 *
 * The guardian's own combat behaviour (taunt, cleave) has no authored numbers in
 * `04` or `01`, so this creates the entity and its lifetime and nothing more
 * (`DECISIONS.md` D-150).
 */

import { idx } from "@/core/ecs";
import type { AbilityDefId } from "@/core/ids";
import { secondsToTicks } from "@/core/time";
import { summonStoreFor } from "../summon";
import type { AbilityInstance } from "../instance";
import type { Behavior, BehaviorContext, BehaviorFactory } from "./behavior";
import type { ProjectileBehaviorContext } from "./projectile";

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
      return instance.cadenceTicks;
    },
    tick(): void {
      // Lifetimes are swept by `AbilitySystem`.
    },
  };
};
