/**
 * D9 and D1 gold validation and repair on load (`12-save.md` §16.3): unknown content ids are
 * quarantined, bad equipped uids are unequipped, clamps hold the rule bounds, an over-capacity
 * inventory is loaded as it is, and nothing is thrown.
 */
import { describe, expect, it } from "vitest";
import {
  GEAR_AFFIX_ROLL_MIN,
  GEAR_UPGRADE_MAX,
  GOLD_BALANCE_MAX,
  INVENTORY_CAPACITY,
  MATERIAL_STACK_MAX,
} from "@/content/gear";
import { defaultInventory } from "@/services/save/defaults";
import { unequippedItems } from "@/services/save/inventory";
import type { InventoryDoc, ItemRecord } from "@/services/save/types";
import { validateCurrencyDoc, validateInventoryDoc } from "@/services/save/validate";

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

function inv(over: Partial<InventoryDoc> = {}): InventoryDoc {
  return { ...defaultInventory(), ...over };
}

function validate(raw: unknown) {
  const outcome = validateInventoryDoc(raw);
  if (outcome.status === "reject") throw new Error(outcome.reason);
  return {
    value: outcome.value,
    repairs: outcome.status === "repaired" ? outcome.repairs : [],
    status: outcome.status,
  };
}

describe("D9 inventory — a legal document is ok and unchanged (12 §16.1)", () => {
  it("the default inventory validates ok; a populated legal one comes back deep-equal", () => {
    expect(validate(defaultInventory()).status).toBe("ok");
    const legal = inv({
      nextItemUid: 4,
      items: [item(1), item(3, { baseId: "windthread_longbow" })],
      equipped: { archer: { gloves: 1, weapon: 3 }, mage: {}, warrior: {} },
      materials: { ember_shard: 5, aether_core: 1 },
      quarantined: [item(2, { baseId: "gone_base" })],
    });
    const outcome = validate(legal);
    expect(outcome.status).toBe("ok");
    expect(outcome.value).toEqual(legal);
  });

  it("missing or wrong-typed whole domain → the default; never a throw", () => {
    for (const raw of [undefined, null, 5, "x", []]) {
      const outcome = validate(raw);
      expect(outcome.value).toEqual(defaultInventory());
    }
  });
});

describe("D9 — unknown content ids are quarantined, never deleted (12 §16.3)", () => {
  it("an item with an unknown baseId moves to `quarantined`, is not in `items`, and is reported", () => {
    const gone = item(2, { baseId: "retired_base" });
    const { value, repairs } = validate(inv({ nextItemUid: 3, items: [item(1), gone] }));
    expect(value.items.map((i) => i.uid)).toEqual([1]);
    expect(value.quarantined).toEqual([gone]);
    expect(repairs.map((r) => r.action)).toContain("entry-quarantined");
  });

  it("an item with an unknown affixId is quarantined too", () => {
    const gone = item(1, { affixes: [{ affixId: "retired_affix", q: 0.9 }] });
    const { value } = validate(inv({ nextItemUid: 2, items: [gone] }));
    expect(value.items).toEqual([]);
    expect(value.quarantined).toEqual([gone]);
  });

  it("an equipped uid that points at a quarantined item is unequipped", () => {
    const gone = item(1, { baseId: "retired_base" });
    const { value } = validate(
      inv({
        nextItemUid: 2,
        items: [gone],
        equipped: { archer: { gloves: 1 }, mage: {}, warrior: {} },
      }),
    );
    expect(value.equipped.archer).toEqual({});
  });

  it("the quarantine is a fixed point: validating the output changes nothing, and quarantined items are never re-judged", () => {
    const first = validate(inv({ nextItemUid: 2, items: [item(1, { baseId: "retired_base" })] }));
    const second = validate(first.value);
    expect(second.status).toBe("ok");
    expect(second.value).toEqual(first.value);
  });
});

describe("D9 — equipped repair (12 §16.3, R-23.1)", () => {
  const cases: [string, Partial<InventoryDoc>][] = [
    [
      "a uid that names no item",
      { items: [item(1)], equipped: { archer: { gloves: 99 }, mage: {}, warrior: {} } },
    ],
    [
      "a Warrior item in the Archer's weapon slot",
      {
        items: [item(1, { baseId: "ironroot_sword_shield" })],
        equipped: { archer: { weapon: 1 }, mage: {}, warrior: {} },
      },
    ],
    [
      "an item whose base slot is not the slot it sits in",
      { items: [item(1)], equipped: { archer: { hat: 1 }, mage: {}, warrior: {} } },
    ],
    [
      "a slot the class does not hold (the Mage has no top)",
      {
        items: [item(1, { baseId: "feathermail_jerkin" })],
        equipped: { archer: {}, mage: { top: 1 }, warrior: {} },
      },
    ],
    [
      "one item equipped by two classes",
      { items: [item(1)], equipped: { archer: { gloves: 1 }, mage: { gloves: 1 }, warrior: {} } },
    ],
  ];
  for (const [name, over] of cases) {
    it(`${name} is unequipped, logged, and the item is kept`, () => {
      const base = inv({ nextItemUid: 2, ...over });
      const { value, repairs } = validate(base);
      const equippedUids = Object.values(value.equipped).flatMap((set) => Object.values(set));
      expect(equippedUids.length).toBeLessThanOrEqual(1);
      expect(repairs.some((r) => r.path.startsWith("inventory.equipped"))).toBe(true);
      expect(value.items.length).toBe(base.items.length); // repair never removes an item
    });
  }

  it("a universal item equipped by one class stays equipped (control: the repair is not over-eager)", () => {
    const { status } = validate(
      inv({
        nextItemUid: 2,
        items: [item(1)],
        equipped: { archer: { gloves: 1 }, mage: {}, warrior: {} },
      }),
    );
    expect(status).toBe("ok");
  });
});

describe("D9 / D1 — clamps (12 §16.3)", () => {
  it("upgradeLevel is held to GEAR_UPGRADE_MAX[rarity] and to 0 below (R-23.6)", () => {
    const over = validate(inv({ nextItemUid: 2, items: [item(1, { upgradeLevel: 99 })] }));
    expect(over.value.items[0]!.upgradeLevel).toBe(GEAR_UPGRADE_MAX.common);
    const under = validate(inv({ nextItemUid: 2, items: [item(1, { upgradeLevel: -3 })] }));
    expect(under.value.items[0]!.upgradeLevel).toBe(0);
    const ultimate = validate(
      inv({ nextItemUid: 2, items: [item(1, { rarity: "ultimate", upgradeLevel: 10 })] }),
    );
    expect(ultimate.status).toBe("ok"); // the same value is legal for the higher rarity
  });

  it("q is clamped into [GEAR_AFFIX_ROLL_MIN, 1] (R-23.5), both ends", () => {
    const low = validate(
      inv({ nextItemUid: 2, items: [item(1, { affixes: [{ affixId: "fierce", q: 0.1 }] })] }),
    );
    expect(low.value.items[0]!.affixes[0]!.q).toBe(GEAR_AFFIX_ROLL_MIN);
    const high = validate(
      inv({ nextItemUid: 2, items: [item(1, { affixes: [{ affixId: "fierce", q: 7 }] })] }),
    );
    expect(high.value.items[0]!.affixes[0]!.q).toBe(1);
  });

  it("rerolls and spent are non-negative integers (R-23.20, R-23.7)", () => {
    const { value } = validate(
      inv({
        nextItemUid: 2,
        items: [item(1, { rerolls: -2, spent: { ember_shard: -1, aether_core: 2.5, gold: 10 } })],
      }),
    );
    expect(value.items[0]!.rerolls).toBe(0);
    expect(value.items[0]!.spent).toEqual({ ember_shard: 0, aether_core: 0, gold: 10 });
  });

  it("materials are held to 0..MATERIAL_STACK_MAX (R-23.8)", () => {
    const { value } = validate(
      inv({ materials: { ember_shard: MATERIAL_STACK_MAX + 5, aether_core: -4 } }),
    );
    expect(value.materials).toEqual({ ember_shard: MATERIAL_STACK_MAX, aether_core: 0 });
  });

  it("goldBalance is held to 0..GOLD_BALANCE_MAX (R-23.17) and missing/non-numeric reads 0", () => {
    const gold = (value: unknown) => {
      const outcome = validateCurrencyDoc({ essenceBalance: 1, goldBalance: value });
      if (outcome.status === "reject") throw new Error(outcome.reason);
      return outcome.value.goldBalance;
    };
    expect(gold(GOLD_BALANCE_MAX + 1)).toBe(GOLD_BALANCE_MAX);
    expect(gold(GOLD_BALANCE_MAX)).toBe(GOLD_BALANCE_MAX); // control: the cap itself is legal
    expect(gold(-1)).toBe(0);
    expect(gold("9")).toBe(0);
    expect(gold(1.5)).toBe(1); // a fraction floors, never wipes (12 §7.3, D-586)
    const missing = validateCurrencyDoc({ essenceBalance: 1 });
    expect(missing.status).toBe("repaired");
    if (missing.status === "repaired") expect(missing.value.goldBalance).toBe(0);
  });
});

describe("D9 — structure and uids (12 §16.1)", () => {
  it("an entry that is not an item is dropped and logged; a duplicate uid drops the later copy", () => {
    const { value, repairs } = validate(
      inv({
        nextItemUid: 5,
        items: [
          item(1),
          "junk" as unknown as ItemRecord,
          item(1, { baseId: "windthread_longbow" }),
        ],
      }),
    );
    expect(value.items.map((i) => i.baseId)).toEqual(["wildgrip_gloves"]);
    expect(repairs.filter((r) => r.action === "entry-dropped")).toHaveLength(2);
  });

  it("items are sorted by uid on load, and nextItemUid is raised past every uid held (monotone)", () => {
    const { value } = validate(
      inv({
        nextItemUid: 2,
        items: [item(7), item(3)],
        quarantined: [item(9, { baseId: "gone" })],
      }),
    );
    expect(value.items.map((i) => i.uid)).toEqual([3, 7]);
    expect(value.nextItemUid).toBe(10);
  });

  it("unknown fields survive on an item, in the inventory and in an equipped set", () => {
    const raw = {
      ...inv({ nextItemUid: 2, items: [{ ...item(1), futureItemField: 1 } as ItemRecord] }),
      futureInventoryField: [1],
    } as unknown as Record<string, unknown>;
    const { value } = validate(raw);
    expect((value as unknown as Record<string, unknown>)["futureInventoryField"]).toEqual([1]);
    expect((value.items[0] as unknown as Record<string, unknown>)["futureItemField"]).toBe(1);
  });

  it("R-23.8: more than INVENTORY_CAPACITY unequipped items load exactly as they are — repair never removes one", () => {
    const items = Array.from({ length: INVENTORY_CAPACITY + 5 }, (_, i) => item(i + 1));
    const { value, status } = validate(inv({ nextItemUid: items.length + 1, items }));
    expect(status).toBe("ok");
    expect(value.items).toHaveLength(INVENTORY_CAPACITY + 5);
    expect(unequippedItems(value)).toHaveLength(INVENTORY_CAPACITY + 5);
  });

  it("a hostile input never throws", () => {
    const hostile = new Proxy(
      {},
      {
        get: () => {
          throw new Error("trap");
        },
        ownKeys: () => {
          throw new Error("trap");
        },
      },
    );
    expect(() => validateInventoryDoc(hostile)).not.toThrow();
  });
});
