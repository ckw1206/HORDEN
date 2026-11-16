/**
 * `content/skill-trees/rules` — the pure allocation, price and respec rules of `R-22.2`,
 * `R-22.3` and `R-22.4`. The save service and the Tree screen's view-model both call these,
 * so a price is computed in one place.
 */

import {
  TREE_BLOOM_MULT,
  TREE_BUD_MULT,
  TREE_COST_BASE,
  TREE_COST_STEP,
  TREE_HEARTWOOD_MULT,
  TREE_POINTS_MAX,
  TREE_RESPEC_REFUND_PCT,
} from "./constants";
import { isKind, type SkillTreeDef, type TreeNodeKind } from "./types";

const KIND_MULT: Readonly<Record<TreeNodeKind, number>> = {
  start: 0,
  bud: TREE_BUD_MULT,
  bloom: TREE_BLOOM_MULT,
  heartwood: TREE_HEARTWOOD_MULT,
};

/** `R-22.3` — the price of a node of `kind` when `held` nodes (start excluded) are allocated. */
export function nodeCost(kind: TreeNodeKind, held: number): number {
  return KIND_MULT[kind] * (TREE_COST_BASE + TREE_COST_STEP * held);
}

export type AllocateRefusal =
  "UNKNOWN_NODE" | "ALREADY_ALLOCATED" | "NOT_LINKED" | "POINTS_MAX" | "INSUFFICIENT_ESSENCE";

export type AllocateCheck =
  | { readonly ok: true; readonly cost: number }
  | { readonly ok: false; readonly reason: AllocateRefusal };

/**
 * `R-22.2`, `R-22.3` — whether `nodeId` may be allocated now. `allocated` lists the node ids
 * the class holds besides the start node. The checks run in the order of the refusal list.
 */
export function checkAllocate(
  tree: SkillTreeDef,
  allocated: readonly string[],
  nodeId: string,
  essence: number,
): AllocateCheck {
  const node = tree.nodes.find((n) => n.id === nodeId);
  if (node === undefined || isKind(node, "start")) return { ok: false, reason: "UNKNOWN_NODE" };
  if (allocated.includes(nodeId)) return { ok: false, reason: "ALREADY_ALLOCATED" };
  const linked = node.links.some((id) => id === tree.startNodeId || allocated.includes(id));
  if (!linked) return { ok: false, reason: "NOT_LINKED" };
  if (allocated.length >= TREE_POINTS_MAX) return { ok: false, reason: "POINTS_MAX" };
  const cost = nodeCost(node.kind, allocated.length);
  if (essence < cost) return { ok: false, reason: "INSUFFICIENT_ESSENCE" };
  return { ok: true, cost };
}

/** `R-22.4` — the Essence a respec returns for `spent`. */
export function respecRefund(spent: number, pct: number = TREE_RESPEC_REFUND_PCT): number {
  return Math.floor(pct * spent);
}
