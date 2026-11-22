/**
 * `content/challenges/resolve` — fold a challenge's modifiers into one frozen effect record
 * (R-1.17). L1, pure.
 *
 * Multipliers multiply; the two `shy_gems` fields take the largest value. The reward fields
 * (R-1.21) are read from the challenge record itself. Modifiers fold in
 * the challenge's listed order, by index. No challenge resolves to {@link NO_CHALLENGE}, whose
 * every field is neutral, so a run with none is the run it was before the layer existed.
 */

import type { ChallengeDef, ChallengeModifierDef, ResolvedChallenge } from "./types";

/** The neutral record: no challenge (R-1.17). */
export const NO_CHALLENGE: ResolvedChallenge = Object.freeze({
  id: null,
  healingMult: 1,
  playerMaxHealthMult: 1,
  enemyRenderScale: 1,
  orbFleeSpeedMps: 0,
  orbFleeRadiusMult: 0,
  enemyDamageMult: 1,
  spawnRateMult: 1,
  rewardMult: 1,
  victorySigils: 0,
  vector: Object.freeze([1, 1, 0, 0, 1, 1, 1, 0]),
  isNone: true,
});

/** Fold `challenge` over `modifiers` (looked up by id, in the challenge's listed order). */
export function foldChallenge(
  challenge: ChallengeDef,
  modifiers: readonly ChallengeModifierDef[],
): ResolvedChallenge {
  let healingMult = 1;
  let playerMaxHealthMult = 1;
  let enemyRenderScale = 1;
  let orbFleeSpeedMps = 0;
  let orbFleeRadiusMult = 0;
  let enemyDamageMult = 1;
  let spawnRateMult = 1;
  for (let i = 0; i < challenge.modifiers.length; i += 1) {
    const id = challenge.modifiers[i]!;
    let def: ChallengeModifierDef | undefined;
    for (let m = 0; m < modifiers.length && def === undefined; m += 1) {
      if (modifiers[m]!.id === id) def = modifiers[m];
    }
    if (def === undefined)
      throw new Error(`challenge "${challenge.id}": unknown modifier "${id}" (R-1.17)`);
    const e = def.effects;
    healingMult *= e.healingMult ?? 1;
    playerMaxHealthMult *= e.playerMaxHealthMult ?? 1;
    enemyRenderScale *= e.enemyRenderScale ?? 1;
    orbFleeSpeedMps = Math.max(orbFleeSpeedMps, e.orbFleeSpeedMps ?? 0);
    orbFleeRadiusMult = Math.max(orbFleeRadiusMult, e.orbFleeRadiusMult ?? 0);
    enemyDamageMult *= e.enemyDamageMult ?? 1;
    spawnRateMult *= e.spawnRateMult ?? 1;
  }
  // R-1.21: the rewards are the challenge's own, not its modifiers', so a challenge built from
  // two rewarded modifiers pays what its record says rather than their product.
  const rewardMult = challenge.rewardMult ?? 1;
  const victorySigils = challenge.victorySigils ?? 0;
  return Object.freeze({
    id: challenge.id,
    healingMult,
    playerMaxHealthMult,
    enemyRenderScale,
    orbFleeSpeedMps,
    orbFleeRadiusMult,
    enemyDamageMult,
    spawnRateMult,
    rewardMult,
    victorySigils,
    vector: Object.freeze([
      healingMult,
      playerMaxHealthMult,
      orbFleeSpeedMps,
      orbFleeRadiusMult,
      enemyDamageMult,
      spawnRateMult,
      rewardMult,
      victorySigils,
    ]),
    isNone: false,
  });
}
