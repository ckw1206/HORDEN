/**
 * `content/skill-trees/validate` — the load-time checks on the tree records (`21` §2,
 * `R-22.1`, `R-22.3`, `R-22.5`, `R-22.6`). Every failure names the tree, the node and the
 * rule. Pure: records in, issues out. `heartwoodIds` is the sim registry's key set, passed in
 * because content cannot import sim.
 */

import { BP_WEIGHT } from "@/content/gear";
import {
  TREE_BLOOM_BP,
  TREE_BLOOM_NODES,
  TREE_BUD_BP,
  TREE_BUD_NODES,
  TREE_BUDGET_TOLERANCE,
  TREE_HEARTWOOD_MIN_DEPTH,
  TREE_HEARTWOOD_NODES,
  TREE_POINTS_MAX,
} from "./constants";
import { nodeCost } from "./rules";
import { isKind, type SkillTreeDef, type TreeNode, type TreeNodeKind } from "./types";

export interface TreeIssue {
  readonly file: string;
  readonly field: string;
  readonly ruleId: string;
  readonly message: string;
}

const KINDS: readonly Exclude<TreeNodeKind, "start">[] = ["bud", "bloom", "heartwood"];

/** Shortest link distance from `startId` to every reachable node, by breadth-first walk. */
export function distancesFrom(
  tree: SkillTreeDef,
  startId: string,
): Readonly<Record<string, number>> {
  const byId: Record<string, TreeNode> = {};
  for (const node of tree.nodes) byId[node.id] = node;
  const dist: Record<string, number> = { [startId]: 0 };
  const queue: string[] = [startId];
  for (let head = 0; head < queue.length; head++) {
    const id = queue[head] as string;
    for (const next of byId[id]?.links ?? []) {
      if (dist[next] === undefined) {
        dist[next] = (dist[id] as number) + 1;
        queue.push(next);
      }
    }
  }
  return dist;
}

export function validateSkillTrees(
  trees: readonly SkillTreeDef[],
  heartwoodIds: readonly string[],
  cost: typeof nodeCost = nodeCost,
): readonly TreeIssue[] {
  const issues: TreeIssue[] = [];
  for (const tree of trees) {
    const file = `content/skill-trees/${tree.classId}.ts`;
    const add = (field: string, ruleId: string, message: string): void => {
      issues.push({ file, field, ruleId, message });
    };
    const byId: Record<string, TreeNode> = {};
    for (const node of tree.nodes) {
      if (byId[node.id] !== undefined)
        add(`nodes.${node.id}`, "R-22.1", `duplicate node id ${node.id}`);
      byId[node.id] = node;
    }
    const start = byId[tree.startNodeId];
    if (start === undefined || !isKind(start, "start")) {
      add("startNodeId", "R-22.1", `startNodeId ${tree.startNodeId} is not a start node`);
      continue;
    }
    const counts: Record<TreeNodeKind, number> = { start: 0, bud: 0, bloom: 0, heartwood: 0 };
    for (const node of tree.nodes) counts[node.kind] += 1;
    if (counts.start !== 1) add("nodes", "R-22.1", `${counts.start} start nodes, need 1`);
    if (counts.bud !== TREE_BUD_NODES)
      add("nodes", "R-22.1", `${counts.bud} bud nodes, need ${TREE_BUD_NODES}`);
    if (counts.bloom !== TREE_BLOOM_NODES)
      add("nodes", "R-22.1", `${counts.bloom} blooms, need ${TREE_BLOOM_NODES}`);
    if (counts.heartwood !== TREE_HEARTWOOD_NODES) {
      add("nodes", "R-22.1", `${counts.heartwood} heartwoods, need ${TREE_HEARTWOOD_NODES}`);
    }
    for (const node of tree.nodes) {
      const at = `nodes.${node.id}`;
      for (let i = 0; i < node.links.length; i++) {
        const other = byId[node.links[i] as string];
        if (other === undefined)
          add(`${at}.links`, "R-22.1", `link ${String(node.links[i])} names no node of this tree`);
        else if (other.id === node.id) add(`${at}.links`, "R-22.1", "a node links to itself");
        else if (!other.links.includes(node.id))
          add(`${at}.links`, "R-22.1", `link to ${other.id} is not symmetric`);
        if (node.links.indexOf(node.links[i] as string) !== i)
          add(`${at}.links`, "R-22.1", `duplicate link ${String(node.links[i])}`);
      }
      validatePayload(node, add, heartwoodIds);
    }
    const dist = distancesFrom(tree, tree.startNodeId);
    for (const node of tree.nodes) {
      const d = dist[node.id];
      if (d === undefined) add(`nodes.${node.id}`, "R-22.1", "not connected from the start node");
      else if (isKind(node, "heartwood") && d < TREE_HEARTWOOD_MIN_DEPTH) {
        add(
          `nodes.${node.id}`,
          "R-22.1",
          `heartwood at distance ${d}, need at least ${TREE_HEARTWOOD_MIN_DEPTH}`,
        );
      }
    }
    // R-22.3: every price a node of each kind can cost must be positive.
    for (const kind of KINDS) {
      for (let n = 0; n < TREE_POINTS_MAX; n++) {
        if (!(cost(kind, n) > 0)) {
          add(`cost.${kind}`, "R-22.3", `cost of a ${kind} at n=${n} is not positive`);
          break;
        }
      }
    }
  }
  return issues;
}

function validatePayload(
  node: TreeNode,
  add: (field: string, ruleId: string, message: string) => void,
  heartwoodIds: readonly string[],
): void {
  const at = `nodes.${node.id}`;
  const hasEntries = node.entries !== undefined && node.entries.length > 0;
  if ((isKind(node, "bud") || isKind(node, "bloom")) !== (node.entries !== undefined)) {
    add(
      `${at}.entries`,
      "R-22.6",
      `${node.kind} node ${node.entries === undefined ? "has no" : "must not have"} entries`,
    );
  }
  if (isKind(node, "heartwood") !== (node.heartwoodId !== undefined)) {
    add(
      `${at}.heartwoodId`,
      "R-22.7",
      `${node.kind} node ${node.heartwoodId === undefined ? "has no" : "must not have"} heartwoodId`,
    );
  }
  if (
    isKind(node, "heartwood") &&
    node.heartwoodId !== undefined &&
    !heartwoodIds.includes(node.heartwoodId)
  ) {
    add(`${at}.heartwoodId`, "R-22.7", `heartwood ${node.heartwoodId} is not in the registry`);
  }
  if (!hasEntries) return;
  let bp = 0;
  for (const entry of node.entries ?? []) {
    const weight = BP_WEIGHT[entry.stat];
    if (weight === undefined)
      add(`${at}.entries`, "R-22.5", `stat ${entry.stat} has no budget weight`);
    else bp += entry.value / weight;
    if ((entry.stat === "elementPct") !== (entry.element !== undefined)) {
      add(`${at}.entries`, "R-22.5", `element must be set exactly for elementPct (${entry.stat})`);
    }
  }
  const budget = isKind(node, "bud") ? TREE_BUD_BP : TREE_BLOOM_BP;
  if (isKind(node, "bud") && (node.entries?.length ?? 0) !== 1)
    add(`${at}.entries`, "R-22.6", "a bud carries one entry");
  if (isKind(node, "bloom") && (node.entries?.length ?? 0) > 3)
    add(`${at}.entries`, "R-22.6", "a bloom carries up to three entries");
  if (Math.abs(bp - budget) > TREE_BUDGET_TOLERANCE)
    add(`${at}.entries`, "R-22.6", `entries sum to ${bp} BP, need ${budget}`);
}
