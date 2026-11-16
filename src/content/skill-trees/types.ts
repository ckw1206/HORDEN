/**
 * `content/skill-trees/types` — the tree record (`21` §2, `R-22.1`).
 */

import type { BuildStatKey } from "@/content/gear";
import type { ClassId } from "@/content/keys";
import type { Element } from "@/core/content-enums";

export type TreeNodeKind = "start" | "bud" | "bloom" | "heartwood";

/** One stat entry a node grants (`R-22.5`); `element` is set for `elementPct` only. */
export interface TreeEntry {
  readonly stat: BuildStatKey;
  readonly element?: Element;
  /** In the stat's own unit, sized by BP × the stat's `R-22.5` weight. */
  readonly value: number;
}

export interface TreeNode {
  readonly id: string;
  readonly kind: TreeNodeKind;
  readonly displayName: string;
  readonly nameZhHant?: string;
  /** Layout coordinates for the Tree screen only; no sim meaning. */
  readonly x: number;
  readonly y: number;
  /** Ids of the linked nodes; links are undirected, so each appears on both ends. */
  readonly links: readonly string[];
  /** Bud and bloom nodes only. */
  readonly entries?: readonly TreeEntry[];
  /** Heartwood nodes only: the `R-22.7` effect id. */
  readonly heartwoodId?: string;
}

export interface SkillTreeDef {
  readonly id: string;
  readonly classId: ClassId;
  readonly startNodeId: string;
  readonly nodes: readonly TreeNode[];
}

/** `node.kind === kind` as a type guard; the tree code branches through this, not on literals. */
export function isKind<N extends { readonly kind: TreeNodeKind }, K extends TreeNodeKind>(
  node: N,
  kind: K,
): node is N & { readonly kind: K } {
  return node.kind === kind;
}
