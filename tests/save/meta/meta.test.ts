/**
 * `meta.ts` — `priceOf` against R-15.5's cost column (`01-core-rules.md:803-807`)
 * and `applyPurchase` against 05 §9.4's ordered checks (`:639`: "first failure
 * returns"; MAX_LEVEL `:643` strictly before INSUFFICIENT `:645`; the check is
 * strict `<` — balance exactly equal to the price PASSES). Refusals mutate
 * nothing; refusals are asserted BOTH as "the guard fires" and "the legal case
 * next to the boundary does not". The level cap is imported from
 * `validate.ts:158`, never restated here.
 */

import { describe, expect, it } from "vitest";
import { applyPurchase, priceOf } from "@/services/save/meta";
import { META_UPGRADE_LEVEL_MAX } from "@/services/save/validate";
import type { MetaUpgradeId } from "@/services/save/types";
import { clone, makeProfile } from "./fixtures";

const ALL_UPGRADES: readonly MetaUpgradeId[] = [
  "vitality",
  "power",
  "agility",
  "precision",
  "recovery",
];

// R-15.5's per-level bases, cited per row: vitality/power/agility 50
// (`:803-:805`), precision 60 (`:806`), recovery 40 (`:807`).
const BASES: Record<MetaUpgradeId, number> = {
  vitality: 50,
  power: 50,
  agility: 50,
  precision: 60,
  recovery: 40,
};

describe("priceOf — R-15.5 cost column verbatim", () => {
  it("first level costs base × (0+1) for every upgrade", () => {
    for (const id of ALL_UPGRADES) {
      expect(priceOf(id, 0)).toBe(BASES[id]);
    }
  });

  it("the last legal level costs base × MAX (buying level MAX-1 → MAX)", () => {
    for (const id of ALL_UPGRADES) {
      expect(priceOf(id, META_UPGRADE_LEVEL_MAX - 1)).toBe(BASES[id] * META_UPGRADE_LEVEL_MAX);
    }
  });

  it("costs are monotonically increasing across the legal ladder (R-15.5 :800)", () => {
    for (const id of ALL_UPGRADES) {
      for (let level = 0; level < META_UPGRADE_LEVEL_MAX; level += 1) {
        expect(priceOf(id, level + 1)).toBeGreaterThan(priceOf(id, level));
      }
    }
  });
});

describe("applyPurchase — the ok path (05 §9.4 :653 deduct + increment)", () => {
  it("balance EXACTLY equal to the price passes — the check is strict `<` (05 :645)", () => {
    const profile = makeProfile({ balance: 50 });
    const outcome = applyPurchase(profile, "vitality");
    expect(outcome.outcome).toBe("ok");
    expect(outcome.cost).toBe(50);
    expect(outcome.doc.currency.essenceBalance).toBe(0);
    expect(outcome.doc.metaUpgrades.levels.vitality).toBe(1);
  });

  it("one Essence short refuses INSUFFICIENT and mutates nothing (05 :645)", () => {
    const profile = makeProfile({ balance: 49 });
    const before = clone(profile);
    const outcome = applyPurchase(profile, "vitality");
    expect(outcome.outcome).toBe("insufficient");
    expect(outcome.cost).toBe(50); // the consulted price is reported
    expect(outcome.doc).toBe(profile); // input returned untouched
    expect(profile).toEqual(before);
  });

  it("the ok result changes EXACTLY the balance and one level (12-save.md:81/:87)", () => {
    const profile = makeProfile({ balance: 1000, levels: { power: 3 } });
    const outcome = applyPurchase(profile, "precision");
    expect(outcome.doc).toEqual({
      ...clone(profile),
      currency: { essenceBalance: 1000 - 60 },
      metaUpgrades: { levels: { ...clone(profile).metaUpgrades.levels, precision: 1 } },
    });
  });

  it("event is null on ok — MetaUpgradePurchased is the service's post-commit emit (05 :653; 02 §8.1.1)", () => {
    expect(applyPurchase(makeProfile({ balance: 1000 }), "recovery").event).toBeNull();
  });

  it("level MAX-1 → ok lands exactly ON the cap, and the next attempt is maxed", () => {
    const atMaxMinusOne = makeProfile({
      balance: 100_000,
      levels: { agility: META_UPGRADE_LEVEL_MAX - 1 },
    });
    const ok = applyPurchase(atMaxMinusOne, "agility");
    expect(ok.outcome).toBe("ok");
    expect(ok.doc.metaUpgrades.levels.agility).toBe(META_UPGRADE_LEVEL_MAX);
    const next = applyPurchase(ok.doc, "agility");
    expect(next.outcome).toBe("maxed");
    expect(next.doc).toBe(ok.doc);
  });
});

describe("applyPurchase — the maxed refusal, both directions and order", () => {
  it("at the cap with plentiful Essence: maxed, input returned, no cost computed (05 :643)", () => {
    const profile = makeProfile({
      balance: 100_000,
      levels: { vitality: META_UPGRADE_LEVEL_MAX },
    });
    const before = clone(profile);
    const outcome = applyPurchase(profile, "vitality");
    expect(outcome.outcome).toBe("maxed");
    expect(outcome.cost).toBeNull(); // MAX branch returns BEFORE cost (05 :643 before :644)
    expect(outcome.doc).toBe(profile);
    expect(profile).toEqual(before);
  });

  it("at the cap AND broke: still 'maxed', never 'insufficient' — the doc's check order (05 :639)", () => {
    const profile = makeProfile({ balance: 0, levels: { recovery: META_UPGRADE_LEVEL_MAX } });
    expect(applyPurchase(profile, "recovery").outcome).toBe("maxed");
  });

  it("the level just BELOW the cap with the same big balance buys (the guard rejects only the cap)", () => {
    const profile = makeProfile({
      balance: 100_000,
      levels: { vitality: META_UPGRADE_LEVEL_MAX - 1 },
    });
    expect(applyPurchase(profile, "vitality").outcome).toBe("ok");
  });

  it("one upgrade maxed does not block the others (D2 levels are independent — 12:87)", () => {
    const profile = makeProfile({
      balance: 500,
      levels: { vitality: META_UPGRADE_LEVEL_MAX },
    });
    expect(applyPurchase(profile, "power").outcome).toBe("ok");
    expect(applyPurchase(profile, "vitality").outcome).toBe("maxed");
  });
});

describe("applyPurchase — purity", () => {
  it("the ok path never mutates its input (deep-equality against a pre-call clone)", () => {
    const profile = makeProfile({ balance: 500 });
    const before = clone(profile);
    const outcome = applyPurchase(profile, "power");
    expect(outcome.outcome).toBe("ok");
    expect(profile).toEqual(before);
    expect(outcome.doc).not.toBe(profile);
  });
});

describe("applyPurchase — no aliasing between input and output (mirrors settle.test.ts:194-203)", () => {
  it("writing through the OUTPUT's carried domains cannot reach the input", () => {
    const profile = makeProfile({
      balance: 1000,
      ownedCreatureIds: ["aquafin", "emberling"],
      statistics: { totalRuns: 7, totalKills: 100 },
      stages: { stage_01: { completed: true, firstCompletedAt: 1793000000000 } },
    });
    const before = clone(profile);
    const outcome = applyPurchase(profile, "vitality");
    expect(outcome.outcome).toBe("ok"); // the arm under test

    // First: freshness must not LOSE data — every carried domain is present
    // with the input's values (the ok arm changes only D1 and one D2 level).
    expect(outcome.doc.statistics).toEqual(before.statistics);
    expect(outcome.doc.unlocks.ownedCreatureIds).toEqual(["aquafin", "emberling"]);
    expect(outcome.doc.progress.stages).toEqual(before.progress.stages);
    expect(outcome.doc.achievements).toEqual({});

    // Then write through EVERY carried sub-object — the paths a `...profile`
    // spread aliases. A fresh copy is only real if the write cannot land
    // behind it (AGENTS §6: assert the effect, not the construction).
    outcome.doc.metaUpgrades.levels.vitality = 42;
    outcome.doc.statistics.totalRuns = 999;
    outcome.doc.unlocks.ownedCreatureIds.push("thornback");
    outcome.doc.progress.stages.some_stage = { completed: true };
    (outcome.doc.achievements as Record<string, unknown>).a_first = true;

    // …and the input never moved.
    expect(profile).toEqual(before);
    expect(profile.unlocks.ownedCreatureIds).toEqual(["aquafin", "emberling"]);
    expect(profile.progress.stages).toEqual({
      stage_01: { completed: true, firstCompletedAt: 1793000000000 },
    });

    // Per-subobject DISTINCTNESS, so a shared reference cannot pass by luck on
    // a shallow comparison of the two documents.
    expect(outcome.doc.currency).not.toBe(profile.currency);
    expect(outcome.doc.metaUpgrades).not.toBe(profile.metaUpgrades);
    expect(outcome.doc.metaUpgrades.levels).not.toBe(profile.metaUpgrades.levels);
    expect(outcome.doc.statistics).not.toBe(profile.statistics);
    expect(outcome.doc.unlocks).not.toBe(profile.unlocks);
    expect(outcome.doc.unlocks.ownedCreatureIds).not.toBe(profile.unlocks.ownedCreatureIds);
    expect(outcome.doc.progress).not.toBe(profile.progress);
    expect(outcome.doc.progress.stages).not.toBe(profile.progress.stages);
    expect(outcome.doc.achievements).not.toBe(profile.achievements);
  });
});
