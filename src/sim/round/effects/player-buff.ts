/**
 * `player_buff` — the in-run stat buff effect (`01` R-19.7 Dawn Blessing, R-19.8).
 *
 * It writes the buff into `world.round` and clears it at the end. Derived stats read
 * `buffDamagePct` and `buffRegenPerS` as an in-run pool entry (`05` §5.4); this file
 * touches no stat itself.
 */

import { numberParam, type RoundEffectContext, type RoundEventEffect } from "./effect";

export const playerBuffEffect: RoundEventEffect = {
  start(ctx: RoundEffectContext): void {
    const round = ctx.sim.world.round;
    round.buffDamagePct = numberParam(ctx.def, "damagePct");
    round.buffRegenPerS = numberParam(ctx.def, "regenPerS");
  },
  tick(): void {},
  end(ctx: RoundEffectContext): void {
    const round = ctx.sim.world.round;
    round.buffDamagePct = 0;
    round.buffRegenPerS = 0;
  },
};
