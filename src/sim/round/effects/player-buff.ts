/**
 * `player_buff` — the in-run stat buff effect (`01` R-19.7 Dawn Blessing, R-19.8).
 *
 * It writes the buff into `world.round` and clears it at the end. The projectile
 * system folds `buffDamagePct` into the player damage pool (`runDamagePctPool`,
 * R-6.2); `tick` heals the player by `buffRegenPerS` per second through `healPlayer`,
 * scaled by `healingEffectiveness` (R-7.10). Both apply only while the event is
 * active (R-19.7): the effect's `tick` runs only then, and `end` zeroes the pool entry.
 */

import { TICKS_PER_SECOND } from "@/core/time";
import { healPlayer } from "../../player";
import { runHealingEffectiveness } from "../../progression";
import { numberParam, type RoundEffectContext, type RoundEventEffect } from "./effect";

export const playerBuffEffect: RoundEventEffect = {
  start(ctx: RoundEffectContext): void {
    const round = ctx.sim.world.round;
    round.buffDamagePct = numberParam(ctx.def, "damagePct");
    round.buffRegenPerS = numberParam(ctx.def, "regenPerS");
  },
  tick(ctx: RoundEffectContext): void {
    const { world } = ctx.sim;
    healPlayer(
      world,
      world.round.buffRegenPerS / TICKS_PER_SECOND,
      runHealingEffectiveness(world.progression),
    );
  },
  end(ctx: RoundEffectContext): void {
    const round = ctx.sim.world.round;
    round.buffDamagePct = 0;
    round.buffRegenPerS = 0;
  },
};
