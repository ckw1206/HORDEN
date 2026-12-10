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

import { secondsToTicks } from "@/core/time";
import { spawnAbilityZone } from "../../systems/ability-zones";
import { createAbilityStats, fillAbilityStats } from "../stats";
import { spawnSummons } from "../summon-spawn";
import type { AbilityInstance } from "../instance";
import type { Behavior, BehaviorContext, BehaviorFactory } from "./behavior";
import type { ProjectileBehaviorContext } from "./projectile";

const LEVEL_ONE = createAbilityStats();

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
      const delay = secondsToTicks(def.impactDelayS ?? 0);
      if (delay === 0) {
        spawnSummons(
          sim,
          def,
          area.ownerHandle,
          area.originX,
          area.originY,
          area.originZ,
          area.aimX,
          area.aimZ,
        );
      } else {
        // R-5.20: the guardian appears when the effect lands, as a one-shot pending spawn in the zone pool.
        spawnAbilityZone(
          sim,
          def,
          pctx.stats ?? fillAbilityStats(def, 1, LEVEL_ONE),
          area.ownerHandle,
          {
            x: area.originX,
            z: area.originZ,
            follow: false,
            durationTicks: -1,
            hits: 1,
            intervalTicks: 1,
            refresh: false,
            startDelayTicks: delay,
            summon: true,
            y: area.originY,
            aimX: area.aimX,
            aimZ: area.aimZ,
          },
        );
      }
      if (def.baseDamage > 0 && def.radiusM > 0) {
        const stats = pctx.stats ?? fillAbilityStats(def, 1, LEVEL_ONE);
        spawnAbilityZone(sim, def, stats, area.ownerHandle, {
          x: area.originX,
          z: area.originZ,
          follow: false,
          // The zone ends with the guardian: its lifetime counts from the delayed spawn.
          durationTicks: secondsToTicks(spec.lifetimeS) + delay,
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
