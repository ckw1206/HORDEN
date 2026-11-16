/**
 * `self_buff` — the self-buff delivery (`R-21.9`, `04` §15.2). On fire it adds the record's
 * `buffEntries` to the caster's in-run pools for `buffDurationS`; a second fire while the
 * buff is active restarts the duration and does not stack. `AbilitySystem` drops the
 * entries when their window ends.
 */

import { secondsToTicks } from "@/core/time";
import { applyRunBuff } from "../../progression/derived-stats";
import type { AbilityInstance } from "../instance";
import type { Behavior, BehaviorContext, BehaviorFactory } from "./behavior";
import type { ProjectileBehaviorContext } from "./projectile";

/** A record with no entries adds none. */
const NO_ENTRIES: NonNullable<ProjectileBehaviorContext["def"]["buffEntries"]> = [];

export const selfBuffBehaviorFactory: BehaviorFactory = (ctx: BehaviorContext): Behavior => {
  const pctx = ctx as ProjectileBehaviorContext;
  const def = pctx.def;
  const durationTicks = secondsToTicks(def.buffDurationS ?? 0);
  return {
    isReady(instance: AbilityInstance): boolean {
      return instance.firesAutomatically && instance.cooldownRemainingTicks === 0;
    },
    fire(instance: AbilityInstance): number {
      const sim = pctx.area?.sim;
      if (sim === null || sim === undefined) return 0;
      const world = sim.world;
      applyRunBuff(
        world.progression,
        def.buffEntries ?? NO_ENTRIES,
        def.id,
        world.tick + durationTicks,
      );
      return instance.cadenceTicks;
    },
    tick(): void {},
  };
};
