import { describe, expect, it } from "vitest";
import type { UpgradeDef } from "@/content/upgrades";
import type { Rng, RngStreamName } from "@/core/rng";
import { createRngStreams, STREAM_CHOICE } from "@/core/rng";
import { CHOICE_COUNT, drawOne, eligiblePool, generateOffers } from "@/sim/upgrades";
import { generateChoiceScreen } from "@/sim/progression/choice-gen";
import { inputFor, makeDef, makeHealFallback } from "./offer-fixtures";

/**
 * An `Rng` that returns a scripted sequence of floats and then keeps returning
 * the last one. Lets a test pin exactly which tier/within-tier walk happens,
 * so a draw order change is observable.
 */
function scriptedRng(values: readonly number[]): Rng {
  let i = 0;
  const at = (): number => {
    const value = values[Math.min(i, values.length - 1)] ?? 0;
    i += 1;
    return value;
  };
  return { nextU32: () => 0, nextFloat: at };
}

/** A same-tier pair whose ids are out of insertion order, for the R-10.5 sort. */
const B_OUT_OF_ORDER: readonly UpgradeDef[] = [
  makeDef({ id: "up_b", rarity: "Common" }),
  makeDef({ id: "up_a", rarity: "Common" }),
];

/** `R-10.5` draw algorithm, `R-9.9` ordering, `R-9.11` ladder. */
describe("sim/upgrades offer generator (R-10.5, R-9.9, R-9.11)", () => {
  it("R-10.5 draws reproducibly: the same seed yields the same screen", () => {
    const input = inputFor();
    const first = generateOffers(input, createRngStreams(1234).STREAM_CHOICE, {
      ownedTags: new Set(),
    });
    const second = generateOffers(input, createRngStreams(1234).STREAM_CHOICE, {
      ownedTags: new Set(),
    });

    expect(first.drawn).toEqual(second.drawn);
    expect(second.drawn.length).toBe(CHOICE_COUNT);
  });

  it("R-10.5 the seed actually varies the stream (a changed control, not a fixed one)", () => {
    const a = createRngStreams(1);
    const b = createRngStreams(2);
    // The control variable (the seed) must move the stream state it claims to.
    expect(a.peekState(STREAM_CHOICE)).not.toBe(b.peekState(STREAM_CHOICE));

    // And across 20 seeds the drawn screens are not all identical, which a
    // generator ignoring STREAM_CHOICE could not guarantee.
    const drawnSets = new Set<string>();
    for (let seed = 0; seed < 20; seed += 1) {
      const result = generateOffers(inputFor(), createRngStreams(seed).STREAM_CHOICE, {
        ownedTags: new Set(),
      });
      drawnSets.add(result.drawn.join(","));
    }
    expect(drawnSets.size).toBeGreaterThan(1);
  });

  it("R-10.5 uses only STREAM_CHOICE and leaves every other stream untouched", () => {
    const streams = createRngStreams(77);
    const names: readonly RngStreamName[] = [
      "STREAM_SIM",
      "STREAM_COMBAT",
      "STREAM_LOOT",
      "STREAM_CHOICE",
      "STREAM_COSMETIC",
    ];
    const before = new Map(names.map((n) => [n, streams.peekState(n)]));

    generateOffers(inputFor(), streams.STREAM_CHOICE, { ownedTags: new Set() });

    for (const n of names) {
      if (n === STREAM_CHOICE) {
        expect(streams.peekState(n)).not.toBe(before.get(n));
      } else {
        expect(streams.peekState(n), `${n} must not advance`).toBe(before.get(n));
      }
    }
  });

  it("R-10.5 walks within-tier members in ascending upgradeDefId order", () => {
    // Deterministic rng: tier walk u=0.5 (Common p=1), within-tier u=0.
    const chosen = drawOne(B_OUT_OF_ORDER, scriptedRng([0.5, 0]), 1, 0, new Set());
    // Ascending id ⇒ "up_a" is the first sub-CDF entry and wins at u=0.
    expect(chosen.id).toBe("up_a");
    // Insertion order is ["up_b", "up_a"]; inheriting it would yield "up_b".
    expect(B_OUT_OF_ORDER[0]!.id).toBe("up_b");
  });

  it("R-10.5 walks tiers in ascending tier order before the within-tier draw", () => {
    const pool: readonly UpgradeDef[] = [
      makeDef({ id: "up_c", rarity: "Common" }),
      makeDef({ id: "up_l", rarity: "Legendary" }),
    ];
    // Common mass 60/63 ≈ 0.952; u=0.5 lands in Common.
    expect(drawOne(pool, scriptedRng([0.5, 0]), 1, 0, new Set()).id).toBe("up_c");
    // u=0.99 lands past Common in Legendary.
    expect(drawOne(pool, scriptedRng([0.99, 0]), 1, 0, new Set()).id).toBe("up_l");
  });

  it("R-9.9 produces exactly CHOICE_COUNT candidates with no duplicate ids", () => {
    const result = generateOffers(inputFor(), createRngStreams(9).STREAM_CHOICE, {
      ownedTags: new Set(),
    });
    expect(result.offers).toHaveLength(CHOICE_COUNT);
    expect(new Set(result.drawn).size).toBe(CHOICE_COUNT);
    // The offers array is in ascending drawn index — same order as `drawn`.
    expect(result.offers.map((o) => o.id)).toEqual([...result.drawn]);
  });

  it("R-9.9 excludes ids already offered this screen from the pool", () => {
    const defs = [makeDef({ id: "up_a" }), makeDef({ id: "up_b" }), makeDef({ id: "up_c" })];
    const pool = eligiblePool(inputFor(), ["up_b"], defs);
    expect(pool.map((d) => d.id)).toEqual(["up_a", "up_c"]);
  });

  it("R-9.9/R-10.5 does not offer a drawn-on-a-reroll id again within the screen", () => {
    const defs = [makeDef({ id: "up_a", maxLevel: 10 }), makeDef({ id: "up_b", maxLevel: 10 })];
    // `drawnThisScreen` carries a previously-offered id; it must not reappear.
    const result = generateOffers(
      inputFor(),
      createRngStreams(3).STREAM_CHOICE,
      {
        ownedTags: new Set(),
      },
      defs,
      ["up_a"],
    );
    expect(result.drawn).not.toContain("up_a");
    expect(result.drawn).toContain("up_b");
  });

  it("R-10.13 weights a synergy-tagged upgrade without changing eligibility", () => {
    const defs = [
      makeDef({ id: "up_a", rarity: "Common", synergyTags: [] }),
      makeDef({ id: "up_b", rarity: "Common", synergyTags: ["crit"] }),
    ];
    // Both are eligible regardless of tags.
    expect(eligiblePool(inputFor(), [], defs).map((d) => d.id)).toEqual(["up_a", "up_b"]);

    // Without synergy, weights are [1,1]: u=0.5 lands on up_a (acc 0.5 ≥ 0.5).
    const without = drawOne(defs, scriptedRng([0.5, 0.5]), 1, 0, new Set());
    expect(without.id).toBe("up_a");

    // With the "crit" tag owned, up_b weighs 1.5: CDF up_a=0.4, so u=0.5 → up_b.
    const withSynergy = drawOne(defs, scriptedRng([0.5, 0.5]), 1, 0, new Set(["crit"]));
    expect(withSynergy.id).toBe("up_b");
  });

  it("R-9.11 tier (1) fills the shortfall from uncapped attribute upgrades", () => {
    // The only eligible normal upgrade is ineligible (its prerequisite fails),
    // so the normal pool is empty. One attribute remains below its cap and is
    // surfaced by the ladder, drawn by weight (R-9.11).
    const defs = [
      makeDef({
        id: "up_attr_damage",
        category: "Attribute",
        maxLevel: 10,
        prerequisites: [{ kind: "playerLevel", ref: "", value: 99 }],
      }),
      makeHealFallback(),
    ];

    const result = generateOffers(
      inputFor(),
      createRngStreams(5).STREAM_CHOICE,
      {
        ownedTags: new Set(),
      },
      defs,
    );

    expect(result.drawn[0]).toBe("up_attr_damage");
    expect(result.shortfallFilled).toBeGreaterThan(0);
  });

  it("R-9.10 keeps a banished attribute out of the R-9.11 tier (1) ladder", () => {
    const defs = [
      makeDef({ id: "up_attr_damage", category: "Attribute", maxLevel: 10 }),
      makeDef({
        id: "up_other",
        category: "Attribute",
        maxLevel: 10,
        prerequisites: [{ kind: "playerLevel", ref: "", value: 99 }],
      }),
      makeHealFallback(),
    ];
    const input = inputFor({ banished: ["up_attr_damage"] });

    const result = generateOffers(
      input,
      createRngStreams(2).STREAM_CHOICE,
      {
        ownedTags: new Set(),
      },
      defs,
    );

    expect(result.drawn).not.toContain("up_attr_damage");
    expect(result.drawn).toContain("up_other");
  });

  it("R-9.11 tier (2) offers fallback_heal when no attribute remains", () => {
    const defs = [
      makeDef({ id: "up_attr_damage", category: "Attribute", maxLevel: 1 }),
      makeHealFallback(),
    ];
    // The only attribute is maxed, so tier (1) is empty and tier (2) supplies heal.
    const input = inputFor({ appliedCounts: [{ id: "up_attr_damage", count: 1 }] });

    const result = generateOffers(
      input,
      createRngStreams(11).STREAM_CHOICE,
      {
        ownedTags: new Set(),
      },
      defs,
    );

    expect(result.drawn).toContain("fallback_heal");
    expect(result.shortfallFilled).toBeGreaterThan(0);
  });

  it("R-9.11 tier (3) is blocked: no fallback_essence is fabricated, and the shortfall is reported", () => {
    const defs = [makeHealFallback()];
    // No normal-eligible upgrade and no uncapped attribute ⇒ tier (2) fills one
    // slot; tier (3) would fill the rest but the record does not exist.
    const result = generateOffers(
      inputFor(),
      createRngStreams(13).STREAM_CHOICE,
      {
        ownedTags: new Set(),
      },
      defs,
    );

    expect(result.drawn).toEqual(["fallback_heal"]);
    expect(result.offers.map((d) => d.id)).not.toContain("fallback_essence");
    expect(result.unfilled).toBe(CHOICE_COUNT - 1);
  });

  it("R-9.11 handles an entirely empty def set without fabricating an offer", () => {
    const result = generateOffers(
      inputFor(),
      createRngStreams(1).STREAM_CHOICE,
      {
        ownedTags: new Set(),
      },
      [],
    );

    expect(result.offers).toHaveLength(0);
    expect(result.shortfallFilled).toBe(0);
    expect(result.unfilled).toBe(CHOICE_COUNT);
  });

  it("R-9.9/R-9.11 the progression choice-gen entry reproduces the generator screen", () => {
    const input = inputFor();
    const viaEntry = generateChoiceScreen(input, createRngStreams(42).STREAM_CHOICE, new Set());
    const viaCore = generateOffers(input, createRngStreams(42).STREAM_CHOICE, {
      ownedTags: new Set(),
    });

    expect(viaEntry.drawn).toEqual(viaCore.drawn);
    expect(viaEntry.offers.map((o) => o.id)).toEqual(viaCore.offers.map((o) => o.id));
  });
});
