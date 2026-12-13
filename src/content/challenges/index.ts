/**
 * `content/challenges` — the Challenge layer's catalogue barrel (R-1.17, L1).
 *
 * Adding a modifier is one record file plus one line in {@link CHALLENGE_MODIFIER_SOURCES};
 * adding a challenge is one record file plus one line in {@link CHALLENGE_SOURCES}. The
 * catalogue is validated at module load, so a malformed record fails here, naming its file,
 * field and rule, before the sim reads it.
 */

import { brutal } from "./brutal";
import { brutalChallenge } from "./brutal-challenge";
import { carnival } from "./carnival";
import { gauntlet } from "./gauntlet";
import { glassJaw } from "./glass-jaw";
import { ironDiet } from "./iron-diet";
import { noHealing } from "./no-healing";
import { provingGrounds } from "./proving-grounds";
import { puffedUp } from "./puffed-up";
import { foldChallenge, NO_CHALLENGE } from "./resolve";
import { shyGems } from "./shy-gems";
import { swarm } from "./swarm";
import { swarmChallenge } from "./swarm-challenge";
import type { ChallengeDef, ChallengeModifierDef, ResolvedChallenge } from "./types";
import { assertValidChallengeCatalog, type ChallengeSource, type ModifierSource } from "./validate";

export type {
  ChallengeDef,
  ChallengeEffects,
  ChallengeModifierDef,
  ResolvedChallenge,
} from "./types";
export type { ChallengeContentIssue, ChallengeSource, ModifierSource } from "./validate";
export { assertValidChallengeCatalog, validateChallengeCatalog } from "./validate";
export { foldChallenge, NO_CHALLENGE } from "./resolve";
export {
  BRUTAL_ENEMY_DAMAGE_MULT,
  BRUTAL_REWARD_MULT,
  GAUNTLET_HARDENED_SEALS,
  GAUNTLET_REWARD_MULT,
  GAUNTLET_VICTORY_SIGILS,
  GLASS_JAW_MAX_HEALTH_MULT,
  NO_HEALING_MULT,
  PROVING_GROUNDS_HARDENED_SEALS,
  PROVING_GROUNDS_REWARD_MULT,
  PUFFED_UP_RENDER_SCALE,
  SHY_GEMS_FLEE_RADIUS_MULT,
  SHY_GEMS_FLEE_SPEED_MPS,
  SWARM_REWARD_MULT,
  SWARM_SPAWN_MULT,
} from "./constants";

/** The authored modifiers with their files. */
export const CHALLENGE_MODIFIER_SOURCES: readonly ModifierSource[] = [
  { file: "content/challenges/no-healing.ts", def: noHealing },
  { file: "content/challenges/glass-jaw.ts", def: glassJaw },
  { file: "content/challenges/puffed-up.ts", def: puffedUp },
  { file: "content/challenges/shy-gems.ts", def: shyGems },
  { file: "content/challenges/brutal.ts", def: brutal },
  { file: "content/challenges/swarm.ts", def: swarm },
];

/** The authored challenges with their files, in hub display order. */
export const CHALLENGE_SOURCES: readonly ChallengeSource[] = [
  { file: "content/challenges/iron-diet.ts", def: ironDiet },
  { file: "content/challenges/carnival.ts", def: carnival },
  { file: "content/challenges/brutal-challenge.ts", def: brutalChallenge },
  { file: "content/challenges/swarm-challenge.ts", def: swarmChallenge },
  { file: "content/challenges/gauntlet.ts", def: gauntlet },
  { file: "content/challenges/proving-grounds.ts", def: provingGrounds },
];

assertValidChallengeCatalog(CHALLENGE_MODIFIER_SOURCES, CHALLENGE_SOURCES);

/** The modifier registry. */
export const CHALLENGE_MODIFIER_DEFS: readonly ChallengeModifierDef[] =
  CHALLENGE_MODIFIER_SOURCES.map((source) => source.def);

/** The challenge registry, in hub display order. */
export const CHALLENGE_DEFS: readonly ChallengeDef[] = CHALLENGE_SOURCES.map(
  (source) => source.def,
);

/**
 * R-1.17 — the frozen effect record for `challengeId`: {@link NO_CHALLENGE} when absent, and a
 * throw naming the id when it is not registered (a run never starts on an unknown challenge).
 */
export function resolveChallenge(challengeId: string | undefined): ResolvedChallenge {
  if (challengeId === undefined) return NO_CHALLENGE;
  for (let i = 0; i < CHALLENGE_DEFS.length; i += 1) {
    const def = CHALLENGE_DEFS[i]!;
    if (def.id === challengeId) return foldChallenge(def, CHALLENGE_MODIFIER_DEFS);
  }
  throw new Error(`unknown challenge "${challengeId}" (R-1.17)`);
}

/** The registered challenge `challengeId`, or `undefined` for none or an unknown id. */
export function challengeById(challengeId: string | undefined): ChallengeDef | undefined {
  if (challengeId === undefined) return undefined;
  return CHALLENGE_DEFS.find((def) => def.id === challengeId);
}
