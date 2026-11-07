import { describe, expect, it } from "vitest";
import type { UpgradeDef } from "@/content/upgrades";
import { createRngStreams } from "@/core/rng";
import {
  ROUND_CHOICE_NONCOMMON_WEIGHT_MULT,
  eligiblePool,
  generateOffers,
  normalizeTierWeights,
  type OfferInput,
} from "@/sim/upgrades";
import { inputFor, makeDef } from "../build/offer-fixtures";

/**
 * The round-end offer: `04` §8.5, `R-9.9`, `R-19.9`. The generator is a pure
 * function of `(input, rng, defs)`, so each test builds the exact catalogue it
 * exercises and varies one axis (the source) against the others.
 */

const NONE = { ownedTags: new Set<string>() };

/** A catalogue with every category the round pool does and does not admit. */
const CATALOGUE: readonly UpgradeDef[] = [
  makeDef({ id: "up_pass_a", category: "Passive" }),
  makeDef({ id: "up_pass_b", category: "Passive" }),
  makeDef({ id: "up_pass_c", category: "Passive", rarity: "Epic" }),
  makeDef({ id: "up_new_a", category: "NewAbility" }),
  makeDef({ id: "up_new_b", category: "NewAbility", rarity: "Rare" }),
  makeDef({ id: "up_special_a", category: "Special", rarity: "Epic" }),
  makeDef({ id: "up_attr_a", category: "Attribute" }),
  makeDef({ id: "up_attr_b", category: "Attribute" }),
  makeDef({ id: "up_attr_c", category: "Attribute", rarity: "Rare" }),
];

const POWERS = new Set(["NewAbility", "AbilityUpgrade", "Special"]);

function categoryOf(id: string, defs: readonly UpgradeDef[] = CATALOGUE): string {
  return defs.find((d) => d.id === id)!.category;
}

function offer(
  seed: number,
  input: OfferInput,
  defs: readonly UpgradeDef[] = CATALOGUE,
): readonly string[] {
  return generateOffers(input, createRngStreams(seed).STREAM_CHOICE, NONE, defs).drawn;
}

describe("round-end offer composition (R-9.9, R-19.9, 04 §8.5)", () => {
  it("R-19.9: a round offer never contains a Passive, across 200 seeds", () => {
    const input = inputFor({ source: "round" });
    for (let seed = 0; seed < 200; seed += 1) {
      for (const id of offer(seed, input)) {
        expect(categoryOf(id), `seed ${seed}`).not.toBe("Passive");
      }
    }
    expect(eligiblePool(input, []).every((d) => d.category !== "Passive")).toBe(true);
  });

  it("R-19.9: the control is real: a level offer over the same catalogue does offer Passives", () => {
    const input = inputFor({ source: "level" });
    let sawPassive = false;
    for (let seed = 0; seed < 200; seed += 1) {
      if (offer(seed, input).some((id) => categoryOf(id) === "Passive")) sawPassive = true;
    }
    expect(sawPassive).toBe(true);
  });

  it("R-9.9, R-19.9: position 1 is a power and position 2 an attribute, across 200 seeds", () => {
    const input = inputFor({ source: "round" });
    for (let seed = 0; seed < 200; seed += 1) {
      const drawn = offer(seed, input);
      expect(drawn).toHaveLength(3);
      expect(POWERS.has(categoryOf(drawn[0]!)), `seed ${seed} pos 1`).toBe(true);
      expect(categoryOf(drawn[1]!), `seed ${seed} pos 2`).toBe("Attribute");
    }
  });

  it("R-19.9: position 3 draws from both subsets (it is a power or an attribute across seeds)", () => {
    const input = inputFor({ source: "round" });
    const third = new Set<string>();
    for (let seed = 0; seed < 300; seed += 1) {
      third.add(POWERS.has(categoryOf(offer(seed, input)[2]!)) ? "power" : "attribute");
    }
    expect([...third].sort()).toEqual(["attribute", "power"]);
  });

  it("R-19.9: an empty power subset draws position 1 from the union", () => {
    const attributesOnly = CATALOGUE.filter((d) => d.category === "Attribute");
    const drawn = offer(7, inputFor({ source: "round" }), attributesOnly);
    expect(drawn).toHaveLength(3);
    expect(new Set(drawn).size).toBe(3);
  });

  it("R-19.9: an empty attribute subset draws position 2 from the union", () => {
    const powersOnly = CATALOGUE.filter((d) => POWERS.has(d.category));
    const drawn = offer(7, inputFor({ source: "round" }), powersOnly);
    expect(drawn).toHaveLength(3);
    expect(new Set(drawn).size).toBe(3);
  });

  it("R-9.9: a round offer lists no candidate twice", () => {
    for (let seed = 0; seed < 100; seed += 1) {
      const drawn = offer(seed, inputFor({ source: "round" }));
      expect(new Set(drawn).size).toBe(drawn.length);
    }
  });

  it("R-9.10, R-19.9: a banished upgrade is never round-offered (the ban list is shared)", () => {
    const input = inputFor({ source: "round", banished: ["up_new_a", "up_attr_a"] });
    for (let seed = 0; seed < 100; seed += 1) {
      const drawn = offer(seed, input);
      expect(drawn).not.toContain("up_new_a");
      expect(drawn).not.toContain("up_attr_a");
    }
  });

  it("R-9.9, R-19.9: the same state and seed give the same round offer", () => {
    const input = inputFor({ source: "round", playerLevel: 5 });
    expect(offer(99, input)).toEqual(offer(99, input));
  });

  it("R-9.9, R-19.9: a level offer is bit-identical with the source absent or 'level'", () => {
    for (let seed = 0; seed < 50; seed += 1) {
      const absent = offer(seed, inputFor());
      const explicit = offer(seed, inputFor({ source: "level" }));
      expect(explicit).toEqual(absent);
    }
  });

  it("R-9.9, R-19.9: a round offer differs from a level offer on the same seed (the source is live)", () => {
    let differs = false;
    for (let seed = 0; seed < 50; seed += 1) {
      if (offer(seed, inputFor({ source: "round" })).join() !== offer(seed, inputFor()).join()) {
        differs = true;
      }
    }
    expect(differs).toBe(true);
  });

  it("R-19.9: the R-9.11 ladder still fills a round shortfall (one power, no attributes below cap)", () => {
    const scarce: readonly UpgradeDef[] = [
      makeDef({ id: "up_only_power", category: "NewAbility" }),
    ];
    const result = generateOffers(
      inputFor({ source: "round" }),
      createRngStreams(3).STREAM_CHOICE,
      NONE,
      scarce,
    );
    expect(result.drawn).toEqual(["up_only_power"]);
    expect(result.unfilled).toBe(2);
  });
});

describe("round-end rarity multiplier (R-19.9, R-10.3, R-10.4)", () => {
  const present = new Set(["Common", "Rare", "Epic", "Legendary"] as const);

  it("R-19.9: every non-common weight is multiplied before normalising, Common is not", () => {
    const plain = normalizeTierWeights(present, 10, 0);
    const boosted = normalizeTierWeights(present, 10, 0, ROUND_CHOICE_NONCOMMON_WEIGHT_MULT);
    // Raw weights at L = 10, fortune 0 (R-10.3): 60, 27, 13, 3.5.
    const raws = [60, 27, 13, 3.5];
    const boostedRaws = [60, 27 * 1.5, 13 * 1.5, 3.5 * 1.5];
    const sum = raws.reduce((a, b) => a + b, 0);
    const boostedSum = boostedRaws.reduce((a, b) => a + b, 0);
    for (let i = 0; i < 4; i += 1) {
      expect(plain[i]!.p).toBeCloseTo(raws[i]! / sum, 12);
      expect(boosted[i]!.p).toBeCloseTo(boostedRaws[i]! / boostedSum, 12);
    }
    expect(boosted[0]!.p).toBeLessThan(plain[0]!.p);
    expect(boosted.reduce((a, t) => a + t.p, 0)).toBeCloseTo(1, 12);
  });

  it("R-19.9: a round offer skews rarer than a level offer when only the multiplier differs", () => {
    // Attributes only: every round draw falls through to the union, so the pool
    // and the draw order equal a level offer's and the multiplier is the one
    // difference between the two sources.
    const attributes: readonly UpgradeDef[] = [
      makeDef({ id: "up_a1", rarity: "Common" }),
      makeDef({ id: "up_a2", rarity: "Common" }),
      makeDef({ id: "up_a3", rarity: "Common" }),
      makeDef({ id: "up_a4", rarity: "Rare" }),
      makeDef({ id: "up_a5", rarity: "Epic" }),
      makeDef({ id: "up_a6", rarity: "Legendary" }),
    ];
    const rarityOf = new Map<string, string>(attributes.map((d) => [d.id as string, d.rarity]));
    const nonCommon = (source: "level" | "round"): number => {
      let count = 0;
      for (let seed = 0; seed < 600; seed += 1) {
        const drawn = offer(seed, inputFor({ source, playerLevel: 10 }), attributes);
        for (const id of drawn) if (rarityOf.get(id) !== "Common") count += 1;
      }
      return count;
    };
    const level = nonCommon("level");
    const round = nonCommon("round");
    expect(level).toBeGreaterThan(0);
    expect(round).toBeGreaterThan(level);
  });
});
