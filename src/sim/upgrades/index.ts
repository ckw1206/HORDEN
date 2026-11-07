/**
 * `sim/upgrades` — the offer-generation module barrel (`10` §4.1: re-exports by
 * name only, no logic). It owns the `R-10.6` eligibility predicates, the
 * `R-10.3`/`R-10.4`/`R-10.13` weights and the `R-9.9`/`R-10.5`/`R-9.11` draw.
 *
 * Consumers reach it through this file, never a deep import (`AGENTS.md` §3).
 */

export {
  appliedCount,
  belowLevelCap,
  characterCompatible,
  isEligible,
  notAlreadyAppliedUnique,
  notBanished,
  notExcluded,
  prerequisiteHolds,
  prerequisitesHold,
  slotAvailable,
} from "./eligibility";
export type { AppliedUpgradeCount, OfferInput, OfferSource, OwnedAbility } from "./eligibility";

export { upgradeIsDeliverable } from "./deliverable";

export { normalizeTierWeights, synergyMultiplier, tierRawWeight, TIER_ORDER } from "./rarity";
export type { TierProbability } from "./rarity";

export { drawOne, eligiblePool, generateOffers } from "./offer-generator";
export type { OfferResult, SynergyContext } from "./offer-generator";

export {
  appliedCountOf,
  applyUpgrade,
  createUpgradeApplicationState,
  recomputeDerivedStats,
} from "./apply";
export type {
  EmitUpgradeEvent,
  UpgradeApplicationInit,
  UpgradeApplicationState,
  UpgradeChoice,
} from "./apply";

export { applyEvolution, armedEvolutions, isEvolutionEligible } from "./evolution";
export type { EvolutionBuild } from "./evolution";

export {
  CHOICE_COUNT,
  FORTUNE_WEIGHT_COEF,
  RARITY_BASE_COMMON,
  RARITY_BASE_EPIC,
  RARITY_BASE_LEGENDARY,
  RARITY_BASE_RARE,
  RARITY_LEVEL_EPIC,
  RARITY_LEVEL_LEGENDARY,
  RARITY_LEVEL_RARE,
  ROUND_CHOICE_NONCOMMON_WEIGHT_MULT,
  SYNERGY_WEIGHT_MULT,
} from "./constants";
