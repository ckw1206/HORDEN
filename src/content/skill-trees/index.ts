/**
 * `content/skill-trees` — the three class tree records, the stat labels, the allocation
 * rules and the load-time validator (`21` §7, L1). A class's tree is one record file plus one
 * element in {@link SKILL_TREE_DEFS}.
 */

import { archerTree } from "./archer";
import { mageTree } from "./mage";
import type { SkillTreeDef } from "./types";
import { warriorTree } from "./warrior";

export { isKind } from "./types";
export type { SkillTreeDef, TreeEntry, TreeNode, TreeNodeKind } from "./types";
export {
  HEARTWOOD_IDS,
  TREE_BLOOM_BP,
  TREE_BLOOM_NODES,
  TREE_BUD_BP,
  TREE_BUD_NODES,
  TREE_BUDGET_TOLERANCE,
  TREE_COST_BASE,
  TREE_COST_STEP,
  TREE_HEARTWOOD_MIN_DEPTH,
  TREE_HEARTWOOD_NODES,
  TREE_POINTS_MAX,
  TREE_RESPEC_REFUND_PCT,
} from "./constants";
export { branchIdOf, branchLabel, statLabel } from "./labels";
export { checkAllocate, nodeCost, respecRefund } from "./rules";
export type { AllocateCheck, AllocateRefusal } from "./rules";
export { distancesFrom, validateSkillTrees } from "./validate";
export type { TreeIssue } from "./validate";
export { archerTree, mageTree, warriorTree };

/** Every tree record, in the class roster's order (`R-20.1`). */
export const SKILL_TREE_DEFS: readonly SkillTreeDef[] = [archerTree, mageTree, warriorTree];

/** The tree of class `classId`, or `undefined`. */
export function treeByClass(classId: string): SkillTreeDef | undefined {
  for (const tree of SKILL_TREE_DEFS) if (tree.classId === classId) return tree;
  return undefined;
}
