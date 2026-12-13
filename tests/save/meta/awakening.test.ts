/**
 * Awakening in the camp operations (R-23.35; `12-save.md` §16.4): the level cap per star, the
 * awakening step and its refusals, the reset floor, the salvage refund and the validator's repair
 * of the 1.8 field. Pure functions over a profile document.
 */
import { describe, expect, it } from "vitest";
import {
  GEAR_AWAKEN_CAPS,
  awakenCost,
  levelCapOf,
  resetFloorOf,
  upgradeBudgetMult,
  upgradeCost,
  upgradeOdds,
} from "@/content/gear";
import { defaultProfile } from "@/services/save/defaults";
import {
  awakenItem,
  salvageItem,
  upgradeItem,
  upgradeOutcomeOf,
  upgradeRoll,
} from "@/services/save/inventory";
import type { ItemRecord, ProfileDoc } from "@/services/save/types";
import { validateInventoryDoc } from "@/services/save/validate";
import { expectedUpgradeGold } from "../../harness/upgrade-gold";
import { clone, deepFreeze } from "../service/env";

function item(over: Partial<ItemRecord> = {}): ItemRecord {
  return {
    uid: 7,
    baseId: "wildgrip_gloves",
    rarity: "ultimate",
    upgradeLevel: 10,
    affixes: [{ affixId: "fierce", q: 0.9 }],
    spent: { ember_shard: 0, aether_core: 0, gold: 0 },
    rerolls: 0,
    attempts: 0,
    awakening: 0,
    broken: false,
    ...over,
  };
}

function profileWith(record: ItemRecord, gold = 1_000_000): ProfileDoc {
  const base = defaultProfile();
  return {
    ...base,
    currency: { ...base.currency, goldBalance: gold },
    inventory: {
      ...base.inventory,
      nextItemUid: record.uid + 1,
      items: [record],
      materials: { ember_shard: 9999, aether_core: 9999 },
    },
  };
}

describe("R-23.35 the awakening ladder", () => {
  it("R-23.35: caps +10/+14/+18/+22, floors 0/+10/+14/+18, and the upgrade cost stops at each cap", () => {
    expect([0, 1, 2, 3].map(levelCapOf)).toEqual([10, 14, 18, 22]);
    expect([0, 1, 2, 3].map(resetFloorOf)).toEqual([0, 10, 14, 18]);
    expect(GEAR_AWAKEN_CAPS).toEqual([10, 14, 18, 22]);
    for (const stars of [0, 1, 2, 3]) {
      expect(upgradeCost("rare", levelCapOf(stars), stars)).toBeNull();
      expect(upgradeCost("rare", levelCapOf(stars) - 1, stars)).not.toBeNull();
    }
  });

  it("R-23.35: the awakening cost per star, gold times the rarity multiplier, none past ★3", () => {
    expect([0, 1, 2].map((s) => awakenCost("common", s))).toEqual([
      { ember_shard: 60, aether_core: 12, gold: 2500 },
      { ember_shard: 120, aether_core: 24, gold: 6000 },
      { ember_shard: 200, aether_core: 40, gold: 12000 },
    ]);
    expect(awakenCost("ultimate", 0)!.gold).toBe(7500);
    expect(awakenCost("rare", 3)).toBeNull();
  });

  it("R-23.35: every level up to +21 has an odds row and +22 has a budget multiplier", () => {
    for (let level = 5; level < 22; level += 1) expect(upgradeOdds(level)).not.toBeNull();
    expect(upgradeOdds(22)).toBeNull();
    expect(upgradeBudgetMult(22)).toBe(2.7);
  });

  it("R-23.35: maxing ★3 costs far more than +0 → +10, and each star's ladder costs more than the last", () => {
    const ladders = [0, 1, 2, 3].map((s) => expectedUpgradeGold("ultimate", s));
    for (let s = 1; s < 4; s += 1) expect(ladders[s]!).toBeGreaterThan(ladders[s - 1]! * 1.8);
    const total =
      ladders.reduce((a, b) => a + b, 0) +
      [0, 1, 2].reduce((a, s) => a + awakenCost("ultimate", s)!.gold, 0);
    expect(total / ladders[0]!).toBeGreaterThan(15);
  });
});

describe("R-23.35 awakenItem", () => {
  it("R-23.35: awakens a capped item, pays in full, adds the spend, keeps level and attempts", () => {
    const before = item({ attempts: 30 });
    const r = awakenItem(deepFreeze(profileWith(before)), 7);
    if (!r.ok) throw new Error(`refused: ${r.reason}`);
    expect(r.awakening).toBe(1);
    const after = r.doc.inventory.items[0]!;
    expect(after).toEqual({
      ...before,
      awakening: 1,
      spent: { ember_shard: 60, aether_core: 12, gold: 7500 },
    });
    expect(r.doc.currency.goldBalance).toBe(1_000_000 - 7500);
    expect(r.doc.inventory.materials).toEqual({ ember_shard: 9939, aether_core: 9987 });
    expect(upgradeItem(r.doc, 7).ok).toBe(true);
  });

  it("R-23.35: refused below the cap, when broken, at ★3, short of gold, or for no item; nothing changes", () => {
    const refusals: [ProfileDoc, string][] = [
      [profileWith(item({ upgradeLevel: 9 })), "not-at-cap"],
      [profileWith(item({ broken: true })), "item-broken"],
      [profileWith(item({ upgradeLevel: 22, awakening: 3 })), "max-awakening"],
      [profileWith(item(), 100), "insufficient"],
    ];
    for (const [doc, reason] of refusals) {
      const frozen = deepFreeze(doc);
      const text = JSON.stringify(frozen);
      expect(awakenItem(frozen, 7)).toMatchObject({ ok: false, reason });
      expect(JSON.stringify(frozen)).toBe(text);
    }
    expect(awakenItem(profileWith(item()), 99)).toEqual({ ok: false, reason: "no-such-item" });
    expect(upgradeItem(profileWith(item()), 7)).toMatchObject({ ok: false });
  });

  it("R-23.35: a reset at ★1 returns the item to +10, not +0", () => {
    let attempts = 0;
    while (upgradeOutcomeOf(12, upgradeRoll(7, attempts)) !== "reset") attempts += 1;
    const r = upgradeItem(profileWith(item({ upgradeLevel: 12, awakening: 1, attempts })), 7);
    expect(r.ok && r.outcome).toBe("reset");
    expect(r.ok && r.doc.inventory.items[0]!.upgradeLevel).toBe(10);
  });

  it("R-23.7, R-23.35: salvage refunds from the spend, awakening included", () => {
    const plain = salvageItem(profileWith(item()), 7);
    const awakened = awakenItem(profileWith(item()), 7);
    if (!plain.ok || !awakened.ok) throw new Error("refused");
    const after = salvageItem(awakened.doc, 7);
    if (!after.ok) throw new Error("refused");
    const plainRefund = plain.doc.inventory.materials.ember_shard - 9999;
    const awakenedRefund = after.doc.inventory.materials.ember_shard - (9999 - 60);
    expect(awakenedRefund).toBeGreaterThan(plainRefund);
  });
});

describe("12 §16.3 validation of the 1.8 field", () => {
  it("R-23.35: a missing or out-of-range awakening is repaired, and the level is clamped to its cap", () => {
    const raw = clone(
      profileWith(item({ upgradeLevel: 14, awakening: 1 })).inventory,
    ) as unknown as {
      items: Record<string, unknown>[];
    };
    expect(validateInventoryDoc(clone(raw)).status).toBe("ok");
    delete raw.items[0]!["awakening"];
    const fixed = validateInventoryDoc(raw);
    if (fixed.status === "reject") throw new Error("rejected");
    expect(fixed.status).toBe("repaired");
    expect(fixed.value.items[0]).toMatchObject({ awakening: 0, upgradeLevel: 10 });
    raw.items[0]!["awakening"] = 9;
    const clamped = validateInventoryDoc(raw);
    if (clamped.status === "reject") throw new Error("rejected");
    expect(clamped.value.items[0]!.awakening).toBe(3);
  });
});
