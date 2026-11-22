/**
 * `content/skill-trees` — the three class tree records, the stat labels, the allocation
 * rules and the load-time validator (`21` §7, L1). A class's tree is one record file plus one
 * element in {@link SKILL_TREE_DEFS}.
 */

import { archerTree } from "./archer";
import { mageTree } from "./mage";
import type { SkillTreeDef } from "./types";
import { warriorTree } from "./warrior";

export { ATTRIBUTE_TUNING_FIELDS, isKind, TUNING_FIELD_DELIVERIES } from "./types";
export type {
  BuildTuning,
  SkillTreeDef,
  TreeBranch,
  TreeEntry,
  TreeNode,
  TreeNodeKind,
  TreeTuning,
  TuningField,
} from "./types";
export {
  HEARTWOOD_IDS,
  TREE_BUDGET_TOLERANCE,
  TREE_BUNDLE_BP,
  TREE_COST_BASE,
  TREE_COST_STEP,
  TREE_CROSSING_NODES,
  TREE_GUARANTEE_MAX,
  TREE_KEYSTONE_GATE,
  TREE_KEYSTONE_MIN_DEPTH,
  TREE_KEYSTONE_NODES,
  TREE_PASSIVE_MAX_RANK,
  TREE_PASSIVE_NODES,
  TREE_PASSIVE_RANK_BP,
  TREE_POINTS_MAX,
  TREE_RANK_COST_MULT,
  TREE_RANK_GATE,
  TREE_RESPEC_REFUND_PCT,
  TREE_RUNS_TO_CAP_MAX,
  TREE_RUNS_TO_CAP_MIN,
  TREE_RUNS_TO_CAP_TARGET,
  TREE_SKILL_NODES,
} from "./constants";
export { directionLabel, statLabel } from "./labels";
export type { DirectionLabel } from "./labels";
export {
  checkAllocate,
  clampedRank,
  directionPoints,
  guaranteedSignatures,
  nodeCost,
  pointsHeld,
  rankGate,
  rankOf,
  respecRefund,
} from "./rules";
export type { AllocateCheck, AllocateRefusal, TreeAllocation } from "./rules";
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
