/**
 * Upgrade risk in the camp operations (R-23.6, R-23.24–R-23.27; `12-save.md` §16.4): the
 * outcome draw, its seed, every outcome's effect on the item, payment in full, the broken
 * refusal and the Mending Sigil repair. Pure functions over a profile document.
 */
import { describe, expect, it } from "vitest";
import { splitmix64Next } from "@/core/rng";
import { MATERIAL_STACK_MAX, upgradeCost, upgradeOdds } from "@/content/gear";
import { defaultProfile } from "@/services/save/defaults";
import { repairItem, upgradeItem, upgradeOutcomeOf, upgradeRoll } from "@/services/save/inventory";
import type { UpgradeAttemptOutcome } from "@/core/contracts";
import type { ItemRecord, ProfileDoc } from "@/services/save/types";
import { validateInventoryDoc } from "@/services/save/validate";
import { clone, deepFreeze } from "../service/env";

function item(over: Partial<ItemRecord> = {}): ItemRecord {
  return {
    uid: 7,
    baseId: "wildgrip_gloves",
    rarity: "ultimate",
    upgradeLevel: 0,
    affixes: [{ affixId: "fierce", q: 0.9 }],
    spent: { ember_shard: 0, aether_core: 0, gold: 0 },
    rerolls: 0,
    attempts: 0,
    awakening: 0,
    broken: false,
    ...over,
  };
}

function profileWith(record: ItemRecord, sigils = 0): ProfileDoc {
  const base = defaultProfile();
  return {
    ...base,
    currency: { ...base.currency, goldBalance: 1_000_000 },
    inventory: {
      ...base.inventory,
      nextItemUid: record.uid + 1,
      items: [record],
      materials: { ember_shard: 9999, aether_core: 9999 },
      mendingSigils: sigils,
    },
  };
}

/** The first attempt count at which item `uid`'s attempt from `level` has `outcome`. */
function attemptsFor(uid: number, level: number, outcome: UpgradeAttemptOutcome): number {
  for (let attempts = 0; attempts < 100_000; attempts += 1) {
    if (upgradeOutcomeOf(level, upgradeRoll(uid, attempts)) === outcome) return attempts;
  }
  throw new Error(`no attempt count gives ${outcome} from +${level}`);
}

describe("R-23.25 the upgrade seed", () => {
  it("R-23.25: the roll is one SplitMix64 step from (uid × 2^20 + attempts) XOR 2^63, high 32 bits × 100 >> 32", () => {
    for (const [uid, attempts] of [
      [1, 0],
      [1, 1],
      [2, 0],
      [123456, 7],
    ] as const) {
      const seed = ((BigInt(uid) << 20n) + BigInt(attempts)) ^ (1n << 63n);
      const expected = Number(((splitmix64Next(seed).value >> 32n) * 100n) >> 32n);
      expect(upgradeRoll(uid, attempts)).toBe(expected);
    }
  });

  it("R-23.25: pinned rolls, so an engine or formula change is caught", () => {
    expect([
      upgradeRoll(1, 0),
      upgradeRoll(1, 1),
      upgradeRoll(2, 0),
      upgradeRoll(123456, 7),
    ]).toEqual(ROLL_PINS);
  });

  it("R-23.25: every roll is an integer in [0, 100), and the 2^63 XOR separates it from the reroll seed", () => {
    let differs = 0;
    for (let uid = 1; uid <= 200; uid += 1) {
      const roll = upgradeRoll(uid, 0);
      expect(Number.isInteger(roll) && roll >= 0 && roll < 100).toBe(true);
      const unsalted = Number(((splitmix64Next(BigInt(uid) << 20n).value >> 32n) * 100n) >> 32n);
      if (unsalted !== roll) differs += 1;
    }
    expect(differs).toBeGreaterThan(150);
  });
});

/** Rolls for (1, 0), (1, 1), (2, 0) and (123456, 7). */
const ROLL_PINS = [18, 59, 52, 41];

describe("R-23.24 the outcome distribution", () => {
  const N = 20_000;
  for (const level of [5, 6, 7, 8, 9]) {
    it(`R-23.24: the attempt from +${level} lands within 1.2 points of its table row over ${N} seeds`, () => {
      const counts: Record<UpgradeAttemptOutcome, number> = {
        success: 0,
        fail: 0,
        reset: 0,
        break: 0,
      };
      for (let i = 0; i < N; i += 1) {
        // Spread over uids and attempt counts, as real items are.
        counts[upgradeOutcomeOf(level, upgradeRoll(1 + (i % 2000), Math.floor(i / 2000)))] += 1;
      }
      const odds = upgradeOdds(level)!;
      const seen = [counts.success, counts.fail, counts.reset, counts.break].map(
        (n) => (100 * n) / N,
      );
      for (let k = 0; k < 4; k += 1) expect(Math.abs(seen[k]! - odds[k]!)).toBeLessThan(1.2);
    });
  }

  it("R-23.24: the walk is success, then fail, then reset, then break, on integer thresholds", () => {
    // +9: 35 / 40 / 16 / 9.
    expect([0, 34, 35, 74, 75, 90, 91, 99].map((roll) => upgradeOutcomeOf(9, roll))).toEqual([
      "success",
      "success",
      "fail",
      "fail",
      "reset",
      "reset",
      "break",
      "break",
    ]);
  });
});

describe("R-23.6 / R-23.24 one attempt", () => {
  it("R-23.24: +0..+4 always succeed, whatever the roll", () => {
    // An attempt count whose roll would break the item from +9.
    const a = attemptsFor(7, 9, "break");
    for (const level of [0, 1, 2, 3, 4]) {
      const r = upgradeItem(profileWith(item({ upgradeLevel: level, attempts: a })), 7);
      expect(r.ok && r.outcome).toBe("success");
      expect(r.ok && r.doc.inventory.items[0]!.upgradeLevel).toBe(level + 1);
    }
  });

  const cases: readonly [UpgradeAttemptOutcome, (before: ItemRecord, after: ItemRecord) => void][] =
    [
      [
        "success",
        (b, a) => expect([a.upgradeLevel, a.broken]).toEqual([b.upgradeLevel + 1, false]),
      ],
      ["fail", (b, a) => expect([a.upgradeLevel, a.broken]).toEqual([b.upgradeLevel, false])],
      ["reset", (_b, a) => expect([a.upgradeLevel, a.broken]).toEqual([0, false])],
      ["break", (b, a) => expect([a.upgradeLevel, a.broken]).toEqual([b.upgradeLevel, true])],
    ];
  for (const [outcome, check] of cases) {
    it(`R-23.24: ${outcome} from +7 is paid in full and counts one attempt`, () => {
      const before = item({ upgradeLevel: 7, attempts: attemptsFor(7, 7, outcome) });
      const doc = deepFreeze(profileWith(before));
      const r = upgradeItem(doc, 7);
      if (!r.ok) throw new Error(`refused: ${r.reason}`);
      expect(r.outcome).toBe(outcome);
      const after = r.doc.inventory.items[0]!;
      check(before, after);
      expect(after.attempts).toBe(before.attempts + 1);
      const cost = upgradeCost("ultimate", 7)!;
      expect(after.spent).toEqual({
        ember_shard: cost.ember_shard,
        aether_core: cost.aether_core,
        gold: Math.ceil(cost.gold),
      });
      expect(r.doc.currency.goldBalance).toBe(1_000_000 - Math.ceil(cost.gold));
      expect(r.doc.inventory.materials.ember_shard).toBe(9999 - cost.ember_shard);
    });
  }

  it("R-23.25: the same item and attempt count give the same result, after a reload too", () => {
    const doc = profileWith(item({ uid: 42, upgradeLevel: 8, attempts: 3 }));
    const first = upgradeItem(doc, 42);
    const again = upgradeItem(clone(doc), 42);
    expect(first).toEqual(again);
    // The next attempt is a fresh draw: over many items, consecutive attempts do not all agree.
    let changed = 0;
    for (let uid = 1; uid <= 50; uid += 1) {
      if (upgradeRoll(uid, 0) !== upgradeRoll(uid, 1)) changed += 1;
    }
    expect(changed).toBeGreaterThan(40);
  });

  it("R-23.26: a broken item cannot be upgraded; the refusal changes nothing", () => {
    const doc = deepFreeze(profileWith(item({ upgradeLevel: 8, broken: true }), 3));
    const before = JSON.stringify(doc);
    expect(upgradeItem(doc, 7)).toEqual({ ok: false, reason: "item-broken" });
    expect(JSON.stringify(doc)).toBe(before);
  });
});

describe("R-23.27 repair", () => {
  it("R-23.27: consumes one Mending Sigil and clears broken, keeping level and rolls", () => {
    const broken = item({ upgradeLevel: 8, broken: true, attempts: 11 });
    const r = repairItem(deepFreeze(profileWith(broken, 2)), 7);
    if (!r.ok) throw new Error(`refused: ${r.reason}`);
    expect(r.doc.inventory.mendingSigils).toBe(1);
    expect(r.doc.inventory.items[0]).toEqual({ ...broken, broken: false });
    expect(r.doc.currency.goldBalance).toBe(1_000_000);
  });

  it("R-23.27: refused with no sigil, and for an item that is not broken; nothing changes", () => {
    const noSigil = deepFreeze(profileWith(item({ broken: true }), 0));
    expect(repairItem(noSigil, 7)).toEqual({ ok: false, reason: "no-sigil" });
    const whole = deepFreeze(profileWith(item(), 5));
    expect(repairItem(whole, 7)).toEqual({ ok: false, reason: "not-broken" });
    expect(repairItem(whole, 99)).toEqual({ ok: false, reason: "no-such-item" });
  });

  it("R-23.27: a repaired item can be upgraded again", () => {
    const r = repairItem(profileWith(item({ upgradeLevel: 6, broken: true }), 1), 7);
    if (!r.ok) throw new Error("repair refused");
    expect(upgradeItem(r.doc, 7).ok).toBe(true);
  });
});

describe("12 §16.3 validation of the 1.7 fields", () => {
  it("a missing or wrong-typed attempts, broken or mendingSigils is repaired to its default", () => {
    const raw = clone(profileWith(item({ attempts: 4, broken: true }), 3).inventory) as unknown as {
      items: Record<string, unknown>[];
      mendingSigils: unknown;
    };
    const good = validateInventoryDoc(clone(raw));
    expect(good.status).toBe("ok");
    raw.items[0]!["broken"] = "yes";
    delete raw.items[0]!["attempts"];
    raw.mendingSigils = -2;
    const fixed = validateInventoryDoc(raw);
    if (fixed.status === "reject") throw new Error("rejected");
    expect(fixed.status).toBe("repaired");
    expect(fixed.value.items[0]).toMatchObject({ broken: false, attempts: 0 });
    expect(fixed.value.mendingSigils).toBe(0);
  });

  it("R-23.27: a mendingSigils count above MATERIAL_STACK_MAX is clamped to it, and the repair is logged", () => {
    const raw = clone(profileWith(item(), 0).inventory) as unknown as { mendingSigils: unknown };
    raw.mendingSigils = MATERIAL_STACK_MAX + 1;
    const fixed = validateInventoryDoc(raw);
    if (fixed.status !== "repaired") throw new Error(`expected a repair, got ${fixed.status}`);
    expect(fixed.value.mendingSigils).toBe(MATERIAL_STACK_MAX);
    expect(fixed.repairs).toContainEqual(
      expect.objectContaining({
        path: "inventory.mendingSigils",
        action: "out-of-range-clamped",
        from: MATERIAL_STACK_MAX + 1,
        to: MATERIAL_STACK_MAX,
      }),
    );
  });
});
