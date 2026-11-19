/**
 * `sim/progression/choice-gen` — the `R-9.9` screen entry: it assembles the
 * `OfferInput` an offer screen needs, supplies the `R-10.13` synergy context and
 * delegates to `sim/upgrades`' `generateOffers` (`04` §8.2 — the algorithm's
 * owner). `05` §4.2 records this as the seam `05`'s level-up FSM calls.
 *
 * **Why a separate module.** `05` §4.6 places the shortfall ladder *inside*
 * `generateOffers`, and `05` owns the *bookkeeping* around it (the banished set,
 * the applied counts, the reroll on an empty pool, `R-18.20`). This module is
 * that bookkeeping's home: it takes the run's raw state, shapes it into the
 * immutable `OfferInput`, and returns the generated screen. It re-sorts nothing —
 * the offers come back in ascending drawn index (`R-9.9`) and that is the UI's
 * list order.
 *
 * Layer: L2 (`sim`), importing `core`/`content` and its sibling `sim/upgrades`
 * downward only.
 */

import type { UpgradeDef } from "@/content/upgrades";
import type { Rng } from "@/core/rng";
import { eligiblePool, generateOffers, type OfferInput, type OfferResult } from "@/sim/upgrades";

/** The run state a level-up screen is generated from (`04` §8.2's `OfferInput`). */
export type ChoiceScreenInput = OfferInput;

/**
 * The synergy tags already present on the build (`R-10.13`). `05`/`04` derive
 * these from owned abilities' and upgrades' `synergyTags`; the generator receives
 * them pre-computed so the generator stays a pure function of its inputs.
 */
export type ChoiceSynergy = ReadonlySet<string>;

/**
 * `R-9.9` — generate one level-up screen. Thin composition over
 * `generateOffers`: the `R-10.5` draw and the `R-9.11` ladder live there, cited
 * to their IDs; this function adds no rule of its own.
 */
export function generateChoiceScreen(
  input: ChoiceScreenInput,
  rng: Rng,
  ownedTags: ChoiceSynergy = new Set<string>(),
  defs?: readonly UpgradeDef[],
  guaranteed: readonly string[] = [],
): OfferResult {
  return generateOffers(input, rng, { ownedTags }, defs, [], guaranteed);
}

/**
 * `R-9.9` — the candidate pool for a screen, exported for the FSM's
 * "is there anything to offer?" check (`R-18.20`'s reroll-on-empty-pool
 * refund). Ascending `upgradeDefId`; fallback records are excluded.
 */
export function candidatesForScreen(
  input: ChoiceScreenInput,
  drawnThisScreen: readonly string[] = [],
  defs?: readonly UpgradeDef[],
): readonly UpgradeDef[] {
  return eligiblePool(input, drawnThisScreen, defs);
}
