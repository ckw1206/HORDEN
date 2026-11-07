/**
 * `sim/upgrades/rarity` — the `R-10.3` tier weights, the `R-10.4` fortune
 * modifier and the `R-10.13` synergy scalar. Pure arithmetic over the
 * constants `./constants` owns; no RNG, no allocation on the draw path beyond
 * the returned vectors.
 *
 * **The formula, per `04` §8.1 (which consumes `R-10.3`/`R-10.4` and adds
 * nothing numeric):**
 *
 * ```
 * w_raw(Common)    = RARITY_BASE_COMMON
 * w_raw(t≠Common)  = (base_t + levelTerm_t × L) × (1 + FORTUNE_WEIGHT_COEF × fortune)
 * w_raw(t)         = max(0, w_raw(t))              // clamp ≥ 0, R-10.4
 * p(t)             = w_raw(t) / Σ_t w_raw(t)       // normalised
 * ```
 *
 * **The clamp is `R-10.4`'s and is the only clamp stated** (`AGENTS.md` §8: do
 * not invent a clamp no ID names). A negative fortune below `-1/FORTUNE_WEIGHT_COEF`
 * drives the non-common multiplier negative; the clamp floors each raw weight at
 * 0 before normalizing.
 *
 * Layer: L2 (`sim`), importing `core`/`content` downward only.
 */

import type { Rarity } from "@/core/content-enums";
import {
  FORTUNE_WEIGHT_COEF,
  RARITY_BASE_COMMON,
  RARITY_BASE_EPIC,
  RARITY_BASE_LEGENDARY,
  RARITY_BASE_RARE,
  RARITY_LEVEL_EPIC,
  RARITY_LEVEL_LEGENDARY,
  RARITY_LEVEL_RARE,
  SYNERGY_WEIGHT_MULT,
} from "./constants";

/**
 * The tier order `R-10.2` declares and `04` §8.2 step 4b walks:
 * Common → Rare → Epic → Legendary. Exported as the one declaration a test (and
 * the CDF walk) iterates, so the order is not re-typed at a use site.
 */
export const TIER_ORDER: readonly Rarity[] = ["Common", "Rare", "Epic", "Legendary"];

/** `R-10.3` — a tier's base weight and its per-level term. */
interface TierTerm {
  readonly base: number;
  readonly levelTerm: number;
}

/** `R-10.3` — the base/level terms, keyed by `R-10.2`'s four tiers. */
const TIER_TERMS: Record<Rarity, TierTerm> = {
  Common: { base: RARITY_BASE_COMMON, levelTerm: 0 },
  Rare: { base: RARITY_BASE_RARE, levelTerm: RARITY_LEVEL_RARE },
  Epic: { base: RARITY_BASE_EPIC, levelTerm: RARITY_LEVEL_EPIC },
  Legendary: { base: RARITY_BASE_LEGENDARY, levelTerm: RARITY_LEVEL_LEGENDARY },
};

/**
 * `R-10.3`/`R-10.4` — the raw (un-normalized) weight of one tier at player level
 * `level` and `fortune` stat. Common is fortune-independent (`w_c` is not
 * modified by fortune, `R-10.4`); every other tier is scaled by
 * `(1 + FORTUNE_WEIGHT_COEF × fortune)`. The result is clamped to `≥ 0` — the
 * only clamp stated. `nonCommonMult` is `R-19.9`'s round-end multiplier (1 for a
 * level-up).
 */
export function tierRawWeight(
  tier: Rarity,
  level: number,
  fortune: number,
  nonCommonMult = 1,
): number {
  const { base, levelTerm } = TIER_TERMS[tier];
  const withLevel = base + levelTerm * level;
  if (tier === "Common") return Math.max(0, withLevel);
  // `R-19.9`: a round-end offer scales every non-common weight after fortune; the
  // default 1 leaves a level-up's weight exactly as `R-10.4` computes it.
  const scaled = withLevel * (1 + FORTUNE_WEIGHT_COEF * fortune) * nonCommonMult;
  return Math.max(0, scaled);
}

/** One tier's normalized probability, in `TIER_ORDER`. */
export interface TierProbability {
  readonly tier: Rarity;
  /** `p(t) = w_raw(t) / Σ w_raw(t)`, or 0 when the tier has no eligible member. */
  readonly p: number;
}

/**
 * `R-10.3`/`R-10.4` — normalize the tier weights over the tiers that have at
 * least one eligible member (`04` §8.2 step 3: empty tiers drop out and the
 * rest renormalize). Returns one entry per `TIER_ORDER` member, including
 * `p = 0` for an absent tier, so the CDF walk sees a fixed-length vector with a
 * stable order and never depends on which tiers were present.
 *
 * When no tier has a member (or every raw weight is 0 after clamping) the
 * returned vector is all-zero — the caller treats that as "no draw possible",
 * never as a divide-by-zero.
 */
export function normalizeTierWeights(
  present: ReadonlySet<Rarity>,
  level: number,
  fortune: number,
  nonCommonMult = 1,
): readonly TierProbability[] {
  const raws = TIER_ORDER.map((tier) =>
    present.has(tier) ? tierRawWeight(tier, level, fortune, nonCommonMult) : 0,
  );
  const total = raws.reduce((sum, w) => sum + w, 0);
  return TIER_ORDER.map((tier, i) => ({
    tier,
    p: total > 0 ? raws[i]! / total : 0,
  }));
}

/**
 * `R-10.13` — the per-upgrade weight scalar `s(u)`: `SYNERGY_WEIGHT_MULT` when
 * any of the upgrade's `synergyTags` matches a tag already present on the
 * player's owned abilities/upgrades, else `1`. Tags weight the offer; they never
 * gate eligibility (`R-10.13`, the caller applies this before normalization).
 */
export function synergyMultiplier(
  synergyTags: readonly string[],
  ownedTags: ReadonlySet<string>,
): number {
  for (const tag of synergyTags) {
    if (ownedTags.has(tag)) return SYNERGY_WEIGHT_MULT;
  }
  return 1;
}
