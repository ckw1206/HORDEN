/**
 * `content/challenges/types` — the Challenge layer's record shapes (R-1.17). L1.
 *
 * A challenge is a named list of modifiers laid over a Classic or Survival run. A modifier
 * names only the effect fields it changes; every field it leaves out keeps its neutral value.
 */

/** The effect fields a modifier may set, each with a neutral value (R-1.17). */
export interface ChallengeEffects {
  /** R-1.18 — multiplies every player heal (`R-7.10`); neutral 1. */
  readonly healingMult: number;
  /** R-1.18 — multiplies the player's max health (`R-7.1`); neutral 1. */
  readonly playerMaxHealthMult: number;
  /** R-1.18 — multiplies the drawn size of every non-boss enemy; render only; neutral 1. */
  readonly enemyRenderScale: number;
  /** R-1.19 — the speed an XP orb flees the player at, m/s; neutral 0 (no flight). */
  readonly orbFleeSpeedMps: number;
  /** R-1.19 — the flee band's outer edge as a multiple of the pickup radius; neutral 0. */
  readonly orbFleeRadiusMult: number;
  /** R-1.20 — multiplies every hit on the player that has an attacker (`R-6.13` step `5b`); neutral 1. */
  readonly enemyDamageMult: number;
  /** R-1.20 — multiplies `R-11.17`'s effective spawn rate; neutral 1. */
  readonly spawnRateMult: number;
}

/** One modifier record (R-1.17). */
export interface ChallengeModifierDef {
  readonly id: string;
  readonly displayName: string;
  readonly description: string;
  readonly nameZhHant: string;
  readonly descriptionZhHant: string;
  readonly effects: Partial<ChallengeEffects>;
}

/** One challenge record: the modifiers it lays over the run, in fold order (R-1.17). */
export interface ChallengeDef {
  readonly id: string;
  readonly displayName: string;
  readonly description: string;
  readonly nameZhHant: string;
  readonly descriptionZhHant: string;
  readonly modifiers: readonly string[];
  /** R-1.21 — multiplies Essence with no floor and each gold drop with the carry; omitted means 1. */
  readonly rewardMult?: number;
  /** R-1.21 — Mending Sigils added to the loot ledger on a Classic victory; omitted means 0. */
  readonly victorySigils?: number;
  /**
   * R-23.37 — Hardened Seals the settle adds on a victory under this challenge; omitted means 0.
   * Camp-side only: not in the frozen record, so it never reaches the run's hash.
   */
  readonly hardenedSeals?: number;
  /**
   * R-23.38 — the difficulty every run under this challenge plays at, whatever the setting
   * says; omitted means the setting's. Read at run start, before the sim is built.
   */
  readonly forcedDifficulty?: "Easy" | "Normal" | "Hard";
}

/**
 * A challenge folded into one effect record, frozen at run start (R-1.17). `vector` is the
 * sim-relevant fields in a fixed order for the `R-16.5` fold; `isNone` is true for a run with
 * no challenge, which folds nothing.
 */
export interface ResolvedChallenge extends ChallengeEffects {
  readonly id: string | null;
  /** R-1.21 — the challenge's reward multiplier; neutral 1. */
  readonly rewardMult: number;
  /** R-1.21 — the challenge's Classic-victory Mending Sigils; neutral 0. */
  readonly victorySigils: number;
  readonly vector: readonly number[];
  readonly isNone: boolean;
}
