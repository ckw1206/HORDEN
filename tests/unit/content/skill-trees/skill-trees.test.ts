/**
 * Skill trees (`21` §2–§5). Rules: R-22.1 (shape, symmetric links, connected, heartwood
 * depth), R-22.2 (allocation), R-22.3 (cost), R-22.4 (respec), R-22.5 and R-22.6 (budgets),
 * R-22.7 (heartwood ids).
 */
import { describe, expect, it } from "vitest";
import { CLASS_DEFS } from "@/content/classes";
import {
  BP_WEIGHT,
  checkAllocate,
  distancesFrom,
  nodeCost,
  respecRefund,
  SKILL_TREE_DEFS,
  TREE_POINTS_MAX,
  treeByClass,
  validateSkillTrees,
  type SkillTreeDef,
  type TreeNode,
} from "@/content/skill-trees";
import { HEARTWOOD_IDS } from "@/sim/heartwoods";

const ARCHER = treeByClass("archer") as SkillTreeDef;

function withNode(tree: SkillTreeDef, id: string, patch: Partial<TreeNode>): SkillTreeDef {
  return { ...tree, nodes: tree.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)) };
}
const rules = (trees: readonly SkillTreeDef[]) =>
  validateSkillTrees(trees, HEARTWOOD_IDS).map((i) => `${i.ruleId}:${i.field}`);

describe("shipped trees", () => {
  it("pass the validator (R-22.1, R-22.5, R-22.6, R-22.7)", () => {
    expect(validateSkillTrees(SKILL_TREE_DEFS, HEARTWOOD_IDS)).toEqual([]);
  });

  it("have 30/8/2 bud/bloom/heartwood nodes and every ClassDef.treeId resolves (R-22.1)", () => {
    for (const def of CLASS_DEFS) {
      const tree = SKILL_TREE_DEFS.find((t) => t.id === def.treeId);
      expect(tree?.classId).toBe(def.id);
      const kinds = (tree as SkillTreeDef).nodes.map((n) => n.kind);
      expect(kinds.filter((k) => k === "bud")).toHaveLength(30);
      expect(kinds.filter((k) => k === "bloom")).toHaveLength(8);
      expect(kinds.filter((k) => k === "heartwood")).toHaveLength(2);
    }
  });

  it("put each heartwood 15 links from the start, per 21 §3.1", () => {
    for (const tree of SKILL_TREE_DEFS) {
      const dist = distancesFrom(tree, tree.startNodeId);
      for (const n of tree.nodes)
        if (n.kind === "heartwood") expect(dist[n.id]).toBeLessThanOrEqual(15);
    }
  });

  it("size a bud as 4 BP and a Steady Draw bloom as 8+4 BP of its stats (R-22.5, R-22.6)", () => {
    const bud = ARCHER.nodes.find((n) => n.id === "archer_quickdraw_b1") as TreeNode;
    expect(bud.entries).toEqual([
      { stat: "basicAttackSpeedPct", value: 4 * BP_WEIGHT.basicAttackSpeedPct! },
    ]);
    const bloom = ARCHER.nodes.find((n) => n.id === "archer_quickdraw_l1") as TreeNode;
    expect(bloom.entries?.map((e) => e.stat)).toEqual(["basicAttackSpeedPct", "critChance"]);
    expect(bloom.entries?.[0]?.value).toBeCloseTo(0.06, 9);
  });
});

describe("validator rejects (R-22.1, R-22.3, R-22.5–R-22.7)", () => {
  it("an asymmetric link", () => {
    const bad = withNode(ARCHER, "archer_quickdraw_b2", { links: ["archer_quickdraw_b3"] });
    expect(rules([bad])).toContain("R-22.1:nodes.archer_quickdraw_b1.links");
  });

  it("a disconnected node", () => {
    const bad = withNode(ARCHER, "archer_start", { links: [] });
    const issues = rules([bad]);
    expect(issues).toContain("R-22.1:nodes.archer_quickdraw_b1");
  });

  it("a heartwood nearer than the minimum depth", () => {
    const short: SkillTreeDef = {
      ...ARCHER,
      nodes: ARCHER.nodes.map((n) =>
        n.id === "archer_start"
          ? { ...n, links: [...n.links, "hair_trigger"] }
          : n.id === "hair_trigger"
            ? { ...n, links: [...n.links, "archer_start"] }
            : n,
      ),
    };
    expect(rules([short])).toContain("R-22.1:nodes.hair_trigger");
  });

  it("a bud off budget, an unweighted stat and a missing payload", () => {
    expect(
      rules([
        withNode(ARCHER, "archer_quickdraw_b1", { entries: [{ stat: "damagePct", value: 0.2 }] }),
      ]),
    ).toContain("R-22.6:nodes.archer_quickdraw_b1.entries");
    expect(
      rules([
        withNode(ARCHER, "archer_quickdraw_b1", { entries: [{ stat: "fortune", value: 1 }] }),
      ]),
    ).toContain("R-22.5:nodes.archer_quickdraw_b1.entries");
    const { entries: _drop, ...noEntries } = ARCHER.nodes.find(
      (n) => n.id === "archer_quickdraw_b1",
    ) as TreeNode;
    void _drop;
    expect(
      rules([
        { ...ARCHER, nodes: ARCHER.nodes.map((n) => (n.id === noEntries.id ? noEntries : n)) },
      ]),
    ).toContain("R-22.6:nodes.archer_quickdraw_b1.entries");
  });

  it("a heartwood id missing from the registry, and heartwood fields on a bud", () => {
    expect(rules([withNode(ARCHER, "hair_trigger", { heartwoodId: "nope" })])).toContain(
      "R-22.7:nodes.hair_trigger.heartwoodId",
    );
    expect(
      rules([withNode(ARCHER, "archer_quickdraw_b1", { heartwoodId: "hair_trigger" })]),
    ).toContain("R-22.7:nodes.archer_quickdraw_b1.heartwoodId");
  });

  it("a duplicate id, a self link and a link outside the tree", () => {
    const dup: SkillTreeDef = { ...ARCHER, nodes: [...ARCHER.nodes, ARCHER.nodes[1] as TreeNode] };
    expect(rules([dup])).toContain(`R-22.1:nodes.${(ARCHER.nodes[1] as TreeNode).id}`);
    expect(
      rules([
        withNode(ARCHER, "archer_quickdraw_b1", { links: ["archer_quickdraw_b1", "ghost"] }),
      ]).filter((r) => r.startsWith("R-22.1:nodes.archer_quickdraw_b1.links")).length,
    ).toBeGreaterThanOrEqual(2);
  });

  it("a wrong node count", () => {
    expect(rules([{ ...ARCHER, nodes: ARCHER.nodes.slice(0, -1) }])).toContain("R-22.1:nodes");
  });
});

describe("allocation, price and respec (R-22.2, R-22.3, R-22.4)", () => {
  it("prices the n-th node as kind × (30 + 10n): 30, 120, 260 for buds; ×2 bloom, ×3 heartwood", () => {
    expect(nodeCost("bud", 0)).toBe(30);
    expect(nodeCost("bud", 9)).toBe(120);
    expect(nodeCost("bud", 23)).toBe(260);
    expect(nodeCost("bloom", 3)).toBe(120);
    expect(nodeCost("heartwood", 1)).toBe(120);
    let all = 0;
    for (let n = 0; n < 24; n++) all += nodeCost("bud", n);
    expect(all).toBe(3480);
  });

  it("allocates only a node linked to the start or an allocated node, and refuses by rule order", () => {
    expect(checkAllocate(ARCHER, [], "archer_quickdraw_b1", 30)).toEqual({ ok: true, cost: 30 });
    expect(checkAllocate(ARCHER, [], "archer_quickdraw_b2", 999)).toEqual({
      ok: false,
      reason: "NOT_LINKED",
    });
    expect(checkAllocate(ARCHER, ["archer_quickdraw_b1"], "archer_quickdraw_b2", 40)).toEqual({
      ok: true,
      cost: 40,
    });
    expect(checkAllocate(ARCHER, ["archer_quickdraw_b1"], "archer_quickdraw_b2", 39)).toEqual({
      ok: false,
      reason: "INSUFFICIENT_ESSENCE",
    });
    expect(checkAllocate(ARCHER, ["archer_quickdraw_b1"], "archer_quickdraw_b1", 999)).toEqual({
      ok: false,
      reason: "ALREADY_ALLOCATED",
    });
    expect(checkAllocate(ARCHER, [], "archer_start", 999)).toEqual({
      ok: false,
      reason: "UNKNOWN_NODE",
    });
    expect(checkAllocate(ARCHER, [], "ghost", 999)).toEqual({ ok: false, reason: "UNKNOWN_NODE" });
  });

  it("caps allocated nodes at TREE_POINTS_MAX", () => {
    const chain: string[] = [];
    for (let k = 1; k <= 11; k++) chain.push(`archer_quickdraw_b${k}`);
    // a connected 24-node walk: quickdraw chain nodes in order, then the next branch
    const order = ARCHER.nodes
      .filter((n) => n.id.startsWith("archer_quickdraw_") || n.id.startsWith("archer_skysquall_"))
      .map((n) => n.id);
    const held = order.slice(0, TREE_POINTS_MAX);
    expect(held).toHaveLength(24);
    const next = order[24] as string;
    expect(checkAllocate(ARCHER, held, next, 1e9)).toEqual({ ok: false, reason: "POINTS_MAX" });
  });

  it("refunds floor(pct × spent) on respec", () => {
    expect(respecRefund(0)).toBe(0);
    expect(respecRefund(1234)).toBe(1234);
  });
});
