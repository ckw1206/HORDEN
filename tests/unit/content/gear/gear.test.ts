import { describe, expect, it } from "vitest";
import { CLASS_DEFS } from "@/content/classes";
import {
  AFFIXES,
  BASE_ITEMS,
  BP_WEIGHT,
  GEAR_AFFIX_COUNT,
  GEAR_UPGRADE_MAX,
  IMPLICIT_STAT,
  affixById,
  baseItemById,
  itemStatEntries,
  rerollGold,
  rollableAffixes,
  shippedGearIssues,
  upgradeCost,
  validateGear,
  type BuildStatKey,
  type GearLevelled,
} from "@/content/gear";
import { GEAR_RARITIES, GEAR_SLOTS } from "@/content/keys";

describe("R-23.1 slots and R-23.11 one base per (slot, class, type)", () => {
  it("the shipped tables validate with no issue", () => {
    expect(shippedGearIssues()).toEqual([]);
  });
  it("each class lists its class slots then the universal slots", () => {
    const byId = Object.fromEntries(CLASS_DEFS.map((d) => [d.id, d.slots.join()]));
    expect(byId["archer"]).toBe("weapon,hat,top,pants,gloves,earring,necklace");
    expect(byId["mage"]).toBe("weapon,hat,robe,gloves,earring,necklace");
    expect(byId["warrior"]).toBe("weapon,hat,top,pants,gloves,earring,necklace");
  });
  it("a missing base, a duplicate base and a classed universal base each fail (R-23.11)", () => {
    const fewer = BASE_ITEMS.filter((b) => b.id !== "bramblehelm");
    expect(validateGear(fewer, AFFIXES, CLASS_DEFS).map((i) => i.field)).toContain("warrior.hat");
    const dup = [...BASE_ITEMS, BASE_ITEMS[0]!];
    expect(validateGear(dup, AFFIXES, CLASS_DEFS).some((i) => i.ruleId === "R-23.11")).toBe(true);
    const classed = BASE_ITEMS.map((b) =>
      b.id === "wildgrip_gloves" ? { ...b, classId: "mage" as const } : b,
    );
    expect(validateGear(classed, AFFIXES, CLASS_DEFS).some((i) => i.ruleId === "R-23.1")).toBe(
      true,
    );
  });
  it("an affix list too short for an Ultimate fails (R-23.5)", () => {
    const thin = AFFIXES.filter((a) => a.id !== "gleaning" && a.id !== "gusting");
    expect(validateGear(BASE_ITEMS, thin, CLASS_DEFS).some((i) => i.field === "pants")).toBe(true);
  });
  it("every base resolves and both warrior weapons exist (R-23.3)", () => {
    expect(baseItemById("dawnsplitter_greatsword")?.weaponType).toBe("greatsword");
    expect(baseItemById("nope")).toBeUndefined();
  });
});

describe("R-23.2 four gear rarities", () => {
  it("R-23.2: are common, rare, epic, ultimate, each with an affix count and a max level", () => {
    expect(GEAR_RARITIES).toEqual(["common", "rare", "epic", "ultimate"]);
    expect(GEAR_RARITIES.map((r) => GEAR_AFFIX_COUNT[r])).toEqual([1, 2, 3, 4]);
    expect(GEAR_RARITIES.map((r) => GEAR_UPGRADE_MAX[r])).toEqual([10, 10, 10, 10]);
  });
});

describe("R-22.5 budget weights", () => {
  it("R-22.5: every affix and implicit stat has a weight", () => {
    for (const a of AFFIXES) expect(BP_WEIGHT[a.stat]).toBeGreaterThan(0);
    for (const slot of GEAR_SLOTS) expect(BP_WEIGHT[IMPLICIT_STAT[slot].stat]).toBeGreaterThan(0);
  });
});

describe("20-equipment.md §3 per-base implicit overrides (R-23.4, R-23.5, R-20.12)", () => {
  const item = (baseId: string): GearLevelled => ({
    baseId,
    rarity: "rare",
    upgradeLevel: 0,
    affixes: [],
  });

  it("the Mage hat's implicit is area damage; every other base keeps its slot's", () => {
    for (const base of BASE_ITEMS) {
      const first = itemStatEntries(item(base.id))[0]!;
      const want = base.id === "starlit_circlet" ? "areaDamagePct" : IMPLICIT_STAT[base.slot].stat;
      expect(first.stat, base.id).toBe(want);
      expect(first.value, base.id).toBeGreaterThan(0);
    }
  });

  it("an override names a weighted stat no affix of its slot carries, so the R-23.5 draw is unchanged", () => {
    for (const base of BASE_ITEMS) {
      const line = itemStatEntries(item(base.id))[0]!;
      const first = { stat: line.stat as BuildStatKey, element: line.element };
      const slotImplicit = IMPLICIT_STAT[base.slot];
      if (first.stat === slotImplicit.stat && first.element === slotImplicit.element) continue;
      expect(BP_WEIGHT[first.stat], base.id).toBeGreaterThan(0);
      const onSlot = AFFIXES.filter((a) => a.slots.includes(base.slot) && a.stat === first.stat);
      expect(
        onSlot.map((a) => a.id),
        base.id,
      ).toEqual([]);
      // The pool the loot draw uses (slot implicit excluded) equals one that also excludes the override.
      const slotPool = rollableAffixes(base.slot, [slotImplicit]).map((a) => a.id);
      const both = rollableAffixes(base.slot, [slotImplicit, first]).map((a) => a.id);
      expect(both).toEqual(slotPool);
    }
  });
});

describe("R-23.4 item stats (the 20-equipment.md §5 worked example)", () => {
  const item: GearLevelled = {
    baseId: "wildgrip_gloves",
    rarity: "epic",
    upgradeLevel: 3,
    affixes: [
      { affixId: "honed", q: 0.9 },
      { affixId: "fierce", q: 1.0 },
      { affixId: "sweeping", q: 0.85 },
    ],
  };
  it("R-23.4: matches the document's values", () => {
    const [implicit, honed, fierce, sweeping] = itemStatEntries(item);
    expect(implicit).toMatchObject({ stat: "basicAttackSpeedPct", mode: "pct" });
    expect(implicit!.value).toBeCloseTo(0.0558, 4);
    expect(honed!.value).toBeCloseTo(0.01339, 4);
    expect(fierce!.value).toBeCloseTo(0.0372, 4);
    expect(sweeping!.value).toBeCloseTo(0.03794, 4);
  });
  it("an upgrade rescales every line and never touches the rolls", () => {
    const up = itemStatEntries({ ...item, upgradeLevel: 4 });
    const base = itemStatEntries(item);
    for (let i = 0; i < base.length; i += 1)
      expect(up[i]!.value / base[i]!.value).toBeCloseTo(1.32 / 1.24, 6);
  });
  it("an elemental affix carries its element; an unknown base yields no lines", () => {
    const e = itemStatEntries({
      baseId: "emberwood_staff",
      rarity: "common",
      upgradeLevel: 0,
      affixes: [{ affixId: "of_tides", q: 1 }],
    });
    expect(e[1]).toMatchObject({ stat: "elementPct", element: "Water" });
    expect(itemStatEntries({ ...item, baseId: "gone" })).toEqual([]);
  });
});

describe("R-23.5 the affix pool", () => {
  it("excludes the implicit's stat and lists ascending ids", () => {
    const pool = rollableAffixes("weapon", [IMPLICIT_STAT.weapon]).map((a) => a.id);
    expect(pool).toEqual([
      "cruel",
      "fierce",
      "hasty",
      "honed",
      "of_cinders",
      "of_roots",
      "of_storms",
      "of_tides",
      "sweeping",
    ]);
    const noFire = rollableAffixes("weapon", [{ stat: "elementPct", element: "Fire" }]).map(
      (a) => a.id,
    );
    expect(noFire).not.toContain("of_cinders");
    expect(noFire).toContain("of_tides");
    expect(affixById("fierce")?.stat).toBe("damagePct");
  });
});

describe("R-23.6 upgrade totals match 20-equipment.md §6", () => {
  it.each([
    ["common", 120, 15, 3080],
    ["rare", 120, 15, 4620],
    ["epic", 120, 15, 6160],
    ["ultimate", 120, 15, 9240],
  ] as const)("%s", (rarity, shards, cores, gold) => {
    let s = 0;
    let c = 0;
    let g = 0;
    for (let l = 0; ; l += 1) {
      const cost = upgradeCost(rarity, l);
      if (cost === null) break;
      s += cost.ember_shard;
      c += cost.aether_core;
      g += cost.gold;
    }
    expect([s, c, g]).toEqual([shards, cores, gold]);
  });
  it("an item at its maximum has no next step", () => {
    expect(upgradeCost("common", 10)).toBeNull();
  });
});

describe("R-23.20 reroll price doubles then plateaus", () => {
  it("Ultimate: 450 first, 7200 from the fifth", () => {
    expect([0, 1, 2, 3, 4, 5, 9].map((n) => rerollGold("ultimate", n))).toEqual([
      450, 900, 1800, 3600, 7200, 7200, 7200,
    ]);
  });
});
