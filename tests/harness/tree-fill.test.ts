/**
 * `R-22.22` — the tree-fill search (`tree-fill.ts`): on a toy tree small enough to enumerate
 * every legal order it returns the true minimum, which the cheapest-next-point order misses;
 * the beam reaches a minimum the reordered cheapest-next-point order misses, and the reorder pass
 * improves on a beam too narrow to; every class's witness order is legal and holds no rank above 2.
 */

import { describe, expect, it } from "vitest";

import { checkAllocate, SKILL_TREE_DEFS, type SkillTreeDef } from "@/content/skill-trees";
import {
  cheapestNextFillCost,
  lowestFoundFill,
  reorderedGreedyFillCost,
  replayFill,
  witnessFill,
} from "./tree-fill";

const node = (
  id: string,
  kind: "start" | "passive" | "skill",
  links: string[],
  maxRank: number,
  direction?: string,
) => ({ id, kind, displayName: id, links, maxRank, ...(direction ? { direction } : {}) });

/**
 * Direction `d`: start → p1 (passive) → s1 (skill, two ranks) → p2 (passive), and p3 (passive)
 * off p1; direction `e`: one short passive. Rank 3 opens once `d` holds 8 points.
 */
const TOY: SkillTreeDef = {
  id: "toy",
  classId: "archer",
  startNodeId: "s",
  directions: ["d", "e"],
  nodes: [
    node("s", "start", ["p1", "q1"], 0),
    node("p1", "passive", ["s", "s1", "p3"], 4, "d"),
    node("s1", "skill", ["p1", "p2"], 2, "d"),
    node("p2", "passive", ["s1"], 4, "d"),
    node("p3", "passive", ["p1"], 4, "d"),
    node("q1", "passive", ["s"], 2, "e"),
  ],
};
const TOY_POINTS = 13;

/**
 * `directions` is `["d", "e"]` but every node is in `d` and `e` has none: start → p1 → {p2, p3 → p5, p4} and a one-rank skill k off the start.
 * At 11 points the reordered cheapest-next-point order misses the minimum; the beam reaches it.
 */
const BEAM_TOY: SkillTreeDef = {
  id: "beam_toy",
  classId: "archer",
  startNodeId: "s",
  directions: ["d", "e"],
  nodes: [
    node("s", "start", ["p1", "k"], 0),
    node("p1", "passive", ["s", "p2", "p3", "p4"], 2, "d"),
    node("p2", "passive", ["p1"], 2, "d"),
    node("p3", "passive", ["p1", "p5"], 4, "d"),
    node("p4", "passive", ["p1"], 4, "d"),
    node("k", "skill", ["s"], 1, "d"),
    node("p5", "passive", ["p3"], 2, "d"),
  ],
};
const BEAM_TOY_POINTS = 11;

/**
 * Direction `d`: start → k1 (skill) → k2 (skill) → p1 → p2; direction `e`: one passive q1. At 4
 * points the cheapest-next-point order buys the skills late; reordering the same points buys them
 * first, below what a one-prefix beam finds.
 */
const REORDER_TOY: SkillTreeDef = {
  id: "reorder_toy",
  classId: "archer",
  startNodeId: "s",
  directions: ["d", "e"],
  nodes: [
    node("s", "start", ["k1", "q1"], 0),
    node("k1", "skill", ["s", "k2"], 1, "d"),
    node("q1", "passive", ["s"], 3, "e"),
    node("k2", "skill", ["k1", "p1"], 1, "d"),
    node("p1", "passive", ["k2", "p2"], 1, "d"),
    node("p2", "passive", ["p1"], 4, "d"),
  ],
};
const REORDER_TOY_POINTS = 4;

/**
 * The least Essence over every legal order of `points` points: a depth-first walk of every
 * purchase, unpruned, that remembers the least cost to finish from each allocation it has seen
 * (the cost to finish depends only on the allocation).
 */
function bruteForceMin(tree: SkillTreeDef, points: number): number {
  const held: Record<string, number> = {};
  const memo = new Map<string, number>();
  const finish = (k: number): number => {
    if (k === points) return 0;
    const key = tree.nodes.map((n) => held[n.id] ?? 0).join(",");
    const seen = memo.get(key);
    if (seen !== undefined) return seen;
    let best = Number.POSITIVE_INFINITY;
    for (const n of tree.nodes) {
      const check = checkAllocate(tree, held, n.id, Number.POSITIVE_INFINITY);
      if (!check.ok) continue;
      held[n.id] = (held[n.id] ?? 0) + 1;
      best = Math.min(best, check.cost + finish(k + 1));
      held[n.id] = held[n.id]! - 1;
    }
    memo.set(key, best);
    return best;
  };
  return finish(0);
}

describe("R-22.22 tree-fill search", () => {
  it("R-22.22: equals the brute-force minimum on a toy tree, where the cheapest-next-point order does not", () => {
    const min = bruteForceMin(TOY, TOY_POINTS);
    const found = lowestFoundFill(TOY, TOY_POINTS);
    expect(found.cost).toBe(min);
    expect(replayFill(TOY, found.order)).toBe(min);
    expect(cheapestNextFillCost(TOY, TOY_POINTS)).toBeGreaterThan(min);
  });

  it("R-22.22: the beam reaches the brute-force minimum the reordered cheapest-next-point order misses", () => {
    const min = bruteForceMin(BEAM_TOY, BEAM_TOY_POINTS);
    expect(reorderedGreedyFillCost(BEAM_TOY, BEAM_TOY_POINTS)).toBeGreaterThan(min);
    expect(cheapestNextFillCost(BEAM_TOY, BEAM_TOY_POINTS)).toBeGreaterThan(min);
    const found = lowestFoundFill(BEAM_TOY, BEAM_TOY_POINTS);
    expect(found.cost).toBe(min);
    expect(replayFill(BEAM_TOY, found.order)).toBe(min);
  });

  it("R-22.22, R-22.21: the reorder pass improves on the cheapest-next-point order and a one-prefix beam", () => {
    const greedy = cheapestNextFillCost(REORDER_TOY, REORDER_TOY_POINTS);
    const reordered = reorderedGreedyFillCost(REORDER_TOY, REORDER_TOY_POINTS);
    expect(reordered).toBeLessThan(greedy);
    expect(reordered).toBe(bruteForceMin(REORDER_TOY, REORDER_TOY_POINTS));
    // With a beam one prefix wide, only the reorder pass reaches this cost.
    const found = lowestFoundFill(REORDER_TOY, REORDER_TOY_POINTS, 1);
    expect(found.cost).toBe(reordered);
    expect(replayFill(REORDER_TOY, found.order)).toBe(reordered);
  });

  it("R-22.22: each class's witness order is a legal 50-point fill with no rank above 2", () => {
    for (const def of SKILL_TREE_DEFS) {
      const order = witnessFill(def);
      expect(order, def.classId).toHaveLength(50);
      expect(replayFill(def, order), def.classId).not.toBeNull();
      const ranks: Record<string, number> = {};
      for (const id of order) ranks[id] = (ranks[id] ?? 0) + 1;
      expect(Math.max(...Object.values(ranks)), def.classId).toBeLessThanOrEqual(2);
    }
  });
});
