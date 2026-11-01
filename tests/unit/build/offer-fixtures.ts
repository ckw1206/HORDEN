/**
 * `tests/unit/build/offer-fixtures` — the concrete `UpgradeDef` and
 * `OfferInput` builders the offer-generation tests share. Local to the tests:
 * production code never reads them. A test builds exactly the record it needs
 * rather than depending on the shipped catalogue, so a content edit cannot
 * silently change what the test exercised.
 */

import type { UpgradeDef } from "@/content/upgrades";
import type { OfferInput } from "@/sim/upgrades";

/** A creature's tags used as the default compatible set in these tests. */
export const CHARACTER_TAGS_FOR_TEST: readonly string[] = ["emberling"];

/** The defaults a test overrides; every `R-10.6` field starts in the passing state. */
const INPUT_DEFAULTS: OfferInput = {
  creatureTags: CHARACTER_TAGS_FOR_TEST,
  ownedAbilities: [],
  activeSlotsFull: false,
  passiveSlotsFull: false,
  appliedCounts: [],
  banished: [],
  playerLevel: 1,
  fortune: 0,
};

/** Build an `OfferInput` by overriding {@link INPUT_DEFAULTS}. */
export function inputFor(overrides: Partial<OfferInput> = {}): OfferInput {
  return { ...INPUT_DEFAULTS, ...overrides };
}

/** The defaults an upgrade record starts from; a test overrides what it tests. */
const DEF_DEFAULTS: Omit<UpgradeDef, "id"> = {
  name: "Test Upgrade",
  description: "test",
  iconId: "ico_test",
  category: "Attribute",
  rarity: "Common",
  maxLevel: 10,
  compatibleTags: ["any"],
  synergyTags: [],
  prerequisites: [],
  excludes: [],
  uniquePerRun: false,
  effects: [],
  fallback: false,
};

/** Build an `UpgradeDef` by overriding {@link DEF_DEFAULTS}. */
export function makeDef(
  overrides: Omit<Partial<UpgradeDef>, "id"> & { id?: string } = {},
): UpgradeDef {
  return { ...DEF_DEFAULTS, id: "up_test", ...overrides } as UpgradeDef;
}

/**
 * The `R-9.11` tier-(2) heal fallback, built the way the production code
 * identifies it: a `fallback: true` record carrying a `heal` trigger.
 */
export function makeHealFallback(overrides: Omit<Partial<UpgradeDef>, "id"> = {}): UpgradeDef {
  return makeDef({
    id: "fallback_heal",
    category: "Attribute",
    maxLevel: 999,
    fallback: true,
    effects: [{ kind: "grantTrigger", on: "onLevelUp", effect: { kind: "heal", amount: 20 } }],
    ...overrides,
  });
}
