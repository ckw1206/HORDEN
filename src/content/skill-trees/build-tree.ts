/**
 * `content/skill-trees/build-tree` — expands a compact class spec (branches, theme stats,
 * blooms, heartwoods) into the `SkillTreeDef` record of `21` §3.1: chain order, the start
 * links, the six cross-links, the layout and the `R-22.5`-weighted values. The load-time
 * validator (`validate.ts`) checks the product, not the spec.
 */

import { BP_WEIGHT, type BuildStatKey } from "@/content/gear";
import type { ClassId } from "@/content/keys";
import type { Element } from "@/core/content-enums";
import { TREE_BUD_BP } from "./constants";
import { statLabel } from "./labels";
import type { SkillTreeDef, TreeEntry, TreeNode } from "./types";

export interface StatRef {
  readonly stat: BuildStatKey;
  readonly element?: Element;
}

export interface BloomSpec {
  readonly name: string;
  readonly nameZhHant: string;
  readonly entries: readonly (StatRef & { readonly bp: number })[];
}

export interface BranchSpec {
  readonly id: string;
  /** Theme stats in rotation (`21` §3.2). */
  readonly theme: readonly StatRef[];
  readonly blooms: readonly BloomSpec[];
  /** Set on the two heartwood branches. */
  readonly heartwood?: { readonly id: string; readonly name: string; readonly nameZhHant: string };
}

export interface TreeSpec {
  readonly classId: ClassId;
  readonly startName: string;
  readonly startNameZhHant: string;
  /** Three branches, in table order. */
  readonly branches: readonly [BranchSpec, BranchSpec, BranchSpec];
}

/** `21` §3.1 — `b` bud, `l` bloom, `h` heartwood. */
const HEARTWOOD_CHAIN = "bbblbbblbbblbbh";
const PLAIN_CHAIN = "bbblbbbblb";
/** The layout unit vectors of `90° + 120° × i`; presentation only. */
const DIRECTIONS: readonly (readonly [number, number])[] = [
  [0, 1],
  [-0.866, -0.5],
  [0.866, -0.5],
];
/** The chain slots (`b` index) cross-linked between neighbouring branches (`21` §3.1). */
const CROSS_LINK_BUDS = [4, 8];

function entryOf(ref: StatRef, bp: number): TreeEntry {
  const weight = BP_WEIGHT[ref.stat];
  const value = Math.round(bp * weight * 1e6) / 1e6;
  return ref.element === undefined
    ? { stat: ref.stat, value }
    : { stat: ref.stat, element: ref.element, value };
}

interface Draft {
  id: string;
  kind: TreeNode["kind"];
  displayName: string;
  nameZhHant: string;
  x: number;
  y: number;
  links: string[];
  entries?: readonly TreeEntry[];
  heartwoodId?: string;
}

export function buildTree(spec: TreeSpec): SkillTreeDef {
  const cls = spec.classId;
  const startId = `${cls}_start`;
  const drafts: Draft[] = [
    {
      id: startId,
      kind: "start",
      displayName: spec.startName,
      nameZhHant: spec.startNameZhHant,
      x: 0,
      y: 0,
      links: [],
    },
  ];
  const byId = new Map<string, Draft>([[startId, drafts[0] as Draft]]);
  const budIds: string[][] = [];
  spec.branches.forEach((branch, bi) => {
    const chain = branch.heartwood === undefined ? PLAIN_CHAIN : HEARTWOOD_CHAIN;
    const dir = DIRECTIONS[bi] as readonly [number, number];
    const buds: string[] = [];
    let previous = startId;
    let bud = 0;
    let bloom = 0;
    for (let p = 0; p < chain.length; p++) {
      const slot = chain[p];
      let draft: Draft;
      if (slot === "b") {
        bud += 1;
        const ref = branch.theme[(bud - 1) % branch.theme.length] as StatRef;
        const label = statLabel(ref.stat, ref.element);
        draft = {
          id: `${cls}_${branch.id}_b${bud}`,
          kind: "bud",
          displayName: label.en,
          nameZhHant: label.zh,
          x: 0,
          y: 0,
          links: [],
          entries: [entryOf(ref, TREE_BUD_BP)],
        };
        buds.push(draft.id);
      } else if (slot === "l") {
        const spec2 = branch.blooms[bloom] as BloomSpec;
        bloom += 1;
        draft = {
          id: `${cls}_${branch.id}_l${bloom}`,
          kind: "bloom",
          displayName: spec2.name,
          nameZhHant: spec2.nameZhHant,
          x: 0,
          y: 0,
          links: [],
          entries: spec2.entries.map((e) => entryOf(e, e.bp)),
        };
      } else {
        const h = branch.heartwood as NonNullable<BranchSpec["heartwood"]>;
        draft = {
          id: h.id,
          kind: "heartwood",
          displayName: h.name,
          nameZhHant: h.nameZhHant,
          x: 0,
          y: 0,
          links: [],
          heartwoodId: h.id,
        };
      }
      draft.x = Math.round(dir[0] * (p + 1) * 1000) / 1000;
      draft.y = Math.round(dir[1] * (p + 1) * 1000) / 1000;
      drafts.push(draft);
      byId.set(draft.id, draft);
      link(byId, previous, draft.id);
      previous = draft.id;
    }
    budIds.push(buds);
  });
  for (let i = 0; i < 3; i++) {
    const a = budIds[i] as string[];
    const b = budIds[(i + 1) % 3] as string[];
    for (const k of CROSS_LINK_BUDS) link(byId, a[k - 1] as string, b[k - 1] as string);
  }
  return {
    id: `${cls}_tree`,
    classId: cls,
    startNodeId: startId,
    nodes: drafts.map((d) => ({ ...d })),
  };
}

function link(byId: Map<string, Draft>, a: string, b: string): void {
  (byId.get(a) as Draft).links.push(b);
  (byId.get(b) as Draft).links.push(a);
}
