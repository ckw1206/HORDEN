/**
 * The skill-tree camp operations (`12-save.md` §16.4): buying a point (R-22.13, R-22.14) and
 * reset (R-22.4) as pure functions over a `ProfileDoc`. Titles name the rule each test protects.
 */
import { describe, expect, it } from "vitest";
import {
  TREE_KEYSTONE_GATE,
  TREE_PASSIVE_MAX_RANK,
  TREE_POINTS_MAX,
  nodeCost,
  pointsHeld,
  treeByClass,
} from "@/content/skill-trees";
import { defaultProfile } from "@/services/save/defaults";
import { applyPurchase } from "@/services/save/meta";
import { allocateTreeNode, resetSkillTree } from "@/services/save/skill-tree";
import type { ProfileDoc } from "@/services/save/types";
import { clone, deepFreeze } from "../service/env";

const T1 = "archer_quickdraw_t1";
const T2 = "archer_quickdraw_t2";
const SIG = "archer_quickdraw_sig";
const A1 = "archer_quickdraw_a1";
const KEY = "hair_trigger";
const B1 = "archer_quickdraw_b1";
/** Points bought in order to rank 4 of `T1`: rank 3 at 8 points in the direction, rank 4 at 14. */
const TO_RANK_4 = [
  T1,
  T1,
  T2,
  T2,
  SIG,
  A1,
  A1,
  B1, // 8 points
  T1, // rank 3
  A1,
  B1,
  "archer_quickdraw_a2",
  "archer_quickdraw_a3",
  "archer_quickdraw_a3", // 14 points
  T1, // rank 4
];

function withEssence(essence: number): ProfileDoc {
  const base = defaultProfile();
  return { ...base, currency: { ...base.currency, essenceBalance: essence } };
}

/** Buy one point of each id in order, throwing on a refusal. */
function buy(profile: ProfileDoc, classId: string, ...ids: string[]): ProfileDoc {
  let doc = profile;
  for (const id of ids) {
    const out = allocateTreeNode(doc, classId, id);
    if (!out.ok) throw new Error(`buy ${id}: ${out.reason}`);
    doc = out.doc;
  }
  return doc;
}

describe("a Laboratory purchase keeps the allocated trees (R-22.13)", () => {
  it("R-22.13: applyPurchase carries every class's ranks and Essence spent through", () => {
    const input = withEssence(1000);
    input.skillTrees.byClass.mage = { allocated: { mage_ward_t1: 1 }, essenceSpent: 30 };
    const result = applyPurchase(input, "vitality");
    expect(result.outcome).toBe("ok");
    expect(result.doc.skillTrees.byClass.mage).toEqual({
      allocated: { mage_ward_t1: 1 },
      essenceSpent: 30,
    });
    expect(result.doc.skillTrees).not.toBe(input.skillTrees);
  });
});

describe("R-22.14 a point costs 30 + 10n times its kind multiplier, a rank counting as a point", () => {
  it("three points in a row (two nodes, a rank-up between) cost 30, 40, 50", () => {
    let doc = withEssence(1000);
    const paid: number[] = [];
    for (const id of [T1, T1, T2]) {
      const before = doc.currency.essenceBalance;
      const out = allocateTreeNode(doc, "archer", id);
      expect(out.ok).toBe(true);
      if (!out.ok) return;
      paid.push(before - out.doc.currency.essenceBalance);
      doc = out.doc;
    }
    expect(paid).toEqual([30, 40, 50]);
    expect(doc.skillTrees.byClass.archer.allocated).toEqual({ [T1]: 2, [T2]: 1 });
    expect(doc.skillTrees.byClass.archer.essenceSpent).toBe(120);
    expect(doc.currency.essenceBalance).toBe(880);
  });

  it("a skill after four points costs nodeCost('skill', 4), more than a passive's 70", () => {
    const doc = buy(withEssence(1000), "archer", T1, T1, T2, T2);
    const out = allocateTreeNode(doc, "archer", SIG);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    const price = nodeCost("skill", 4);
    expect(price).toBeGreaterThan(70);
    expect(doc.currency.essenceBalance - out.doc.currency.essenceBalance).toBe(price);
    expect(out.doc.skillTrees.byClass.archer.essenceSpent).toBe(30 + 40 + 50 + 60 + price);
  });

  it("allocated keys stay sorted ascending whatever the purchase order, and the start node is never stored", () => {
    const doc = buy(withEssence(1000), "archer", T1, T2);
    expect(Object.keys(doc.skillTrees.byClass.archer.allocated)).toEqual([T1, T2]);
    const other = buy(withEssence(1000), "archer", "archer_skysquall_t1", T1);
    expect(Object.keys(other.skillTrees.byClass.archer.allocated)).toEqual([
      T1,
      "archer_skysquall_t1",
    ]);
    expect(other.skillTrees.byClass.archer.allocated).not.toHaveProperty("archer_start");
  });

  it("only the chosen class's tree changes; the other classes and every other domain are equal", () => {
    const base = withEssence(1000);
    const out = allocateTreeNode(base, "archer", T1);
    if (!out.ok) throw new Error(out.reason);
    expect(out.doc.skillTrees.byClass.mage).toEqual(base.skillTrees.byClass.mage);
    expect(out.doc.skillTrees.byClass.warrior).toEqual(base.skillTrees.byClass.warrior);
    expect(out.doc.inventory).toEqual(base.inventory);
    expect(out.doc.currency.goldBalance).toBe(base.currency.goldBalance);
    expect(out.doc.metaUpgrades).toEqual(base.metaUpgrades);
  });
});

describe("R-22.13 refusals change nothing", () => {
  it("INSUFFICIENT_ESSENCE at balance 29 for a 30 price; exactly 30 succeeds (strict <)", () => {
    expect(allocateTreeNode(withEssence(29), "archer", T1)).toEqual({
      ok: false,
      reason: "INSUFFICIENT_ESSENCE",
    });
    const out = allocateTreeNode(withEssence(30), "archer", T1);
    expect(out.ok && out.doc.currency.essenceBalance).toBe(0);
  });

  it("NOT_LINKED for a node whose neighbours are not held", () => {
    expect(allocateTreeNode(withEssence(1000), "archer", T2)).toEqual({
      ok: false,
      reason: "NOT_LINKED",
    });
  });

  it("MAX_RANK for a passive at rank TREE_PASSIVE_MAX_RANK", () => {
    const doc = buy(withEssence(100_000), "archer", ...TO_RANK_4);
    expect(doc.skillTrees.byClass.archer.allocated[T1]).toBe(TREE_PASSIVE_MAX_RANK);
    expect(allocateTreeNode(doc, "archer", T1)).toEqual({ ok: false, reason: "MAX_RANK" });
  });

  it("R-22.21: RANK_GATE for rank 3 at 7 points in the direction, changing nothing", () => {
    const doc = buy(withEssence(100_000), "archer", T1, T1, T2, T2, SIG, A1, A1);
    const out = allocateTreeNode(doc, "archer", T1);
    expect(out).toEqual({ ok: false, reason: "RANK_GATE" });
    const opened = buy(doc, "archer", B1);
    const before = opened.currency.essenceBalance;
    const bought = allocateTreeNode(opened, "archer", T1);
    expect(bought.ok && before - bought.doc.currency.essenceBalance).toBe(
      nodeCost("passive", 8, 3),
    );
  });

  it("KEYSTONE_GATE for a linked keystone with fewer than TREE_KEYSTONE_GATE points in its direction", () => {
    // The shortest path to the keystone holds six points, two short of the gate.
    const doc = buy(
      withEssence(1_000_000),
      "archer",
      T1,
      T2,
      SIG,
      A1,
      "archer_quickdraw_a2",
      "archer_quickdraw_a3",
    );
    expect(pointsHeld(doc.skillTrees.byClass.archer.allocated)).toBe(TREE_KEYSTONE_GATE - 2);
    expect(allocateTreeNode(doc, "archer", KEY)).toEqual({ ok: false, reason: "KEYSTONE_GATE" });
  });

  it("the keystone opens once the direction holds the gate and a branch end is held", () => {
    const path = [T1, T1, T2, T2, SIG, A1, A1, "archer_quickdraw_a2", "archer_quickdraw_a3"];
    const doc = buy(withEssence(1_000_000), "archer", ...path);
    expect(pointsHeld(doc.skillTrees.byClass.archer.allocated)).toBe(9);
    const out = allocateTreeNode(doc, "archer", KEY);
    expect(out.ok).toBe(true);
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
    expect(allocateTreeNode(withEssence(1000), "druid", T1)).toEqual({
      ok: false,
      reason: "unknown-class",
    });
  });

  it("POINTS_MAX at TREE_POINTS_MAX points, whatever the balance", () => {
    // Buy rank-ups and neighbours breadth-first until the cap is held.
    const tree = treeByClass("archer")!;
    let doc = withEssence(10_000_000);
    const order: string[] = [];
    const seen = new Set<string>([tree.startNodeId]);
    const queue = [tree.startNodeId];
    for (let head = 0; head < queue.length; head++) {
      for (const link of tree.nodes.find((n) => n.id === queue[head])!.links) {
        const node = tree.nodes.find((n) => n.id === link)!;
        if (seen.has(link) || node.kind === "keystone") continue;
        seen.add(link);
        queue.push(link);
        for (let r = 0; r < node.maxRank; r++) order.push(link);
      }
    }
    for (const id of order) {
      if (pointsHeld(doc.skillTrees.byClass.archer.allocated) >= TREE_POINTS_MAX) break;
      const out = allocateTreeNode(doc, "archer", id);
      if (out.ok) doc = out.doc;
    }
    expect(pointsHeld(doc.skillTrees.byClass.archer.allocated)).toBe(TREE_POINTS_MAX);
    // A node the cap alone refuses: not at its max rank, and held or linked to a held node.
    const held = doc.skillTrees.byClass.archer.allocated;
    const rankOfId = (id: string): number => held[id] ?? 0;
    const open = order.find((id) => {
      const node = tree.nodes.find((n) => n.id === id)!;
      if (rankOfId(id) >= node.maxRank) return false;
      return rankOfId(id) > 0 || node.links.some((l) => l === tree.startNodeId || rankOfId(l) > 0);
    });
    expect(open).toBeDefined();
    expect(allocateTreeNode(doc, "archer", open!)).toEqual({ ok: false, reason: "POINTS_MAX" });
  });

  it("a refusal is never a throw and never changes the input document", () => {
    const base = deepFreeze(withEssence(5));
    const before = clone(base);
    expect(() => allocateTreeNode(base, "archer", T1)).not.toThrow();
    expect(base).toEqual(before);
  });
});

describe("R-22.4 reset clears the tree and refunds the class's spent Essence", () => {
  it("reset after three points returns respec's refund to the balance and zeroes the class", () => {
    const spent = buy(withEssence(1000), "archer", T1, T1, T2);
    const out = resetSkillTree(spent, "archer");
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.doc.skillTrees.byClass.archer).toEqual({ allocated: {}, essenceSpent: 0 });
    expect(out.doc.currency.essenceBalance).toBe(1000);
  });

  it("R-22.4, R-22.21: reset refunds rank 3 and rank 4 spend with the rest", () => {
    const doc = buy(withEssence(100_000), "archer", ...TO_RANK_4);
    // Rank 3 of T1 at 8 points (165), rank 3 of A1 at 9 (180) and rank 4 of T1 at 14 (340).
    expect(doc.skillTrees.byClass.archer.essenceSpent).toBe(1995);
    expect(doc.currency.essenceBalance).toBe(100_000 - 1995);
    const out = resetSkillTree(doc, "archer");
    if (!out.ok) throw new Error(out.reason);
    expect(out.doc.skillTrees.byClass.archer).toEqual({ allocated: {}, essenceSpent: 0 });
    expect(out.doc.currency.essenceBalance).toBe(100_000);
  });

  it("reset refuses nothing-to-reset on an empty tree and changes nothing", () => {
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

  it("reset touches only the named class: another class's ranks and spend stay", () => {
    const doc = buy(buy(withEssence(1000), "archer", T1), "mage", "mage_pyreheart_t1");
    const out = resetSkillTree(doc, "archer");
    if (!out.ok) throw new Error(out.reason);
    expect(out.doc.skillTrees.byClass.mage).toEqual(doc.skillTrees.byClass.mage);
    expect(out.doc.skillTrees.byClass.archer.allocated).toEqual({});
  });

  it("buy then reset then buy again pays the first-point price again (the n counter restarts)", () => {
    const again = buy(
      (resetSkillTree(buy(withEssence(1000), "archer", T1, T2), "archer") as { doc: ProfileDoc })
        .doc,
      "archer",
      T1,
    );
    expect(again.currency.essenceBalance).toBe(1000 - 30);
  });

  it("neither operation mutates a frozen input or aliases its output to it", () => {
    const base = deepFreeze(buy(withEssence(1000), "archer", T1));
    const before = clone(base);
    const a = allocateTreeNode(base, "archer", T2);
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
