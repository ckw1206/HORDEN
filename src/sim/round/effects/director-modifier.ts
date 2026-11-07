/**
 * `director_modifier` — the spawn-rate and XP-orb multiplier effect (`01` R-19.7
 * Demon Surge, R-19.8).
 *
 * It sets `eventSpawnMult` and `eventXpMult` on `world.round` and returns both to
 * `1` at the end. The spawn director (R-11.17) and orb creation (R-9.1) read them.
 */

import { numberParam, type RoundEffectContext, type RoundEventEffect } from "./effect";

export const directorModifierEffect: RoundEventEffect = {
  start(ctx: RoundEffectContext): void {
    const round = ctx.sim.world.round;
    round.eventSpawnMult = numberParam(ctx.def, "spawnMult");
    round.eventXpMult = numberParam(ctx.def, "xpMult");
  },
  tick(): void {},
  end(ctx: RoundEffectContext): void {
    const round = ctx.sim.world.round;
    round.eventSpawnMult = 1;
    round.eventXpMult = 1;
  },
};
