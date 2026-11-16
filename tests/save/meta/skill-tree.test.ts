/**
 * The skill-tree camp operations (`12-save.md` §16.4): allocation (R-22.2, R-22.3) and reset
 * (R-22.4) as pure functions over a `ProfileDoc`. Titles name the rule each test protects.
 */
import { describe, expect, it } from "vitest";
import { TREE_POINTS_MAX, nodeCost, treeByClass } from "@/content/skill-trees";
import { defaultProfile } from "@/services/save/defaults";
import { applyPurchase } from "@/services/save/meta";
import { allocateTreeNode, resetSkillTree } from "@/services/save/skill-tree";
import type { ProfileDoc } from "@/services/save/types";
import { clone, deepFreeze } from "../service/env";

const B1 = "archer_quickdraw_b1";
const B2 = "archer_quickdraw_b2";
const B3 = "archer_quickdraw_b3";
const L1 = "archer_quickdraw_l1";

function withEssence(essence: number): ProfileDoc {
  const base = defaultProfile();
  return { ...base, currency: { ...base.currency, essenceBalance: essence } };
}

function allocate(profile: ProfileDoc, classId: string, ...ids: string[]): ProfileDoc {
  let doc = profile;
  for (const id of ids) {
    const out = allocateTreeNode(doc, classId, id);
    if (!out.ok) throw new Error(`allocate ${id}: ${out.reason}`);
    doc = out.doc;
  }
  return doc;
}

describe("a Laboratory purchase keeps the allocated trees (R-22.2)", () => {
  it("R-22.2: applyPurchase carries every class's allocated nodes and Essence spent through", () => {
    const input = withEssence(1000);
    input.skillTrees.byClass.mage = { allocated: ["mage_ward_b1"], essenceSpent: 30 };
    const result = applyPurchase(input, "vitality");
    expect(result.outcome).toBe("ok");
    expect(result.doc.skillTrees.byClass.mage).toEqual({
      allocated: ["mage_ward_b1"],
      essenceSpent: 30,
    });
    expect(result.doc.skillTrees).not.toBe(input.skillTrees);
  });
});

describe("R-22.3 allocation prices the n-th node 30 + 10n times its kind multiplier", () => {
  it("three buds in a row cost 30, 40, 50 and the balance and essenceSpent move by exactly that", () => {
    let doc = withEssence(1000);
    const paid: number[] = [];
    for (const id of [B1, B2, B3]) {
      const before = doc.currency.essenceBalance;
      const out = allocateTreeNode(doc, "archer", id);
      expect(out.ok).toBe(true);
      if (!out.ok) return;
      paid.push(before - out.doc.currency.essenceBalance);
      doc = out.doc;
    }
    expect(paid).toEqual([30, 40, 50]);
    expect(doc.skillTrees.byClass.archer.essenceSpent).toBe(120);
    expect(doc.currency.essenceBalance).toBe(880);
  });

  it("a bloom after three buds costs nodeCost('bloom', 3) and that is more than a bud's 60", () => {
    const doc = allocate(withEssence(1000), "archer", B1, B2, B3);
    const out = allocateTreeNode(doc, "archer", L1);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    const price = nodeCost("bloom", 3);
    expect(price).toBeGreaterThan(60);
    expect(doc.currency.essenceBalance - out.doc.currency.essenceBalance).toBe(price);
    expect(out.doc.skillTrees.byClass.archer.essenceSpent).toBe(120 + price);
  });

  it("allocated stays sorted ascending whatever the purchase order, and the start node is never stored", () => {
    const doc = allocate(withEssence(1000), "archer", B1, B2, B3);
    expect(doc.skillTrees.byClass.archer.allocated).toEqual([B1, B2, B3]);
    const other = allocate(withEssence(1000), "archer", "archer_skysquall_b1", B1);
    expect(other.skillTrees.byClass.archer.allocated).toEqual([B1, "archer_skysquall_b1"]);
    expect(other.skillTrees.byClass.archer.allocated).not.toContain("archer_start");
  });

  it("only the chosen class's tree changes; the other classes and every other domain are equal", () => {
    const base = withEssence(1000);
    const out = allocateTreeNode(base, "archer", B1);
    if (!out.ok) throw new Error(out.reason);
    expect(out.doc.skillTrees.byClass.mage).toEqual(base.skillTrees.byClass.mage);
    expect(out.doc.skillTrees.byClass.warrior).toEqual(base.skillTrees.byClass.warrior);
    expect(out.doc.inventory).toEqual(base.inventory);
    expect(out.doc.currency.goldBalance).toBe(base.currency.goldBalance);
    expect(out.doc.metaUpgrades).toEqual(base.metaUpgrades);
  });
});

describe("R-22.2 allocation refusals change nothing", () => {
  it("INSUFFICIENT_ESSENCE at balance 29 for a 30 price; exactly 30 succeeds (strict <)", () => {
    expect(allocateTreeNode(withEssence(29), "archer", B1)).toEqual({
      ok: false,
      reason: "INSUFFICIENT_ESSENCE",
    });
    const out = allocateTreeNode(withEssence(30), "archer", B1);
    expect(out.ok && out.doc.currency.essenceBalance).toBe(0);
  });

  it("NOT_LINKED for a node whose neighbours are not allocated", () => {
    expect(allocateTreeNode(withEssence(1000), "archer", B2)).toEqual({
      ok: false,
      reason: "NOT_LINKED",
    });
  });

  it("ALREADY_ALLOCATED for a node the class holds", () => {
    const doc = allocate(withEssence(1000), "archer", B1);
    expect(allocateTreeNode(doc, "archer", B1)).toEqual({ ok: false, reason: "ALREADY_ALLOCATED" });
  });

  it("UNKNOWN_NODE for an unknown id, for another class's node and for the start node", () => {
    for (const id of ["nope", "mage_start", "archer_start", ""]) {
      expect(allocateTreeNode(withEssence(1000), "archer", id)).toEqual({
        ok: false,
        reason: "UNKNOWN_NODE",
      });
    }
  });

  it("unknown-class for a class with no tree", () => {
    expect(allocateTreeNode(withEssence(1000), "druid", B1)).toEqual({
      ok: false,
      reason: "unknown-class",
    });
  });

  it("POINTS_MAX at TREE_POINTS_MAX held nodes, whatever the balance", () => {
    const tree = treeByClass("archer")!;
    const held = new Set<string>([tree.startNodeId]);
    const queue = [tree.startNodeId];
    const order: string[] = [];
    for (let head = 0; head < queue.length; head++) {
      for (const link of tree.nodes.find((n) => n.id === queue[head])!.links) {
        if (!held.has(link)) {
          held.add(link);
          queue.push(link);
          order.push(link);
        }
      }
    }
    const base = withEssence(1_000_000);
    const full: ProfileDoc = {
      ...base,
      skillTrees: {
        byClass: {
          ...base.skillTrees.byClass,
          archer: { allocated: order.slice(0, TREE_POINTS_MAX).sort(), essenceSpent: 3480 },
        },
      },
    };
    expect(allocateTreeNode(full, "archer", order[TREE_POINTS_MAX]!)).toEqual({
      ok: false,
      reason: "POINTS_MAX",
    });
  });

  it("a refusal is never a throw and never changes the input document", () => {
    const base = deepFreeze(withEssence(5));
    const before = clone(base);
    expect(() => allocateTreeNode(base, "archer", B1)).not.toThrow();
    expect(base).toEqual(before);
  });
});

describe("R-22.4 reset clears the tree and refunds the class's spent Essence", () => {
  it("reset after three buds returns respec's refund to the balance and zeroes the class", () => {
    const spent = allocate(withEssence(1000), "archer", B1, B2, B3);
    const out = resetSkillTree(spent, "archer");
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.doc.skillTrees.byClass.archer).toEqual({ allocated: [], essenceSpent: 0 });
    expect(out.doc.currency.essenceBalance).toBe(1000);
  });

  it("reset refuses nothing-to-reset on an empty tree, even with stale essenceSpent, and changes nothing", () => {
    expect(resetSkillTree(withEssence(10), "archer")).toEqual({
      ok: false,
      reason: "nothing-to-reset",
    });
  });

  it("reset refuses unknown-class", () => {
    expect(resetSkillTree(withEssence(10), "druid")).toEqual({
      ok: false,
      reason: "unknown-class",
    });
  });

  it("reset touches only the named class: another class's nodes and spend stay", () => {
    const doc = allocate(
      allocate(withEssence(1000), "archer", B1),
      "mage",
      treeByClass("mage")!.nodes.find((n) => n.links.includes("mage_start"))!.id,
    );
    const out = resetSkillTree(doc, "archer");
    if (!out.ok) throw new Error(out.reason);
    expect(out.doc.skillTrees.byClass.mage).toEqual(doc.skillTrees.byClass.mage);
    expect(out.doc.skillTrees.byClass.archer.allocated).toEqual([]);
  });

  it("allocate then reset then allocate again pays the first-node price again (the n counter restarts)", () => {
    const again = allocate(
      (
        resetSkillTree(allocate(withEssence(1000), "archer", B1, B2), "archer") as {
          doc: ProfileDoc;
        }
      ).doc,
      "archer",
      B1,
    );
    expect(again.currency.essenceBalance).toBe(1000 - 30);
  });

  it("neither operation mutates a frozen input or aliases its output to it", () => {
    const base = deepFreeze(allocate(withEssence(1000), "archer", B1));
    const before = clone(base);
    const a = allocateTreeNode(base, "archer", B2);
    const r = resetSkillTree(base, "archer");
    expect(base).toEqual(before);
    if (!a.ok || !r.ok) throw new Error("both succeed");
    expect(a.doc.skillTrees).not.toBe(base.skillTrees);
    expect(a.doc.skillTrees.byClass.archer.allocated).not.toBe(
      base.skillTrees.byClass.archer.allocated,
    );
    expect(r.doc.currency).not.toBe(base.currency);
  });
});
