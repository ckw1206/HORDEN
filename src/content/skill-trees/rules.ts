/**
 * `content/skill-trees/rules` — the pure allocation, price and respec rules of `R-22.13`,
 * `R-22.14` and `R-22.4`. The save service and the Tree screen's view-model both call these,
 * so a price is computed in one place.
 */

import {
  TREE_COST_BASE,
  TREE_COST_STEP,
  TREE_CROSSING_MULT,
  TREE_GUARANTEE_MAX,
  TREE_KEYSTONE_GATE,
  TREE_KEYSTONE_MULT,
  TREE_PASSIVE_MULT,
  TREE_POINTS_MAX,
  TREE_RANK_COST_MULT,
  TREE_RANK_GATE,
  TREE_RESPEC_REFUND_PCT,
  TREE_SKILL_MULT,
} from "./constants";
import { isKind, type SkillTreeDef, type TreeNode, type TreeNodeKind } from "./types";

/** The ranks a class holds: node id to rank, the start node excluded (`R-22.13`). */
export type TreeAllocation = Readonly<Record<string, number>>;

const KIND_MULT: Readonly<Record<TreeNodeKind, number>> = {
  start: 0,
  passive: TREE_PASSIVE_MULT,
  skill: TREE_SKILL_MULT,
  crossing: TREE_CROSSING_MULT,
  keystone: TREE_KEYSTONE_MULT,
};

/**
 * `R-22.14`, `R-22.21` — the price of rank `rank` (1-based) of a node of `kind` when `held`
 * points are held.
 */
export function nodeCost(kind: TreeNodeKind, held: number, rank: number = 1): number {
  return KIND_MULT[kind] * rankCostMult(rank) * (TREE_COST_BASE + TREE_COST_STEP * held);
}

/** `R-22.21` — the price multiplier of rank `rank`, `1` for a rank without one. */
function rankCostMult(rank: number): number {
  return Object.prototype.hasOwnProperty.call(TREE_RANK_COST_MULT, rank)
    ? (TREE_RANK_COST_MULT[rank] as number)
    : 1;
}

/** `R-22.21` — the points a direction must hold before rank `rank` of its nodes, `0` for an ungated rank. */
export function rankGate(rank: number): number {
  return Object.prototype.hasOwnProperty.call(TREE_RANK_GATE, rank)
    ? (TREE_RANK_GATE[rank] as number)
    : 0;
}

/** The rank of `nodeId` in `allocation`, `0` when not held. */
export function rankOf(allocation: TreeAllocation, nodeId: string): number {
  return Object.prototype.hasOwnProperty.call(allocation, nodeId)
    ? (allocation[nodeId] as number)
    : 0;
}

/** `R-22.13` — the points held: the sum of every rank. */
export function pointsHeld(allocation: TreeAllocation): number {
  let sum = 0;
  for (const id of Object.keys(allocation)) sum += allocation[id] as number;
  return sum;
}

/** `R-22.13` — the points held inside one direction. */
export function directionPoints(
  tree: SkillTreeDef,
  allocation: TreeAllocation,
  direction: string,
): number {
  let sum = 0;
  for (const node of tree.nodes) {
    if (node.direction === direction) sum += rankOf(allocation, node.id);
  }
  return sum;
}

export type AllocateRefusal =
  | "UNKNOWN_NODE"
  | "MAX_RANK"
  | "NOT_LINKED"
  | "KEYSTONE_GATE"
  | "RANK_GATE"
  | "POINTS_MAX"
  | "INSUFFICIENT_ESSENCE";

export type AllocateCheck =
  | { readonly ok: true; readonly cost: number }
  | { readonly ok: false; readonly reason: AllocateRefusal };

/**
 * `R-22.13`, `R-22.14`, `R-22.21` — whether one more point of `nodeId` may be bought now. The checks run
 * in the order of the refusal list.
 */
export function checkAllocate(
  tree: SkillTreeDef,
  allocation: TreeAllocation,
  nodeId: string,
  essence: number,
): AllocateCheck {
  const node = tree.nodes.find((n) => n.id === nodeId);
  if (node === undefined || isKind(node, "start")) return { ok: false, reason: "UNKNOWN_NODE" };
  const rank = rankOf(allocation, nodeId);
  if (rank >= node.maxRank) return { ok: false, reason: "MAX_RANK" };
  if (rank === 0) {
    const linked = node.links.some((id) => id === tree.startNodeId || rankOf(allocation, id) > 0);
    if (!linked) return { ok: false, reason: "NOT_LINKED" };
    if (
      isKind(node, "keystone") &&
      node.direction !== undefined &&
      directionPoints(tree, allocation, node.direction) < TREE_KEYSTONE_GATE
    ) {
      return { ok: false, reason: "KEYSTONE_GATE" };
    }
  }
  if (
    node.direction !== undefined &&
    directionPoints(tree, allocation, node.direction) < rankGate(rank + 1)
  ) {
    return { ok: false, reason: "RANK_GATE" };
  }
  const held = pointsHeld(allocation);
  if (held >= TREE_POINTS_MAX) return { ok: false, reason: "POINTS_MAX" };
  const cost = nodeCost(node.kind, held, rank + 1);
  if (essence < cost) return { ok: false, reason: "INSUFFICIENT_ESSENCE" };
  return { ok: true, cost };
}

/** `R-22.4` — the Essence a respec returns for `spent`. */
export function respecRefund(spent: number, pct: number = TREE_RESPEC_REFUND_PCT): number {
  return Math.floor(pct * spent);
}

/** A held rank as the run reads it: whole, at most the node's maximum; a NaN or a rank below 1 is 0. */
export function clampedRank(allocation: TreeAllocation, node: TreeNode): number {
  const held = Math.floor(rankOf(allocation, node.id));
  if (!(held >= 1)) return 0;
  return held > node.maxRank ? node.maxRank : held;
}

/**
 * `R-22.17` — the signature nodes whose upgrades the run guarantees: the invested directions
 * (`SIG` held), ordered by clamped points held in the direction, descending, ties by direction
 * order in the tree, the first `TREE_GUARANTEE_MAX` of them.
 */
export function guaranteedSignatures(tree: SkillTreeDef, allocation: TreeAllocation): TreeNode[] {
  const invested: { node: TreeNode; points: number; order: number }[] = [];
  for (const node of tree.nodes) {
    if (node.signatureUpgradeId === undefined || node.direction === undefined) continue;
    if (clampedRank(allocation, node) < 1) continue;
    let points = 0;
    for (const other of tree.nodes) {
      if (other.direction === node.direction) points += clampedRank(allocation, other);
    }
    invested.push({ node, points, order: tree.directions.indexOf(node.direction) });
  }
  invested.sort((a, b) => b.points - a.points || a.order - b.order);
  return invested.slice(0, TREE_GUARANTEE_MAX).map((i) => i.node);
}
