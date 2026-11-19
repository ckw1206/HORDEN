/**
 * `sim/upgrades/offer-generator` — the `R-9.9`/`R-10.5` offer screen:
 * the rarity walk, the without-replacement draws and the `R-9.11` shortfall
 * ladder. A **pure function of `(input, rng, defs)`** (`04` §8.2): it reads no
 * module state and draws from exactly one stream, so two calls with the same
 * seed produce the same offers on the same screen (`R-16.5`'s replay guarantee).
 *
 * **The draw (`R-10.5`, `04` §8.2 step 4).** For each of `CHOICE_COUNT` draws:
 *
 * 1. normalize the tier weights over the tiers that still have an eligible
 *    member (`./rarity`);
 * 2. draw `u ∈ [0,1)` from `STREAM_CHOICE`, walk the tiers in `TIER_ORDER`
 *    accumulating `p(t)`, take the first whose cumulative ≥ `u`;
 * 3. within that tier, order members **ascending by `upgradeDefId`** and walk
 *    their synergy-weighted CDF with the next `STREAM_CHOICE` value;
 * 4. remove the drawn upgrade and repeat.
 *
 * **The ordering clauses are the rule, not an implementation detail.** Both the
 * tier vector and each tier's member list are built from `TIER_ORDER` and an
 * explicit ascending-id sort; catalogue order, `Map` order and insertion order
 * are never consulted (`AGENTS.md` §4).
 *
 * **`R-9.11` is partially implemented.** The ladder runs tiers (1) attribute
 * upgrades below `ATTRIBUTE_LEVEL_MAX` and (2) `fallback_heal`; tier (3)
 * `fallback_essence` is **blocked** — `11` §5.4 records its `essence` effect
 * member as `[NEW — see Deferred]`, so no valid record exists and inventing an
 * effect would be fabricating content shape the design has not fixed
 * (`AGENTS.md` §8). {@link OfferResult.unfilled} reports the slots tier (3)
 * would have filled, rather than faking them.
 *
 * Layer: L2 (`sim`), importing `core`/`content` downward only.
 */

import type { UpgradeDef } from "@/content/upgrades";
import { UPGRADE_DEFS } from "@/content/upgrades";
import type { Rng } from "@/core/rng";
import type { Rarity } from "@/core/content-enums";
import { upgradeIsDeliverable } from "./deliverable";
import { appliedCount, isEligible, type OfferInput } from "./eligibility";
import { normalizeTierWeights, synergyMultiplier } from "./rarity";
import { CHOICE_COUNT, ROUND_CHOICE_NONCOMMON_WEIGHT_MULT } from "./constants";

/** The result of one screen's generation (`04` §8.2's `OfferResult`). */
export interface OfferResult {
  /** The offered records, in **ascending drawn index** (`R-9.9`); the UI list order. */
  readonly offers: readonly UpgradeDef[];
  /** The offered ids, in draw order — the reproducible screen (`R-16.5`). */
  readonly drawn: readonly string[];
  /** How many slots the `R-9.11` ladder filled (tiers 1 and 2). */
  readonly shortfallFilled: number;
  /**
   * Slots the ladder could not fill because `R-9.11` tier (3)
   * (`fallback_essence`) is blocked on a deferred design member. `0` on a
   * normal full screen; non-zero only in the degenerate all-maxed case.
   */
  readonly unfilled: number;
}

/** The tags already present on the build, for `R-10.13` synergy weighting. */
export interface SynergyContext {
  /** The multiset of `synergyTags` on owned abilities/upgrades, as a lookup set. */
  readonly ownedTags: ReadonlySet<string>;
}

/**
 * `R-9.9` — the candidate pool: every upgrade where `isEligible` holds
 * (`R-10.6`), **excluding `R-9.11` fallback records** (they are the ladder's,
 * never the normal eligible pool — `04` §7.6 lists them separately), and
 * **excluding upgrades whose ability cannot fire** (`./deliverable`) and
 * **excluding ids already offered this screen** (`drawnThisScreen`). The result
 * is sorted ascending by `upgradeDefId`, the one ordering the draw consumes.
 */
export function eligiblePool(
  input: OfferInput,
  drawnThisScreen: readonly string[],
  defs: readonly UpgradeDef[] = UPGRADE_DEFS,
): readonly UpgradeDef[] {
  const roundOnly = input.source === "round";
  return defs
    .filter(
      (def) =>
        !def.fallback &&
        !drawnThisScreen.includes(def.id) &&
        upgradeIsDeliverable(def) &&
        (!roundOnly || ROUND_POOL_CATEGORIES.has(def.category)) &&
        isEligible(def, input),
    )
    .sort(compareById);
}

/**
 * `R-19.9`/`04` §8.5 step 1 — the categories a round-end offer may hold: the
 * powers and the attributes. `Passive` is offered only by a level-up. Lookup sets
 * rather than `===` on a content kind (`10` §9, NS-1).
 */
const POWER_CATEGORIES: ReadonlySet<string> = new Set(["NewAbility", "AbilityUpgrade", "Special"]);
const ATTRIBUTE_ONLY_CATEGORIES: ReadonlySet<string> = new Set(["Attribute"]);
const ROUND_POOL_CATEGORIES: ReadonlySet<string> = new Set([
  ...POWER_CATEGORIES,
  ...ATTRIBUTE_ONLY_CATEGORIES,
]);

/** Ascending `upgradeDefId` — the `R-9.9`/`R-10.5` tie-break and walk order. */
function compareById(a: UpgradeDef, b: UpgradeDef): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Group `pool` by rarity; only tiers with ≥1 member appear in the return. */
function tiersPresent(pool: readonly UpgradeDef[]): ReadonlySet<Rarity> {
  const present = new Set<Rarity>();
  for (const def of pool) present.add(def.rarity);
  return present;
}

/**
 * `R-10.5` — draw one upgrade from `pool` (`04` §8.2 step 4), consuming at most
 * two `rng` values: one for the tier walk, one for the within-tier walk. The
 * pool must be non-empty. `nonCommonMult` is `R-19.9`'s round-end tier multiplier
 * (1 for a level-up). Returns the chosen record.
 */
export function drawOne(
  pool: readonly UpgradeDef[],
  rng: Rng,
  level: number,
  fortune: number,
  ownedTags: ReadonlySet<string>,
  nonCommonMult = 1,
): UpgradeDef {
  const probabilities = normalizeTierWeights(tiersPresent(pool), level, fortune, nonCommonMult);

  // R-10.5 step b: walk TIER_ORDER accumulating p(t); take the first tier whose
  // cumulative ≥ u. A tier contributing 0 width is skipped (empty → p = 0).
  const u = rng.nextFloat();
  let cumulative = 0;
  let chosenTier: Rarity | null = null;
  for (const { tier, p } of probabilities) {
    cumulative += p;
    if (cumulative >= u) {
      chosenTier = tier;
      break;
    }
  }
  // Floating-point guard: u may land just past the final cumulative. Fall back
  // to the last tier with a member, never to a tier with p = 0.
  if (chosenTier === null) {
    for (let i = probabilities.length - 1; i >= 0; i -= 1) {
      if (probabilities[i]!.p > 0) {
        chosenTier = probabilities[i]!.tier;
        break;
      }
    }
  }

  // R-10.5 step c: within the chosen tier, ascending id, synergy-weighted CDF.
  const members = pool.filter((def) => def.rarity === chosenTier).sort(compareById);
  const weights = members.map((def) => synergyMultiplier(def.synergyTags, ownedTags));
  const total = weights.reduce((sum, w) => sum + w, 0);
  const within = rng.nextFloat();
  if (total <= 0) return members[0]!;

  let acc = 0;
  for (let i = 0; i < members.length; i += 1) {
    acc += weights[i]! / total;
    if (acc >= within) return members[i]!;
  }
  return members[members.length - 1]!;
}

/**
 * The `Attribute` category, as a lookup set. A `Set.has` avoids a `switch`/`===`
 * on a content-kind field in `sim` (`10` §9, NS-1) while keeping the category
 * test clear.
 */
const ATTRIBUTE_CATEGORIES: ReadonlySet<string> = new Set(["Attribute"]);

/**
 * `R-9.11` tier (1) — attribute upgrades not yet at their cap, sorted ascending
 * by id and excluding ids already offered this screen. Banishment is honoured
 * here as it is everywhere (`R-9.10`: a ban is permanent for the run), so an
 * attribute a player banished never returns through the ladder.
 */
function attributeFallbackPool(
  input: OfferInput,
  drawnThisScreen: readonly string[],
  defs: readonly UpgradeDef[],
): readonly UpgradeDef[] {
  return defs
    .filter(
      (def) =>
        ATTRIBUTE_CATEGORIES.has(def.category) &&
        !def.fallback &&
        appliedCount(input, def.id) < def.maxLevel &&
        !input.banished.includes(def.id) &&
        !drawnThisScreen.includes(def.id),
    )
    .sort(compareById);
}

/**
 * The `grantTrigger`/`heal` effect kinds as lookup sets (see
 * {@link ATTRIBUTE_CATEGORIES} on why `Set.has`, not `===`).
 */
const TRIGGER_EFFECT_KINDS: ReadonlySet<string> = new Set(["grantTrigger"]);
const HEAL_TRIGGER_KINDS: ReadonlySet<string> = new Set(["heal"]);

/**
 * `R-9.11` tier (2) — the generic heal fallback (`fallback_heal`), identified by
 * its **heal trigger** rather than by naming its id: `R-10.14` forbids a
 * concrete upgrade id in `sim` source, and `11` §5.4 records the sibling
 * `fallback_essence` (tier 3) as blocked, so the heal record is the one
 * fallback that carries a `heal` on level-up. Returns `undefined` when no such
 * record exists.
 */
function healFallbackRecord(defs: readonly UpgradeDef[]): UpgradeDef | undefined {
  return defs.find((def) => {
    if (!def.fallback) return false;
    return def.effects.some((effect) => {
      if (!("effect" in effect)) return false;
      return TRIGGER_EFFECT_KINDS.has(effect.kind) && HEAL_TRIGGER_KINDS.has(effect.effect.kind);
    });
  });
}

/**
 * Generate the offer screen (`R-9.9`, `R-10.5`, `R-10.13`, `R-9.11`).
 *
 * `rng` is a copy of the run's `STREAM_CHOICE` (`04` §8.2: `generateOffers`
 * draws only from that stream, `R-16.1`/`R-16.2`). The caller (`05`'s level-up
 * FSM) passes the copy and commits the advanced state back.
 */
export function generateOffers(
  input: OfferInput,
  rng: Rng,
  synergy: SynergyContext,
  defs: readonly UpgradeDef[] = UPGRADE_DEFS,
  drawnThisScreen: readonly string[] = [],
  guaranteed: readonly string[] = [],
): OfferResult {
  const offers: UpgradeDef[] = [];
  const drawn: string[] = [];
  // Ids the screen must not re-offer: any carried in (a reroll passes `[]`,
  // `04` §8.3) plus those drawn here. This is `R-9.9`'s duplicate removal.
  const excluded: string[] = [...drawnThisScreen];

  // R-10.5 — CHOICE_COUNT draws without replacement from the eligible pool.
  const pool = eligiblePool(input, excluded, defs);
  const working = [...pool];
  const round = input.source === "round";
  const nonCommonMult = round ? ROUND_CHOICE_NONCOMMON_WEIGHT_MULT : 1;
  // R-22.17: the tree's guaranteed signature upgrades take the first drawn indices when they
  // are eligible, ignore their rarity weight and consume no draw; an ineligible one frees its slot.
  for (const id of guaranteed) {
    if (offers.length >= CHOICE_COUNT) break;
    const def = working.find((d) => d.id === id);
    if (def === undefined) continue;
    offers.push(def);
    drawn.push(def.id);
    excluded.push(def.id);
    removeDef(working, def.id);
  }
  for (let i = offers.length; i < CHOICE_COUNT && working.length > 0; i += 1) {
    const chosen = drawOne(
      round ? positionalSubset(working, i) : working,
      rng,
      input.playerLevel,
      currentFortune(input),
      synergy.ownedTags,
      nonCommonMult,
    );
    offers.push(chosen);
    drawn.push(chosen.id);
    excluded.push(chosen.id);
    removeDef(working, chosen.id);
  }

  // R-9.11 — fill the shortfall from the ladder, in strict order.
  let shortfallFilled = 0;
  while (offers.length < CHOICE_COUNT) {
    // Tier (1): an attribute upgrade not yet at max level, drawn by weight.
    const attributes = attributeFallbackPool(input, excluded, defs);
    if (attributes.length > 0) {
      const chosen = drawOne(
        attributes,
        rng,
        input.playerLevel,
        currentFortune(input),
        synergy.ownedTags,
        nonCommonMult,
      );
      offers.push(chosen);
      drawn.push(chosen.id);
      excluded.push(chosen.id);
      shortfallFilled += 1;
      continue;
    }

    // Tier (2): the generic heal fallback, offered once per screen (R-9.9: no
    // dupes within a screen). `04` §8.2 step 5: each fill consumes one
    // STREAM_CHOICE draw, so the stream advances as it would for a drawn fill.
    const heal = healFallbackRecord(defs);
    if (heal !== undefined && !excluded.includes(heal.id)) {
      rng.nextFloat();
      offers.push(heal);
      drawn.push(heal.id);
      excluded.push(heal.id);
      shortfallFilled += 1;
      continue;
    }

    // Tier (3) fallback_essence is blocked (see the module doc): stop rather
    // than fabricate an offer, and report the unfilled slots.
    break;
  }

  return {
    offers,
    drawn,
    shortfallFilled,
    unfilled: CHOICE_COUNT - offers.length,
  };
}

/**
 * `R-19.9`/`04` §8.5 step 2 — the pool a round-end draw at `position` (0-based)
 * is made from: draw 1 from the powers, draw 2 from the attributes, draw 3 from
 * both. A subset with no member falls back to the whole remaining pool, and a
 * candidate an earlier draw removed is already out of `working`.
 */
function positionalSubset(working: readonly UpgradeDef[], position: number): readonly UpgradeDef[] {
  const categories =
    position === 0 ? POWER_CATEGORIES : position === 1 ? ATTRIBUTE_ONLY_CATEGORIES : null;
  if (categories === null) return working;
  const subset = working.filter((def) => categories.has(def.category));
  return subset.length > 0 ? subset : working;
}

/** In-place removal of `id` from `pool` (the draw is without replacement). */
function removeDef(pool: UpgradeDef[], id: string): void {
  const index = pool.findIndex((def) => def.id === id);
  if (index >= 0) pool.splice(index, 1);
}

/**
 * The `fortune` stat for this screen. `R-10.4` reads the stat and `05` §5.4
 * owns its computation; the generator has no run-state stat block, so the value is
 * passed through {@link OfferInput} as an optional field and defaults to 0 (the
 * `R-10.4` default) when absent.
 */
function currentFortune(input: OfferInput): number {
  return input.fortune ?? 0;
}
