/**
 * The inventory domain's pure logic (`12-save.md` §16.4): the settle credit and the camp
 * operations. Titles name the rule each test protects (R-23.1, R-23.6, R-23.7, R-23.8, R-23.14,
 * R-23.17, R-23.20).
 */
import { describe, expect, it } from "vitest";
import type { RunLootLedger } from "@/core/contracts";
import {
  GEAR_AFFIX_ROLL_MIN,
  GEAR_SALVAGE_CORES,
  GEAR_SALVAGE_SHARDS,
  GEAR_UPGRADE_MAX,
  GOLD_BALANCE_MAX,
  INVENTORY_CAPACITY,
  MATERIAL_STACK_MAX,
  REROLL_SHARDS,
  SALVAGE_GOLD_REFUND_PCT,
  SALVAGE_UPGRADE_REFUND_PCT,
  affixById,
  baseItemById,
  rerollGold,
  upgradeCost,
} from "@/content/gear";
import { defaultProfile } from "@/services/save/defaults";
import {
  creditLoot,
  equipItem,
  lootReportHasNews,
  rerollAffix,
  salvageItem,
  salvageRefund,
  unequipSlot,
  unequippedItems,
  upgradeItem,
} from "@/services/save/inventory";
import { applySettle } from "@/services/save/settle";
import { validateInventoryDoc } from "@/services/save/validate";
import type { ItemRecord, ProfileDoc } from "@/services/save/types";
import { clone, deepFreeze, makeResult } from "../service/env";

function item(uid: number, over: Partial<ItemRecord> = {}): ItemRecord {
  return {
    uid,
    baseId: "wildgrip_gloves",
    rarity: "common",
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

function profileWith(
  items: ItemRecord[],
  over: {
    gold?: number;
    materials?: { ember_shard: number; aether_core: number };
    equipped?: ProfileDoc["inventory"]["equipped"];
  } = {},
): ProfileDoc {
  const base = defaultProfile();
  const next = items.reduce((max, i) => (i.uid >= max ? i.uid + 1 : max), 1);
  return {
    ...base,
    currency: { ...base.currency, goldBalance: over.gold ?? 0 },
    inventory: {
      ...base.inventory,
      nextItemUid: next,
      items,
      equipped: over.equipped ?? base.inventory.equipped,
      materials: over.materials ?? base.inventory.materials,
    },
  };
}

function ledger(over: Partial<RunLootLedger> = {}): RunLootLedger {
  return { items: [], emberShards: 0, aetherCores: 0, gold: 0, mendingSigils: 0, ...over };
}

function drop(
  baseId: string,
  rarity: ItemRecord["rarity"],
  affixes = [{ affixId: "fierce", q: 0.85 }],
) {
  return { baseId, rarity, affixes };
}

/* ------------------------------------------------------------------ *
 * R-23.14 — the settle credit                                         *
 * ------------------------------------------------------------------ */

describe("R-23.14 creditLoot — items, materials and gold join the profile", () => {
  it("R-23.14 appends ledger items in ledger order with fresh uids from nextItemUid, which advances monotonically", () => {
    const start = profileWith([item(4)]);
    const { doc, report } = creditLoot(
      start,
      ledger({
        items: [drop("windthread_longbow", "rare"), drop("wildgrip_gloves", "common")],
      }),
    );
    expect(doc.inventory.items.map((i) => i.uid)).toEqual([4, 5, 6]);
    expect(doc.inventory.items.map((i) => i.baseId)).toEqual([
      "wildgrip_gloves",
      "windthread_longbow",
      "wildgrip_gloves",
    ]);
    expect(doc.inventory.nextItemUid).toBe(7);
    expect(report.added.map((i) => i.uid)).toEqual([5, 6]);
    // a second credit continues the sequence: a uid is never reused
    const again = creditLoot(doc, ledger({ items: [drop("wildgrip_gloves", "epic")] }));
    expect(again.report.added[0]!.uid).toBe(7);
  });

  it("R-23.14 a credited item starts at level 0 with no spend and no rerolls, and keeps its drop rolls", () => {
    const { doc } = creditLoot(
      profileWith([]),
      ledger({ items: [drop("wildgrip_gloves", "rare", [{ affixId: "honed", q: 0.97 }])] }),
    );
    expect(doc.inventory.items[0]).toEqual({
      uid: 1,
      baseId: "wildgrip_gloves",
      rarity: "rare",
      upgradeLevel: 0,
      affixes: [{ affixId: "honed", q: 0.97 }],
      spent: { ember_shard: 0, aether_core: 0, gold: 0 },
      rerolls: 0,
      attempts: 0,
      awakening: 0,
      broken: false,
    });
  });

  it("R-23.14 adds the ledger's shards, cores and gold to the balances", () => {
    const start = profileWith([], { gold: 100, materials: { ember_shard: 10, aether_core: 1 } });
    const { doc, report } = creditLoot(start, ledger({ emberShards: 7, aetherCores: 2, gold: 55 }));
    expect(doc.inventory.materials).toEqual({ ember_shard: 17, aether_core: 3 });
    expect(doc.currency.goldBalance).toBe(155);
    expect(report.goldDiscarded).toBe(0);
    expect(report.materialsDiscarded).toEqual({ ember_shard: 0, aether_core: 0 });
  });

  it("R-23.14 an empty ledger changes nothing; the input is never mutated (frozen input does not throw)", () => {
    const start = deepFreeze(profileWith([item(1)], { gold: 9 }));
    const { doc, report } = creditLoot(start, ledger());
    expect(doc).toEqual(start);
    expect(doc.inventory).not.toBe(start.inventory);
    expect(report.added).toEqual([]);
    expect(report.salvaged).toEqual([]);
  });

  it("R-23.14 a non-finite or negative ledger count credits nothing rather than poisoning a balance", () => {
    const { doc } = creditLoot(
      profileWith([], { gold: 5 }),
      ledger({ emberShards: Number.NaN, aetherCores: -3, gold: Number.POSITIVE_INFINITY }),
    );
    expect(doc.currency.goldBalance).toBe(5);
    expect(doc.inventory.materials).toEqual({ ember_shard: 0, aether_core: 0 });
  });
});

describe("R-23.31 Mending Sigils bank into the inventory's own count", () => {
  const withSigils = (n: number): ProfileDoc => {
    const base = profileWith([]);
    return { ...base, inventory: { ...base.inventory, mendingSigils: n } };
  };

  it("R-23.31 adds the ledger's sigils to the count held, and leaves the materials alone", () => {
    const { doc, report } = creditLoot(withSigils(3), ledger({ mendingSigils: 2 }));
    expect(doc.inventory.mendingSigils).toBe(5);
    expect(doc.inventory.materials).toEqual({ ember_shard: 0, aether_core: 0 });
    expect(report.materialsDiscarded).toEqual({ ember_shard: 0, aether_core: 0 });
  });

  it("R-23.31, R-23.27 the count is clamped at MATERIAL_STACK_MAX", () => {
    const near = creditLoot(withSigils(MATERIAL_STACK_MAX - 1), ledger({ mendingSigils: 5 }));
    expect(near.doc.inventory.mendingSigils).toBe(MATERIAL_STACK_MAX);
    const full = creditLoot(withSigils(MATERIAL_STACK_MAX), ledger({ mendingSigils: 1 }));
    expect(full.doc.inventory.mendingSigils).toBe(MATERIAL_STACK_MAX);
  });

  it("R-23.31 a non-finite or negative sigil count credits nothing", () => {
    for (const bad of [Number.NaN, -2, Number.POSITIVE_INFINITY]) {
      expect(
        creditLoot(withSigils(4), ledger({ mendingSigils: bad })).doc.inventory.mendingSigils,
      ).toBe(4);
    }
  });
});

describe("R-23.8 / R-23.17 caps and discards", () => {
  it("R-23.8 a material count is capped at MATERIAL_STACK_MAX and the excess is reported discarded", () => {
    const start = profileWith([], {
      materials: { ember_shard: MATERIAL_STACK_MAX - 2, aether_core: MATERIAL_STACK_MAX },
    });
    const { doc, report } = creditLoot(start, ledger({ emberShards: 10, aetherCores: 4 }));
    expect(doc.inventory.materials).toEqual({
      ember_shard: MATERIAL_STACK_MAX,
      aether_core: MATERIAL_STACK_MAX,
    });
    expect(report.materialsDiscarded).toEqual({ ember_shard: 8, aether_core: 4 });
  });

  it("R-23.17 gold is capped at GOLD_BALANCE_MAX and the excess is reported discarded; exactly the cap is not a discard", () => {
    const nearCap = profileWith([], { gold: GOLD_BALANCE_MAX - 10 });
    const over = creditLoot(nearCap, ledger({ gold: 25 }));
    expect(over.doc.currency.goldBalance).toBe(GOLD_BALANCE_MAX);
    expect(over.report.goldDiscarded).toBe(15);
    const exact = creditLoot(nearCap, ledger({ gold: 10 }));
    expect(exact.doc.currency.goldBalance).toBe(GOLD_BALANCE_MAX);
    expect(exact.report.goldDiscarded).toBe(0);
  });

  it("R-23.17 gold rises only from pickups and salvage refunds: no camp operation but a salvage ever adds gold", () => {
    const gloves = item(1, {
      rarity: "epic",
      affixes: [
        { affixId: "honed", q: 0.9 },
        { affixId: "fierce", q: 0.9 },
        { affixId: "sweeping", q: 0.9 },
      ],
    });
    const start = profileWith([gloves, item(2)], {
      gold: 100_000,
      materials: { ember_shard: 500, aether_core: 50 },
    });
    const gold = (p: ProfileDoc) => p.currency.goldBalance;
    const afterEquip = equipItem(start, "archer", 1);
    const afterUpgrade = upgradeItem(start, 1);
    const afterReroll = rerollAffix(start, 1, 0);
    expect([afterEquip.ok, afterUpgrade.ok, afterReroll.ok]).toEqual([true, true, true]);
    if (afterEquip.ok) expect(gold(afterEquip.doc)).toBe(gold(start));
    if (afterUpgrade.ok) expect(gold(afterUpgrade.doc)).toBeLessThan(gold(start));
    if (afterReroll.ok) expect(gold(afterReroll.doc)).toBeLessThan(gold(start));
    // a credit with no gold pickups leaves it where it was
    expect(gold(creditLoot(start, ledger({ emberShards: 5 })).doc)).toBe(gold(start));
    // salvage returns gold only for gold that was spent
    const salvaged = salvageItem(start, 2);
    if (salvaged.ok) expect(gold(salvaged.doc)).toBe(gold(start));
  });
});

describe("R-23.8 overflow salvage at the settle", () => {
  function full(count: number, rarity: ItemRecord["rarity"] = "common"): ItemRecord[] {
    return Array.from({ length: count }, (_, i) => item(i + 1, { rarity }));
  }

  it("R-23.8 at exactly INVENTORY_CAPACITY unequipped items nothing is salvaged; one more salvages exactly one", () => {
    const atCap = profileWith(full(INVENTORY_CAPACITY - 1));
    const stays = creditLoot(atCap, ledger({ items: [drop("wildgrip_gloves", "common")] }));
    expect(stays.report.salvaged).toEqual([]);
    expect(unequippedItems(stays.doc.inventory)).toHaveLength(INVENTORY_CAPACITY);
    const over = creditLoot(
      atCap,
      ledger({ items: [drop("wildgrip_gloves", "common"), drop("wildgrip_gloves", "common")] }),
    );
    expect(over.report.salvaged).toHaveLength(1);
    expect(unequippedItems(over.doc.inventory)).toHaveLength(INVENTORY_CAPACITY);
  });

  it("R-23.8 the overflow takes the lowest rarity first, then the latest drop (highest uid) first", () => {
    const items = [
      ...full(INVENTORY_CAPACITY - 3), // uids 1..57, common
      item(100, { rarity: "rare" }),
      item(101, { rarity: "epic" }),
      item(102, { rarity: "ultimate" }),
    ];
    // two new commons (uids 103, 104) overflow the inventory by two
    const { doc, report } = creditLoot(
      profileWith(items),
      ledger({ items: [drop("wildgrip_gloves", "common"), drop("wildgrip_gloves", "common")] }),
    );
    expect(report.salvaged.map((s) => s.item.uid)).toEqual([104, 103]); // newest commons first
    expect(report.added.map((a) => a.uid)).toEqual([103, 104]); // added then salvaged: both are reported
    expect(doc.inventory.items.some((i) => i.uid === 102)).toBe(true); // the ultimate is never first
  });

  it("R-23.8 when only better items overflow, the lowest rarity among them goes first", () => {
    const items = [
      ...Array.from({ length: INVENTORY_CAPACITY }, (_, i) =>
        item(i + 1, { rarity: i % 2 === 0 ? "epic" : "rare" }),
      ),
    ];
    const { report } = creditLoot(
      profileWith(items),
      ledger({ items: [drop("wildgrip_gloves", "epic")] }),
    );
    expect(report.salvaged).toHaveLength(1);
    expect(report.salvaged[0]!.item.rarity).toBe("rare"); // rare < epic
    expect(report.salvaged[0]!.item.uid).toBe(INVENTORY_CAPACITY); // the latest rare (uid 60 is rare: index 59 is odd)
  });

  it("R-23.8 equipped items do not count and are never salvaged", () => {
    const equippedItem = item(900, { baseId: "windthread_longbow", rarity: "common" });
    const start = profileWith([equippedItem, ...full(INVENTORY_CAPACITY)], {
      equipped: { archer: { weapon: 900 }, mage: {}, warrior: {} },
    });
    expect(unequippedItems(start.inventory)).toHaveLength(INVENTORY_CAPACITY);
    const { doc, report } = creditLoot(start, ledger({ items: [drop("wildgrip_gloves", "rare")] }));
    expect(report.salvaged).toHaveLength(1);
    expect(report.salvaged[0]!.item.uid).not.toBe(900);
    expect(doc.inventory.items.some((i) => i.uid === 900)).toBe(true);
  });

  it("R-23.8 a loaded inventory over the cap is brought back under by the next credit, even with an empty ledger", () => {
    const start = profileWith(full(INVENTORY_CAPACITY + 4));
    const { doc, report } = creditLoot(start, ledger());
    expect(report.salvaged).toHaveLength(4);
    expect(unequippedItems(doc.inventory)).toHaveLength(INVENTORY_CAPACITY);
    expect(report.salvaged.map((s) => s.item.uid)).toEqual([64, 63, 62, 61]);
  });

  it("R-23.8 via R-23.7: a salvaged item returns its rarity's materials and its refunds, capped, with the discard reported", () => {
    const spent = { ember_shard: 20, aether_core: 3, gold: 101 };
    const worn = item(1, { rarity: "epic", upgradeLevel: 4, spent });
    const start = profileWith(
      [
        worn,
        ...Array.from({ length: INVENTORY_CAPACITY }, (_, i) =>
          item(i + 2, { rarity: "ultimate" }),
        ),
      ],
      {
        gold: GOLD_BALANCE_MAX - 5,
      },
    );
    const { doc, report } = creditLoot(start, ledger());
    expect(report.salvaged).toHaveLength(1);
    expect(report.salvaged[0]!.item.uid).toBe(1);
    const refund = report.salvaged[0]!.refund;
    expect(refund).toEqual(salvageRefund(worn));
    expect(doc.inventory.materials.ember_shard).toBe(refund.ember_shard);
    expect(doc.currency.goldBalance).toBe(GOLD_BALANCE_MAX);
    expect(report.goldDiscarded).toBe(refund.gold - 5);
  });
});

/* ------------------------------------------------------------------ *
 * R-23.14 — wired into the settle                                     *
 * ------------------------------------------------------------------ */

describe("R-23.14 applySettle credits the run's loot in the same fold as Essence", () => {
  const loot = ledger({
    items: [drop("windthread_longbow", "rare")],
    emberShards: 6,
    aetherCores: 1,
    gold: 40,
    mendingSigils: 2,
  });

  for (const outcome of ["victory", "failure", "abandoned"] as const) {
    it(`R-23.14 credits on a ${outcome} outcome (every outcome, including failure and abandonment)`, () => {
      const out = applySettle(defaultProfile(), {
        ...makeResult({ runSeed: 777, outcome: outcome as never }),
        loot,
      });
      expect(out.doc.inventory.items).toHaveLength(1);
      expect(out.doc.inventory.materials).toEqual({ ember_shard: 6, aether_core: 1 });
      expect(out.doc.currency.goldBalance).toBe(40);
      expect(out.doc.inventory.mendingSigils).toBe(2); // R-23.31: sigils bank on every outcome
      expect(out.loot?.added).toHaveLength(1);
      expect(out.event?.runId).toBe(777); // the same settle that banks Essence
    });
  }

  it("R-23.14 a payload with no loot field (a lab or fixture) credits nothing and reports no loot", () => {
    const withoutLoot: Record<string, unknown> = { ...makeResult({ runSeed: 778 }) };
    delete withoutLoot["loot"];
    const out = applySettle(defaultProfile(), withoutLoot as never);
    expect(out.doc.inventory).toEqual(defaultProfile().inventory);
    expect(out.doc.currency.goldBalance).toBe(0);
    expect(out.loot).toBeNull();
  });

  it("R-23.14 an empty ledger credits nothing and its report has no news for the results screen", () => {
    const out = applySettle(defaultProfile(), makeResult({ runSeed: 780 }));
    expect(out.doc.inventory).toEqual(defaultProfile().inventory);
    expect(out.loot).not.toBeNull();
    expect(lootReportHasNews(out.loot!)).toBe(false);
    const withItem = applySettle(defaultProfile(), { ...makeResult({ runSeed: 781 }), loot });
    expect(lootReportHasNews(withItem.loot!)).toBe(true);
  });

  it("R-23.14 a duplicate settle (same runSeed) credits nothing the second time", () => {
    const first = applySettle(defaultProfile(), { ...makeResult({ runSeed: 779 }), loot });
    const second = applySettle(first.doc, { ...makeResult({ runSeed: 779 }), loot });
    expect(second.doc).toBe(first.doc);
    expect(second.loot).toBeNull();
    expect(second.doc.inventory.items).toHaveLength(1);
  });
});

/* ------------------------------------------------------------------ *
 * R-23.1 — equip and unequip                                          *
 * ------------------------------------------------------------------ */

describe("R-23.1 equip and unequip", () => {
  const start = profileWith([
    item(1, { baseId: "windthread_longbow" }), // archer weapon
    item(2, { baseId: "ironroot_sword_shield" }), // warrior weapon
    item(3, { baseId: "wildgrip_gloves" }), // universal
    item(4, { baseId: "ashweave_robe" }), // mage robe
    item(5, { baseId: "feathermail_jerkin" }), // archer top
    item(6, { baseId: "windthread_longbow" }),
  ]);

  it("R-23.1 an item of the class goes into the slot its base names; the document changes only there", () => {
    const out = equipItem(start, "archer", 1);
    expect(out.ok && out.doc.inventory.equipped.archer).toEqual({ weapon: 1 });
    expect(start.inventory.equipped.archer).toEqual({}); // input untouched
  });

  it("R-23.1 a universal item may be equipped by any class", () => {
    for (const classId of ["archer", "mage", "warrior"]) {
      const out = equipItem(start, classId, 3);
      expect(out.ok, classId).toBe(true);
    }
  });

  it("R-23.1 another class's item is refused wrong-class, with no change", () => {
    expect(equipItem(start, "archer", 2)).toEqual({ ok: false, reason: "wrong-class" });
    expect(equipItem(start, "mage", 1)).toEqual({ ok: false, reason: "wrong-class" });
  });

  it("R-23.1 a slot the class does not hold is refused: the Mage has a robe and no top, the Archer a top and no robe", () => {
    expect(equipItem(start, "mage", 5)).toEqual({ ok: false, reason: "slot-not-held" });
    expect(equipItem(start, "archer", 4)).toEqual({ ok: false, reason: "slot-not-held" });
    expect(equipItem(start, "mage", 4).ok).toBe(true);
  });

  it("R-23.1 unknown class and unknown uid are refused", () => {
    expect(equipItem(start, "rogue", 1)).toEqual({ ok: false, reason: "unknown-class" });
    expect(equipItem(start, "archer", 99)).toEqual({ ok: false, reason: "no-such-item" });
  });

  it("R-23.1 one item per slot: equipping a second weapon returns the first to the inventory", () => {
    const first = equipItem(start, "archer", 1);
    if (!first.ok) throw new Error("setup");
    const second = equipItem(first.doc, "archer", 6);
    expect(second.ok && second.doc.inventory.equipped.archer).toEqual({ weapon: 6 });
    expect(second.ok && unequippedItems(second.doc.inventory).some((i) => i.uid === 1)).toBe(true);
  });

  it("R-23.1 each class has its own equipped set: the Archer's weapon does not touch the Mage's", () => {
    const first = equipItem(start, "archer", 1);
    if (!first.ok) throw new Error("setup");
    const mage = equipItem(first.doc, "mage", 3);
    expect(mage.ok && mage.doc.inventory.equipped).toEqual({
      archer: { weapon: 1 },
      mage: { gloves: 3 },
      warrior: {},
    });
  });

  it("R-23.1 an item equipped by one class is refused for another (equipped-elsewhere)", () => {
    const first = equipItem(start, "archer", 3);
    if (!first.ok) throw new Error("setup");
    expect(equipItem(first.doc, "mage", 3)).toEqual({ ok: false, reason: "equipped-elsewhere" });
  });

  it("R-23.1 unequip empties the slot; an empty slot is refused", () => {
    const first = equipItem(start, "archer", 1);
    if (!first.ok) throw new Error("setup");
    const out = unequipSlot(first.doc, "archer", "weapon");
    expect(out.ok && out.doc.inventory.equipped.archer).toEqual({});
    expect(unequipSlot(start, "archer", "weapon")).toEqual({ ok: false, reason: "empty-slot" });
  });

  it("R-23.8 unequipping into a full inventory is refused (inventory-full); one below the cap is allowed", () => {
    const fill = (count: number) =>
      Array.from({ length: count }, (_, i) => item(i + 10, { baseId: "wildgrip_gloves" }));
    const equippedWeapon = item(1, { baseId: "windthread_longbow" });
    const full = profileWith([equippedWeapon, ...fill(INVENTORY_CAPACITY)], {
      equipped: { archer: { weapon: 1 }, mage: {}, warrior: {} },
    });
    expect(unequipSlot(full, "archer", "weapon")).toEqual({ ok: false, reason: "inventory-full" });
    const room = profileWith([equippedWeapon, ...fill(INVENTORY_CAPACITY - 1)], {
      equipped: { archer: { weapon: 1 }, mage: {}, warrior: {} },
    });
    expect(unequipSlot(room, "archer", "weapon").ok).toBe(true);
  });
});

/* ------------------------------------------------------------------ *
 * R-23.6 — upgrade                                                    *
 * ------------------------------------------------------------------ */

describe("R-23.6 upgrade", () => {
  const rich = { ember_shard: 1000, aether_core: 100 };

  it("R-23.6 raises the level by one and spends exactly upgradeCost in shards, cores and gold, recording it in `spent`", () => {
    const start = profileWith([item(1, { rarity: "epic", upgradeLevel: 5 })], {
      gold: 10_000,
      materials: rich,
    });
    const cost = upgradeCost("epic", 5)!;
    const out = upgradeItem(start, 1);
    if (!out.ok) throw new Error("setup");
    expect(out.doc.inventory.items[0]!.upgradeLevel).toBe(6);
    expect(out.doc.inventory.materials).toEqual({
      ember_shard: rich.ember_shard - cost.ember_shard,
      aether_core: rich.aether_core - cost.aether_core,
    });
    expect(out.doc.currency.goldBalance).toBe(10_000 - cost.gold);
    expect(out.doc.inventory.items[0]!.spent).toEqual({
      ember_shard: cost.ember_shard,
      aether_core: cost.aether_core,
      gold: cost.gold,
    });
    expect(out.cost).toEqual(cost);
    expect(cost.aether_core).toBeGreaterThan(0); // control: level 5 → 6 is a core-priced step
  });

  it("R-23.6 `spent` accumulates across levels", () => {
    let doc = profileWith([item(1, { rarity: "ultimate" })], { gold: 100_000, materials: rich });
    let shards = 0;
    for (let level = 0; level < 3; level += 1) {
      shards += upgradeCost("ultimate", level)!.ember_shard;
      const out = upgradeItem(doc, 1);
      if (!out.ok) throw new Error("setup");
      doc = out.doc;
    }
    expect(doc.inventory.items[0]!.spent.ember_shard).toBe(shards);
    expect(doc.inventory.items[0]!.upgradeLevel).toBe(3);
  });

  it("R-23.6 fails with no change and names the shortfall when any one of shards, cores or gold is short", () => {
    const cost = upgradeCost("epic", 5)!;
    const base = { ember_shard: cost.ember_shard, aether_core: cost.aether_core };
    const items = [item(1, { rarity: "epic", upgradeLevel: 5 })];
    const goldShort = profileWith(items, { gold: cost.gold - 1, materials: base });
    const shardShort = profileWith(items, {
      gold: cost.gold,
      materials: { ...base, ember_shard: base.ember_shard - 1 },
    });
    const coreShort = profileWith(items, {
      gold: cost.gold,
      materials: { ...base, aether_core: base.aether_core - 1 },
    });
    expect(upgradeItem(goldShort, 1)).toEqual({
      ok: false,
      reason: "insufficient",
      shortfall: { ember_shard: 0, aether_core: 0, gold: 1 },
    });
    expect(upgradeItem(shardShort, 1)).toEqual({
      ok: false,
      reason: "insufficient",
      shortfall: { ember_shard: 1, aether_core: 0, gold: 0 },
    });
    expect(upgradeItem(coreShort, 1)).toEqual({
      ok: false,
      reason: "insufficient",
      shortfall: { ember_shard: 0, aether_core: 1, gold: 0 },
    });
    // control, the other direction: exactly enough succeeds and leaves exactly zero
    const exact = upgradeItem(profileWith(items, { gold: cost.gold, materials: base }), 1);
    expect(exact.ok && exact.doc.currency.goldBalance).toBe(0);
  });

  it("R-23.6 every rarity's gold price is whole, and an attempt charges it exactly (R-23.17: the balance is a whole number)", () => {
    for (const rarity of ["common", "rare", "epic", "ultimate"] as const) {
      for (let level = 0; level < GEAR_UPGRADE_MAX[rarity]; level += 1) {
        expect(Number.isInteger(upgradeCost(rarity, level)!.gold), `${rarity} +${level}`).toBe(
          true,
        );
      }
    }
    const price = upgradeCost("rare", 0)!.gold;
    const out = upgradeItem(
      profileWith([item(1, { rarity: "rare" })], { gold: 1000, materials: rich }),
      1,
    );
    if (!out.ok) throw new Error("setup");
    expect(out.cost.gold).toBe(price);
    expect(out.doc.currency.goldBalance).toBe(1000 - price);
  });

  it("R-23.6 stops at GEAR_UPGRADE_MAX[rarity] (max-level) with no change", () => {
    for (const rarity of ["common", "rare", "epic", "ultimate"] as const) {
      const start = profileWith([item(1, { rarity, upgradeLevel: GEAR_UPGRADE_MAX[rarity] })], {
        gold: 1e6,
        materials: rich,
      });
      expect(upgradeItem(start, 1)).toEqual({ ok: false, reason: "max-level" });
    }
    expect(upgradeItem(profileWith([]), 1)).toEqual({ ok: false, reason: "no-such-item" });
  });
});

/* ------------------------------------------------------------------ *
 * R-23.20 — reroll                                                    *
 * ------------------------------------------------------------------ */

/** An independent SplitMix64 stream seeded `uid × 2^20 + n` (R-23.20), written out so the test does not share code with the implementation. */
function referenceDraws(uid: number, n: number): () => number {
  const mask = (1n << 64n) - 1n;
  let state = BigInt(uid) * 2n ** 20n + BigInt(n);
  return () => {
    state = (state + 0x9e3779b97f4a7c15n) & mask;
    let z = state;
    z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & mask;
    z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & mask;
    z = (z ^ (z >> 31n)) & mask;
    return Number(z >> 11n) / 2 ** 53;
  };
}

describe("R-23.20 reroll", () => {
  const epicGloves = (rerolls = 0, uid = 7) =>
    item(uid, {
      rarity: "epic",
      rerolls,
      affixes: [
        { affixId: "honed", q: 0.9 },
        { affixId: "fierce", q: 0.95 },
        { affixId: "sweeping", q: 0.85 },
      ],
    });
  const funded = (it: ItemRecord) =>
    profileWith([it], { gold: 100_000, materials: { ember_shard: 500, aether_core: 0 } });

  it("R-23.20 the draws are SplitMix64(uid × 2^20 + n): the affix is a uniform draw over the candidates in ascending id, q = MIN + (1 − MIN) × u", () => {
    // candidates for gloves with honed + sweeping kept and the implicit excluded: fierce, heavy (ascending id)
    const out = rerollAffix(funded(epicGloves(0, 7)), 7, 1);
    if (!out.ok) throw new Error("setup");
    const draw = referenceDraws(7, 0);
    const candidates = ["fierce", "heavy"];
    const expectedId = candidates[Math.floor(draw() * candidates.length)]!;
    const expectedQ = GEAR_AFFIX_ROLL_MIN + (1 - GEAR_AFFIX_ROLL_MIN) * draw();
    expect(out.rolled.affixId).toBe(expectedId);
    expect(out.rolled.q).toBe(expectedQ);
    expect(out.doc.inventory.items[0]!.affixes[1]).toEqual({ affixId: expectedId, q: expectedQ });
  });

  it("R-23.20 over many uids the draw reaches both candidates and q stays within [GEAR_AFFIX_ROLL_MIN, 1)", () => {
    const seen = new Set<string>();
    for (let uid = 1; uid <= 40; uid += 1) {
      const out = rerollAffix(funded(epicGloves(0, uid)), uid, 1);
      if (!out.ok) throw new Error("setup");
      seen.add(out.rolled.affixId);
      expect(out.rolled.q).toBeGreaterThanOrEqual(GEAR_AFFIX_ROLL_MIN);
      expect(out.rolled.q).toBeLessThan(1);
    }
    expect([...seen].sort()).toEqual(["fierce", "heavy"]);
  });

  it("R-23.20 never rolls the implicit stat or another affix's stat (element-aware), over every uid tried", () => {
    // a weapon: implicit basicAttackDamagePct; the other affixes hold Fire and Water; an elementPct affix of ANOTHER element is allowed
    const weapon = item(1, {
      baseId: "windthread_longbow",
      rarity: "rare",
      affixes: [
        { affixId: "of_cinders", q: 0.9 },
        { affixId: "of_tides", q: 0.9 },
      ],
    });
    const seen = new Set<string>();
    for (let uid = 1; uid <= 200; uid += 1) {
      const out = rerollAffix(funded({ ...weapon, uid }), uid, 0);
      if (!out.ok) throw new Error("setup");
      seen.add(out.rolled.affixId);
    }
    expect(seen.has("of_tides")).toBe(false); // the other affix's own stat is excluded
    expect(seen.has("of_cinders")).toBe(true); // the replaced affix's stat is not
    expect(seen.has("of_storms")).toBe(true); // a different element of the same stat key is a different stat
    for (const id of seen) expect(affixById(id)!.slots).toContain("weapon");
  });

  it("R-23.20 a reroll's result is a pure function of uid and n: a reload (JSON round trip) cannot change it, nor can a different profile around it", () => {
    const start = funded(epicGloves(2, 13));
    const a = rerollAffix(start, 13, 0);
    const reloaded = rerollAffix(JSON.parse(JSON.stringify(start)) as ProfileDoc, 13, 0);
    const richer = rerollAffix(
      { ...start, currency: { ...start.currency, goldBalance: 99_999 } },
      13,
      0,
    );
    if (!a.ok || !reloaded.ok || !richer.ok) throw new Error("setup");
    expect(reloaded.rolled).toEqual(a.rolled);
    expect(richer.rolled).toEqual(a.rolled);
  });

  it("R-23.20 the count n feeds the seed: the same uid at a different n draws from a different stream", () => {
    const draws = [0, 1, 2, 3].map((n) => {
      const out = rerollAffix(funded(epicGloves(n, 5)), 5, 1);
      if (!out.ok) throw new Error("setup");
      return out.rolled.q;
    });
    expect(new Set(draws).size).toBeGreaterThan(1);
    expect(referenceDraws(5, 0)()).not.toBe(referenceDraws(5, 1)());
  });

  it("R-23.20 costs rerollGold(rarity, n) and REROLL_SHARDS, increments rerolls, adds the gold (not the shards) to spent, and touches only that affix", () => {
    const start = funded(epicGloves(3, 9));
    const out = rerollAffix(start, 9, 2);
    if (!out.ok) throw new Error("setup");
    const price = rerollGold("epic", 3);
    expect(out.cost).toEqual({ ember_shard: REROLL_SHARDS, aether_core: 0, gold: price });
    expect(out.doc.currency.goldBalance).toBe(100_000 - price);
    expect(out.doc.inventory.materials.ember_shard).toBe(500 - REROLL_SHARDS);
    const after = out.doc.inventory.items[0]!;
    expect(after.rerolls).toBe(4);
    expect(after.spent).toEqual({ ember_shard: 0, aether_core: 0, gold: price });
    expect(after.affixes[0]).toEqual({ affixId: "honed", q: 0.9 });
    expect(after.affixes[1]).toEqual({ affixId: "fierce", q: 0.95 });
    expect(out.replaced).toBe("sweeping");
  });

  it("R-23.20 the price doubles per reroll and stops doubling at the cap", () => {
    const prices = [0, 1, 2, 3, 4, 5, 9].map((n) => rerollGold("epic", n));
    expect(prices[1]).toBe(prices[0]! * 2);
    expect(prices[4]).toBe(prices[0]! * 16);
    expect(prices[5]).toBe(prices[4]); // capped
    expect(prices[6]).toBe(prices[4]);
  });

  it("R-23.20 fails with no change when gold or shards are short, and on a bad affix index; equipped items may be rerolled", () => {
    const it0 = epicGloves(0, 7);
    const price = rerollGold("epic", 0);
    const goldShort = profileWith([it0], {
      gold: price - 1,
      materials: { ember_shard: 50, aether_core: 0 },
    });
    expect(rerollAffix(goldShort, 7, 0)).toEqual({
      ok: false,
      reason: "insufficient",
      shortfall: { ember_shard: 0, aether_core: 0, gold: 1 },
    });
    const shardShort = profileWith([it0], {
      gold: price,
      materials: { ember_shard: REROLL_SHARDS - 1, aether_core: 0 },
    });
    const refused = rerollAffix(shardShort, 7, 0);
    expect(!refused.ok && refused.shortfall).toEqual({ ember_shard: 1, aether_core: 0, gold: 0 });
    expect(rerollAffix(funded(it0), 7, 3)).toEqual({ ok: false, reason: "bad-affix-index" });
    expect(rerollAffix(funded(it0), 7, -1)).toEqual({ ok: false, reason: "bad-affix-index" });
    expect(rerollAffix(funded(it0), 8, 0)).toEqual({ ok: false, reason: "no-such-item" });
    const equipped = equipItem(funded(it0), "archer", 7);
    if (!equipped.ok) throw new Error("setup");
    expect(rerollAffix(equipped.doc, 7, 0).ok).toBe(true);
  });
});

/* ------------------------------------------------------------------ *
 * R-23.7 — salvage                                                    *
 * ------------------------------------------------------------------ */

describe("R-23.7 salvage", () => {
  it("R-23.7 refunds the rarity's shards and cores, floor(pct × spent materials) and floor(pct × spent gold), and removes the item", () => {
    const spent = { ember_shard: 25, aether_core: 3, gold: 99 };
    const worn = item(1, { rarity: "ultimate", upgradeLevel: 6, spent });
    const start = profileWith([worn, item(2)], {
      gold: 10,
      materials: { ember_shard: 4, aether_core: 1 },
    });
    const out = salvageItem(start, 1);
    if (!out.ok) throw new Error("setup");
    const shards = GEAR_SALVAGE_SHARDS.ultimate + Math.floor(SALVAGE_UPGRADE_REFUND_PCT * 25);
    const cores = GEAR_SALVAGE_CORES.ultimate + Math.floor(SALVAGE_UPGRADE_REFUND_PCT * 3);
    const gold = Math.floor(SALVAGE_GOLD_REFUND_PCT * 99);
    expect(out.refund).toEqual({ ember_shard: shards, aether_core: cores, gold });
    expect(out.doc.inventory.materials).toEqual({
      ember_shard: 4 + shards,
      aether_core: 1 + cores,
    });
    expect(out.doc.currency.goldBalance).toBe(10 + gold);
    expect(out.doc.inventory.items.map((i) => i.uid)).toEqual([2]);
    expect(gold).toBe(24); // control: 25% of 99 rounds DOWN (24.75), not to nearest
  });

  it("R-23.7 refunds round down: an odd spend of 5 shards returns 2, never 3", () => {
    const out = salvageItem(
      profileWith([item(1, { spent: { ember_shard: 5, aether_core: 1, gold: 3 } })]),
      1,
    );
    if (!out.ok) throw new Error("setup");
    expect(out.refund).toEqual({
      ember_shard: GEAR_SALVAGE_SHARDS.common + 2,
      aether_core: GEAR_SALVAGE_CORES.common + 0,
      gold: 0,
    });
  });

  it("R-23.7 a fresh item returns only its rarity's base materials and no gold", () => {
    const out = salvageItem(profileWith([item(1, { rarity: "rare" })]), 1);
    expect(out.ok && out.refund).toEqual({
      ember_shard: GEAR_SALVAGE_SHARDS.rare,
      aether_core: GEAR_SALVAGE_CORES.rare,
      gold: 0,
    });
  });

  it("R-23.7 an equipped item is refused (item-equipped) and nothing changes; unequipped, it salvages", () => {
    const start = profileWith([item(1, { baseId: "windthread_longbow" })]);
    const equipped = equipItem(start, "archer", 1);
    if (!equipped.ok) throw new Error("setup");
    expect(salvageItem(equipped.doc, 1)).toEqual({ ok: false, reason: "item-equipped" });
    const unequipped = unequipSlot(equipped.doc, "archer", "weapon");
    if (!unequipped.ok) throw new Error("setup");
    expect(salvageItem(unequipped.doc, 1).ok).toBe(true);
    expect(salvageItem(start, 42)).toEqual({ ok: false, reason: "no-such-item" });
  });

  it("R-23.7 / R-23.8 / R-23.17 the refund is capped like any credit and the discard is reported", () => {
    const spent = { ember_shard: 0, aether_core: 0, gold: 400 };
    const start = profileWith([item(1, { rarity: "epic", spent })], {
      gold: GOLD_BALANCE_MAX - 30,
      materials: { ember_shard: MATERIAL_STACK_MAX - 1, aether_core: 0 },
    });
    const out = salvageItem(start, 1);
    if (!out.ok) throw new Error("setup");
    expect(out.doc.currency.goldBalance).toBe(GOLD_BALANCE_MAX);
    expect(out.goldDiscarded).toBe(Math.floor(SALVAGE_GOLD_REFUND_PCT * 400) - 30);
    expect(out.doc.inventory.materials.ember_shard).toBe(MATERIAL_STACK_MAX);
    expect(out.materialsDiscarded.ember_shard).toBe(GEAR_SALVAGE_SHARDS.epic - 1);
  });
});

describe("camp operations are pure (12 §16.4)", () => {
  it("no operation mutates its input document (frozen input), and a refusal returns the reason without a document", () => {
    const start = deepFreeze(
      profileWith([item(1, { baseId: "windthread_longbow", rarity: "epic" })], {
        gold: 5000,
        materials: { ember_shard: 100, aether_core: 10 },
      }),
    );
    const before = clone(start);
    expect(equipItem(start, "archer", 1).ok).toBe(true);
    expect(upgradeItem(start, 1).ok).toBe(true);
    expect(rerollAffix(start, 1, 0).ok).toBe(true);
    expect(salvageItem(start, 1).ok).toBe(true);
    expect(unequipSlot(start, "archer", "weapon").ok).toBe(false);
    expect(start).toEqual(before);
    const refused = equipItem(start, "mage", 1);
    expect(refused.ok).toBe(false);
    expect("doc" in refused).toBe(false);
  });

  it("every base used by these tests exists in content (the fixtures are real items)", () => {
    for (const id of [
      "windthread_longbow",
      "ironroot_sword_shield",
      "wildgrip_gloves",
      "ashweave_robe",
      "feathermail_jerkin",
    ]) {
      expect(baseItemById(id), id).toBeDefined();
    }
  });
});

describe("R-23.3 a saved axe loads as the sword and shield", () => {
  it("an item stored as ironroot_axe becomes ironroot_sword_shield in place, and an equipped one stays equipped", () => {
    const inv = defaultProfile().inventory;
    const legacy = {
      ...inv,
      items: [item(7, { baseId: "ironroot_axe" })],
      equipped: { ...inv.equipped, warrior: { weapon: 7 } },
    };
    const out = validateInventoryDoc(JSON.parse(JSON.stringify(legacy)));
    if (out.status === "reject") throw new Error(out.reason);
    expect(out.value.items.map((i) => i.baseId)).toEqual(["ironroot_sword_shield"]);
    expect(out.value.quarantined).toEqual([]);
    expect(out.value.equipped.warrior).toEqual({ weapon: 7 });
  });
});
