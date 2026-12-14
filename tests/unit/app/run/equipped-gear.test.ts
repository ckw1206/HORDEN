/**
 * `R-23.26` through the launch path: an equipped broken item read from the profile view by
 * `equippedGearFor` and folded by `foldBuild` adds no entry to the run's build (`R-23.15`).
 */
import { describe, expect, it } from "vitest";
import { equippedGearFor } from "@/app/run";
import type { GearItemView, InventoryReadModel } from "@/core/contracts";
import { foldBuild } from "@/sim/build";

function gloves(broken: boolean): GearItemView {
  return {
    uid: 4,
    baseId: "wildgrip_gloves",
    rarity: "epic",
    upgradeLevel: 6,
    awakening: 0,
    affixes: [{ affixId: "fierce", q: 1.0 }],
    rerolls: 0,
    broken,
    spent: { ember_shard: 0, aether_core: 0, gold: 0 },
  };
}

function inventory(item: GearItemView): InventoryReadModel {
  return {
    items: [item],
    equipped: { warrior: { gloves: item.uid } },
    emberShards: 0,
    aetherCores: 0,
    mendingSigils: 0,
    wardenSeals: 0,
    hardenedSeals: 0,
    glyphs: [],
    ink: 0,
    mastery: {},
  };
}

describe("R-23.26 a broken item on the run path", () => {
  it("R-23.26: an equipped broken item gives no buildEntries; the same item unbroken does", () => {
    const whole = foldBuild("warrior", equippedGearFor(inventory(gloves(false)), "warrior"), {});
    expect(whole.buildEntries.length).toBeGreaterThan(0);
    const items = equippedGearFor(inventory(gloves(true)), "warrior");
    expect(items).toHaveLength(1);
    expect(foldBuild("warrior", items, {}).buildEntries).toEqual([]);
  });
});
