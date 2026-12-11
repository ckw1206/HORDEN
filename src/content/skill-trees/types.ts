/**
 * `content/skill-trees/types` — the tree record (`21` §2, `R-22.12`).
 */

import type { BuildStatKey } from "@/content/gear";
import type { ClassId } from "@/content/keys";
import type { DeliveryKind } from "@/content/keys";
import type { Element } from "@/core/content-enums";

export type TreeNodeKind = "start" | "passive" | "skill" | "crossing" | "keystone";

/** Where a node sits in its direction (`R-22.12`); the start node and crossings have none. */
export type TreeBranch = "trunk" | "a" | "b" | "key";

/** One stat entry a node grants per rank (`R-22.5`); `element` is set for `elementPct` only. */
export interface TreeEntry {
  readonly stat: BuildStatKey;
  readonly element?: Element;
  /** In the stat's own unit, sized by BP × the stat's `R-22.5` weight. */
  readonly value: number;
}

/** `R-22.16` — the ability track fields a tuning may change. */
export type TuningField =
  | "rangeAdd"
  | "radiusAdd"
  | "projectileCountAdd"
  | "piercingAdd"
  | "multiHitTicksAdd"
  | "critChanceAdd"
  | "angleDegAdd"
  | "knockbackAdd"
  | "chainCountAdd"
  | "bounceCountAdd"
  | "lineCountAdd"
  | "areaDurationAddS"
  | "statusChanceAdd"
  | "cooldownMult";

/**
 * `R-22.16` — one change a skill makes to the named abilities, per rank. `R-22.23`: an
 * attribute tuning names arrow attributes instead (`attributeIds`, with `abilityIds` empty).
 */
export interface TreeTuning {
  readonly abilityIds: readonly string[];
  /** `R-22.23` — attribute ids, or `"active"` for whichever attribute is active. */
  readonly attributeIds?: readonly string[];
  readonly field: TuningField;
  readonly value: number;
}

/**
 * `R-22.19` — one folded tuning of the run: `value` summed per ability and field (`cooldownMult`
 * multiplied). `R-22.23`: an attribute tuning carries `attributeId` and an empty `abilityId`.
 */
export interface BuildTuning {
  readonly abilityId: string;
  readonly attributeId?: string;
  readonly field: TuningField;
  readonly value: number;
}

/** `R-22.23` — the fields an attribute tuning may change. */
export const ATTRIBUTE_TUNING_FIELDS: readonly TuningField[] = [
  "statusChanceAdd",
  "bounceCountAdd",
];

export interface TreeNode {
  readonly id: string;
  readonly kind: TreeNodeKind;
  readonly displayName: string;
  readonly nameZhHant?: string;
  /** The direction id (`21` §3), absent for the start node and crossings. */
  readonly direction?: string;
  readonly branch?: TreeBranch;
  /** Ids of the linked nodes; links are undirected, so each appears on both ends. */
  readonly links: readonly string[];
  /** Ranks the node can hold (`R-22.13`); the start node has 0. */
  readonly maxRank: number;
  /** Passives (per rank), bundle skills and crossings (once). */
  readonly entries?: readonly TreeEntry[];
  /** Tuning skills (`R-22.16`), applied per rank. */
  readonly tunings?: readonly TreeTuning[];
  /** Keystones: the `R-22.7` effect id. */
  readonly heartwoodId?: string;
  /** Signature skills: the class-pool upgrade this direction guarantees (`R-22.17`). */
  readonly signatureUpgradeId?: string;
}

export interface SkillTreeDef {
  readonly id: string;
  readonly classId: ClassId;
  readonly startNodeId: string;
  /** Direction ids in the tree's order (`R-22.12`). */
  readonly directions: readonly string[];
  readonly nodes: readonly TreeNode[];
}

/** `node.kind === kind` as a type guard; the tree code branches through this, not on literals. */
export function isKind<N extends { readonly kind: TreeNodeKind }, K extends TreeNodeKind>(
  node: N,
  kind: K,
): node is N & { readonly kind: K } {
  return node.kind === kind;
}

/** The deliveries each tuning field is honoured by (`R-22.16`); `cooldownMult` suits every one. */
export const TUNING_FIELD_DELIVERIES: Readonly<Record<TuningField, readonly DeliveryKind[]>> = {
  rangeAdd: ["projectile"],
  radiusAdd: ["aoe_burst", "ground_zone", "ground_line", "aura", "sky_strike"],
  projectileCountAdd: ["projectile", "sky_strike"],
  piercingAdd: ["projectile"],
  multiHitTicksAdd: ["melee_arc"],
  critChanceAdd: ["projectile", "melee_arc"],
  angleDegAdd: ["melee_arc"],
  knockbackAdd: ["melee_arc"],
  chainCountAdd: ["chain"],
  bounceCountAdd: ["projectile"],
  lineCountAdd: ["ground_line"],
  areaDurationAddS: ["ground_zone"],
  statusChanceAdd: [
    "projectile",
    "aoe_burst",
    "ground_zone",
    "ground_line",
    "sky_strike",
    "chain",
    "melee_arc",
  ],
  cooldownMult: [
    "projectile",
    "melee_arc",
    "aoe_burst",
    "aura",
    "ground_zone",
    "chain",
    "summon",
    "self_buff",
    "ground_line",
    "sky_strike",
  ],
};
