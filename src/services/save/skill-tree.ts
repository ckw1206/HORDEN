/**
 * `services/save/skill-tree.ts` — the pure half of the D10 skill-tree domain: the camp
 * operations of R-22.2, R-22.3 and R-22.4 over a `ProfileDoc` (`12-save.md` §16.4), plus the
 * clone and the connectivity test the validator shares. No I/O, no clock; the `SaveService`
 * wraps each operation in one atomic profile write, so Essence (D1) and the tree (D10) change
 * together.
 *
 * Neither operation throws or mutates its input: each returns `{ ok: true, doc }` with fresh
 * `currency` and `skillTrees` objects, or `{ ok: false, reason }` with nothing changed.
 */

import {
  checkAllocate,
  respecRefund,
  treeByClass,
  type AllocateRefusal,
  type SkillTreeDef,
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
    byClass[classId] = { allocated: [...entry.allocated], essenceSpent: entry.essenceSpent };
  }
  return { byClass };
}

/** Ascending order by code unit, the order `allocated` is stored in. */
function byCodeUnit(a: string, b: string): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

/**
 * R-22.2 — whether every id in `allocated` is a non-start node of `tree`, none repeats, and
 * each is reachable from the start node walking only allocated nodes.
 */
export function isConnectedAllocation(tree: SkillTreeDef, allocated: readonly string[]): boolean {
  const held = new Set(allocated);
  if (held.size !== allocated.length) return false;
  for (const id of allocated) {
    const node = tree.nodes.find((n) => n.id === id);
    if (node === undefined || id === tree.startNodeId) return false;
  }
  const reached = new Set<string>([tree.startNodeId]);
  const queue: string[] = [tree.startNodeId];
  for (let head = 0; head < queue.length; head++) {
    const current = tree.nodes.find((n) => n.id === queue[head]);
    if (current === undefined) continue;
    for (const link of current.links) {
      if (held.has(link) && !reached.has(link)) {
        reached.add(link);
        queue.push(link);
      }
    }
  }
  return reached.size === allocated.length + 1;
}

function withTree(
  profile: ProfileDoc,
  classId: keyof SkillTreesDoc["byClass"],
  allocated: string[],
  essenceSpent: number,
  essenceBalance: number,
): ProfileDoc {
  const skillTrees = cloneSkillTrees(profile.skillTrees);
  skillTrees.byClass[classId] = { allocated, essenceSpent };
  return { ...profile, currency: { ...profile.currency, essenceBalance }, skillTrees };
}

/** R-22.2, R-22.3 — allocate `nodeId` in `classId`'s tree, paying its price from Essence. */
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
      [...entry.allocated, nodeId].sort(byCodeUnit),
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
  if (entry.allocated.length === 0) return { ok: false, reason: "nothing-to-reset" };
  return {
    ok: true,
    doc: withTree(
      profile,
      tree.classId,
      [],
      0,
      profile.currency.essenceBalance + respecRefund(entry.essenceSpent),
    ),
  };
}
