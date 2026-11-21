import { describe, expect, it } from "vitest";
import { CHARACTER_TAGS_FOR_TEST, inputFor, makeDef } from "./offer-fixtures";
import {
  belowLevelCap,
  characterCompatible,
  isEligible,
  notAlreadyAppliedUnique,
  notBanished,
  notExcluded,
  prerequisiteHolds,
  prerequisitesHold,
  slotAvailable,
  type OfferInput,
} from "@/sim/upgrades";

/**
 * `R-10.6` eligibility predicates, tested in **both directions** (`AGENTS.md`
 * §6: "illegal input must fail *and* sanctioned input must pass"). Every test
 * names its rule ID in the `it("…")` string, whole-token.
 */
describe("sim/upgrades eligibility (R-10.6)", () => {
  it("accepts an upgrade when every R-10.6 predicate holds", () => {
    const def = makeDef({ id: "up_a", category: "Attribute", maxLevel: 10 });
    expect(isEligible(def, inputFor())).toBe(true);
  });

  it("R-10.6 rejects an upgrade that fails any single predicate", () => {
    const def = makeDef({ id: "up_a", category: "Attribute", maxLevel: 10 });

    // Each row disables exactly one predicate; the conjunction must go false.
    expect(isEligible(def, inputFor({ banished: ["up_a"] }))).toBe(false);
    expect(isEligible(def, inputFor({ appliedCounts: [{ id: "up_a", count: 10 }] }))).toBe(false);
    expect(
      isEligible(
        makeDef({ id: "up_b", category: "Attribute", compatibleTags: ["emberling"] }),
        inputFor({ creatureTags: ["aquafin"] }),
      ),
    ).toBe(false);
  });

  it("R-10.10 accepts and rejects each prerequisite kind", () => {
    const input = inputFor({
      ownedAbilities: [{ id: "cinder_bolt", level: 3 }],
      appliedCounts: [{ id: "up_x", count: 2 }],
      playerLevel: 5,
    });

    // abilityOwned — present vs absent.
    expect(prerequisiteHolds({ kind: "abilityOwned", ref: "cinder_bolt", value: 1 }, input)).toBe(
      true,
    );
    expect(prerequisiteHolds({ kind: "abilityOwned", ref: "frost_shard", value: 1 }, input)).toBe(
      false,
    );

    // abilityLevel — at/above vs below.
    expect(prerequisiteHolds({ kind: "abilityLevel", ref: "cinder_bolt", value: 3 }, input)).toBe(
      true,
    );
    expect(prerequisiteHolds({ kind: "abilityLevel", ref: "cinder_bolt", value: 4 }, input)).toBe(
      false,
    );
    // abilityLevel on an unowned ability is false, not a throw.
    expect(prerequisiteHolds({ kind: "abilityLevel", ref: "frost_shard", value: 1 }, input)).toBe(
      false,
    );

    // upgradeCount — at/above vs below.
    expect(prerequisiteHolds({ kind: "upgradeCount", ref: "up_x", value: 2 }, input)).toBe(true);
    expect(prerequisiteHolds({ kind: "upgradeCount", ref: "up_x", value: 3 }, input)).toBe(false);

    // playerLevel — at/above vs below.
    expect(prerequisiteHolds({ kind: "playerLevel", ref: "", value: 5 }, input)).toBe(true);
    expect(prerequisiteHolds({ kind: "playerLevel", ref: "", value: 6 }, input)).toBe(false);
  });

  it("R-10.10 treats the prerequisite list as conjunctive", () => {
    const input = inputFor({ ownedAbilities: [{ id: "cinder_bolt", level: 3 }] });
    const def = makeDef({
      id: "up_a",
      category: "Attribute",
      prerequisites: [
        { kind: "abilityOwned", ref: "cinder_bolt", value: 1 },
        { kind: "abilityLevel", ref: "cinder_bolt", value: 4 },
      ],
    });

    // One true + one false ⇒ the conjunction is false.
    expect(prerequisitesHold(def, input)).toBe(false);
    // Drop the failing prerequisite ⇒ the remaining conjunction holds.
    expect(prerequisitesHold({ ...def, prerequisites: [def.prerequisites[0]!] }, input)).toBe(true);
    // The empty list holds vacuously.
    expect(prerequisitesHold({ ...def, prerequisites: [] }, input)).toBe(true);
  });

  it("R-10.6 characterCompatible: ['any'] passes, disjoint tags reject, intersection passes", () => {
    expect(characterCompatible(makeDef({ compatibleTags: ["any"] }), inputFor())).toBe(true);
    expect(
      characterCompatible(
        makeDef({ compatibleTags: ["emberling"] }),
        inputFor({ creatureTags: ["emberling"] }),
      ),
    ).toBe(true);
    expect(
      characterCompatible(
        makeDef({ compatibleTags: ["emberling"] }),
        inputFor({ creatureTags: ["aquafin"] }),
      ),
    ).toBe(false);
  });

  it("R-10.9 keeps a NewAbility eligible with every active slot full (it replaces a skill), and once applied it is spent", () => {
    const def = makeDef({ id: "up_new", category: "NewAbility", maxLevel: 1 });

    expect(slotAvailable(def, inputFor({ activeSlotsFull: false }))).toBe(true);
    expect(slotAvailable(def, inputFor({ activeSlotsFull: true }))).toBe(true);
    expect(isEligible(def, inputFor({ activeSlotsFull: true }))).toBe(true);
    // Its applied count caps it, full or not: a replaced ability cannot come back.
    const spent = inputFor({ activeSlotsFull: true, appliedCounts: [{ id: "up_new", count: 1 }] });
    expect(isEligible(def, spent)).toBe(false);
  });

  it("R-10.9 rejects a Passive when passive slots are full, accepts when free", () => {
    const def = makeDef({ id: "up_p", category: "Passive", maxLevel: 8 });

    expect(slotAvailable(def, inputFor({ passiveSlotsFull: false }))).toBe(true);
    expect(slotAvailable(def, inputFor({ passiveSlotsFull: true }))).toBe(false);
  });

  it("R-10.9 allows an AbilityUpgrade even when every active slot is full", () => {
    const def = makeDef({
      id: "up_ability_cinder_bolt",
      category: "AbilityUpgrade",
      maxLevel: 5,
      effects: [{ kind: "abilityUpgrade", abilityId: "cinder_bolt" as never }],
    });

    // Owned and full slots ⇒ still eligible (it is an upgrade to an owned ability).
    const owned = inputFor({
      activeSlotsFull: true,
      ownedAbilities: [{ id: "cinder_bolt", level: 2 }],
    });
    expect(slotAvailable(def, owned)).toBe(true);
    expect(isEligible(def, owned)).toBe(true);

    // Not owned ⇒ ineligible: it is not an upgrade to an owned ability.
    expect(slotAvailable(def, inputFor({ activeSlotsFull: true }))).toBe(false);
  });

  it("R-10.8/R-10.6 excludes an upgrade at its level cap", () => {
    const def = makeDef({ id: "up_a", category: "Attribute", maxLevel: 10 });

    expect(belowLevelCap(def, inputFor({ appliedCounts: [{ id: "up_a", count: 9 }] }))).toBe(true);
    expect(belowLevelCap(def, inputFor({ appliedCounts: [{ id: "up_a", count: 10 }] }))).toBe(
      false,
    );
    expect(isEligible(def, inputFor({ appliedCounts: [{ id: "up_a", count: 10 }] }))).toBe(false);
  });

  it("R-9.10 marks a banished upgrade ineligible, and a non-banished one eligible", () => {
    const def = makeDef({ id: "up_a" });

    expect(notBanished(def, inputFor({ banished: [] }))).toBe(true);
    expect(notBanished(def, inputFor({ banished: ["up_a"] }))).toBe(false);
  });

  it("excludes an upgrade whose excludes[] id is already owned or applied", () => {
    const def = makeDef({ id: "up_a", excludes: ["up_other"] });

    expect(notExcluded(def, inputFor())).toBe(true);
    expect(notExcluded(def, inputFor({ ownedAbilities: [{ id: "up_other", level: 1 }] }))).toBe(
      false,
    );
    expect(notExcluded(def, inputFor({ appliedCounts: [{ id: "up_other", count: 1 }] }))).toBe(
      false,
    );
  });

  it("drops a uniquePerRun upgrade once it has been applied, keeps it before", () => {
    const unique = makeDef({ id: "up_evo", category: "Special", maxLevel: 1, uniquePerRun: true });

    expect(notAlreadyAppliedUnique(unique, inputFor())).toBe(true);
    expect(
      notAlreadyAppliedUnique(unique, inputFor({ appliedCounts: [{ id: "up_evo", count: 1 }] })),
    ).toBe(false);

    // A non-unique upgrade stays eligible after being applied.
    const repeatable = makeDef({ id: "up_a", maxLevel: 10, uniquePerRun: false });
    expect(
      notAlreadyAppliedUnique(repeatable, inputFor({ appliedCounts: [{ id: "up_a", count: 1 }] })),
    ).toBe(true);
  });

  it("keeps CHARACTER_TAGS_FOR_TEST a non-empty fixture tag list", () => {
    // Guards the fixture itself: a mutated empty list would silently make the
    // compatibility tests vacuous.
    expect(CHARACTER_TAGS_FOR_TEST.length).toBeGreaterThan(0);
    const input: OfferInput = inputFor();
    expect(input.creatureTags).toEqual(CHARACTER_TAGS_FOR_TEST);
  });
});
