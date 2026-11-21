/**
 * `services/save/skill-tree.ts` — the pure half of the D10 skill-tree domain: the camp
 * operations of R-22.13, R-22.14 and R-22.4 over a `ProfileDoc` (`12-save.md` §16.4), plus the
 * clone and the connectivity test the validator shares. No I/O, no clock; the `SaveService`
 * wraps each operation in one atomic profile write, so Essence (D1) and the tree (D10) change
 * together.
 *
 * Neither operation throws or mutates its input: each returns `{ ok: true, doc }` with fresh
 * `currency` and `skillTrees` objects, or `{ ok: false, reason }` with nothing changed.
 */

import {
  checkAllocate,
  directionPoints,
  isKind,
  pointsHeld,
  rankGate,
  rankOf,
  respecRefund,
  treeByClass,
  TREE_KEYSTONE_GATE,
  TREE_POINTS_MAX,
  type AllocateRefusal,
  type SkillTreeDef,
  type TreeAllocation,
} from "@/content/skill-trees";
import { CLASS_IDS } from "@/content/keys";
import type { ProfileDoc, SkillTreesDoc } from "./types";

/** Why a tree operation changed nothing. */
export type TreeRefusal = AllocateRefusal | "unknown-class" | "nothing-to-reset";

/** A tree operation's outcome: the next document, or a refusal that changed nothing. */
export type TreeResult =
  | { readonly ok: true; readonly doc: ProfileDoc }
  | { readonly ok: false; readonly reason: TreeRefusal };

/** A deep copy of D10. */
export function cloneSkillTrees(trees: SkillTreesDoc): SkillTreesDoc {
  const byClass = {} as SkillTreesDoc["byClass"];
  for (const classId of CLASS_IDS) {
    const entry = trees.byClass[classId];
    byClass[classId] = { allocated: { ...entry.allocated }, essenceSpent: entry.essenceSpent };
  }
  return { byClass };
}

/** Ascending order by code unit, the order `allocated`'s keys are stored in. */
function byCodeUnit(a: string, b: string): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

/** `allocation` with its keys in ascending order (canonical, so the integrity hash is stable). */
export function sortedAllocation(
  allocation: Readonly<Record<string, number>>,
): Record<string, number> {
  return Object.fromEntries(
    Object.keys(allocation)
      .sort(byCodeUnit)
      .map((id) => [id, allocation[id] as number]),
  );
}

/**
 * R-22.13 — whether `allocation` is a legal holding of `tree`: every id a known non-start
 * node, every rank an integer from 1 to the node's maximum, the points within
 * `TREE_POINTS_MAX`, every held node reachable from the start node through held nodes, every
 * held keystone backed by `TREE_KEYSTONE_GATE` points in its direction, and every rank backed
 * by its `TREE_RANK_GATE` points in its node's direction (R-22.21). Returns the reason it is
 * not, or `null`.
 */
export function allocationFault(tree: SkillTreeDef, allocation: TreeAllocation): string | null {
  const ids = Object.keys(allocation);
  for (const id of ids) {
    const node = tree.nodes.find((n) => n.id === id);
    if (node === undefined || id === tree.startNodeId) return `${id} is not a node of the tree`;
    const rank = allocation[id];
    if (!Number.isInteger(rank) || (rank as number) < 1 || (rank as number) > node.maxRank)
      return `${id} holds rank ${String(rank)}, outside 1..${node.maxRank}`;
  }
  if (pointsHeld(allocation) > TREE_POINTS_MAX) return "more than TREE_POINTS_MAX points";
  const reached = new Set<string>([tree.startNodeId]);
  const queue: string[] = [tree.startNodeId];
  for (let head = 0; head < queue.length; head++) {
    const current = tree.nodes.find((n) => n.id === queue[head]);
    if (current === undefined) continue;
    for (const link of current.links) {
      if (rankOf(allocation, link) > 0 && !reached.has(link)) {
        reached.add(link);
        queue.push(link);
      }
    }
  }
  if (reached.size !== ids.length + 1) return "a held node is not connected to the start node";
  for (const id of ids) {
    const node = tree.nodes.find((n) => n.id === id);
    if (
      node !== undefined &&
      isKind(node, "keystone") &&
      node.direction !== undefined &&
      directionPoints(tree, allocation, node.direction) < TREE_KEYSTONE_GATE
    )
      return `keystone ${id} is held without ${TREE_KEYSTONE_GATE} points in its direction`;
    if (
      node !== undefined &&
      node.direction !== undefined &&
      directionPoints(tree, allocation, node.direction) < rankGate(allocation[id] as number)
    )
      return `${id} holds rank ${String(allocation[id])} without ${rankGate(allocation[id] as number)} points in its direction`;
  }
  return null;
}

function withTree(
  profile: ProfileDoc,
  classId: keyof SkillTreesDoc["byClass"],
  allocated: Record<string, number>,
  essenceSpent: number,
  essenceBalance: number,
): ProfileDoc {
  const skillTrees = cloneSkillTrees(profile.skillTrees);
  skillTrees.byClass[classId] = { allocated, essenceSpent };
  return { ...profile, currency: { ...profile.currency, essenceBalance }, skillTrees };
}

/** R-22.13, R-22.14, R-22.21 — buy one more point of `nodeId` in `classId`'s tree, paying its price from Essence. */
export function allocateTreeNode(profile: ProfileDoc, classId: string, nodeId: string): TreeResult {
  const tree = treeByClass(classId);
  if (tree === undefined) return { ok: false, reason: "unknown-class" };
  const entry = profile.skillTrees.byClass[tree.classId];
  const check = checkAllocate(tree, entry.allocated, nodeId, profile.currency.essenceBalance);
  if (!check.ok) return { ok: false, reason: check.reason };
  return {
    ok: true,
    doc: withTree(
      profile,
      tree.classId,
      sortedAllocation({ ...entry.allocated, [nodeId]: rankOf(entry.allocated, nodeId) + 1 }),
      entry.essenceSpent + check.cost,
      profile.currency.essenceBalance - check.cost,
    ),
  };
}

/** R-22.4 — clear `classId`'s tree and refund `respecRefund(essenceSpent)` to Essence. */
export function resetSkillTree(profile: ProfileDoc, classId: string): TreeResult {
  const tree = treeByClass(classId);
  if (tree === undefined) return { ok: false, reason: "unknown-class" };
  const entry = profile.skillTrees.byClass[tree.classId];
  if (pointsHeld(entry.allocated) === 0) return { ok: false, reason: "nothing-to-reset" };
  return {
    ok: true,
    doc: withTree(
      profile,
      tree.classId,
      {},
      0,
      profile.currency.essenceBalance + respecRefund(entry.essenceSpent),
    ),
  };
}
