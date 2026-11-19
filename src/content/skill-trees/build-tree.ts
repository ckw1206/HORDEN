/**
 * `content/skill-trees/build-tree` — expands a compact class spec (three directions, three
 * crossings) into the `SkillTreeDef` record of `21` §3 and `R-22.12`: the trunk, the two
 * branches, the keystone, the crossings between facing branches and the `R-22.5`-weighted
 * values. The load-time validator (`validate.ts`) checks the product, not the spec.
 */

import { BP_WEIGHT, type BuildStatKey } from "@/content/gear";
import type { ClassId } from "@/content/keys";
import type { Element } from "@/core/content-enums";
import { TREE_PASSIVE_MAX_RANK, TREE_PASSIVE_RANK_BP } from "./constants";
import type { SkillTreeDef, TreeBranch, TreeEntry, TreeNode, TreeTuning } from "./types";

export interface StatRef {
  readonly stat: BuildStatKey;
  readonly element?: Element;
}

interface Named {
  readonly name: string;
  readonly zh: string;
}

/** A passive: one stat, `TREE_PASSIVE_RANK_BP` per rank. */
export interface PassiveSpec extends Named, StatRef {}

/** A skill: tunings or a 12 BP bundle (`R-22.15`, `R-22.16`). */
export interface SkillSpec extends Named {
  readonly maxRank: number;
  readonly tunings?: readonly TreeTuning[];
  readonly bundle?: readonly (StatRef & { readonly bp: number })[];
}

/** The direction's signature skill (`R-22.17`). */
export interface SignatureSpec extends SkillSpec {
  readonly upgradeId: string;
}

export interface DirectionSpec {
  readonly id: string;
  readonly trunk: readonly [PassiveSpec, PassiveSpec, SignatureSpec];
  readonly a: readonly [PassiveSpec, SkillSpec, PassiveSpec];
  readonly b: readonly [PassiveSpec, SkillSpec, PassiveSpec];
  /** The keystone's heartwood id is also its node id (`R-22.7`). */
  readonly keystone: Named & { readonly id: string };
}

export interface CrossingSpec extends Named {
  readonly id: string;
  readonly bundle: readonly (StatRef & { readonly bp: number })[];
}

export interface TreeSpec {
  readonly classId: ClassId;
  readonly startName: string;
  readonly startNameZhHant: string;
  /** Three directions, in the tree's order. */
  readonly directions: readonly [DirectionSpec, DirectionSpec, DirectionSpec];
  /** Crossing `i` joins direction `i`'s `B2` and direction `i + 1`'s `A2` (wrapping). */
  readonly crossings: readonly [CrossingSpec, CrossingSpec, CrossingSpec];
}

function entryOf(ref: StatRef, bp: number): TreeEntry {
  const value = Math.round(bp * BP_WEIGHT[ref.stat] * 1e6) / 1e6;
  return ref.element === undefined
    ? { stat: ref.stat, value }
    : { stat: ref.stat, element: ref.element, value };
}

interface Draft {
  id: string;
  kind: TreeNode["kind"];
  displayName: string;
  nameZhHant: string;
  direction?: string;
  branch?: TreeBranch;
  links: string[];
  maxRank: number;
  entries?: readonly TreeEntry[];
  tunings?: readonly TreeTuning[];
  heartwoodId?: string;
  signatureUpgradeId?: string;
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
      links: [],
      maxRank: 0,
    },
  ];
  const byId = new Map<string, Draft>([[startId, drafts[0] as Draft]]);
  const add = (draft: Draft): Draft => {
    drafts.push(draft);
    byId.set(draft.id, draft);
    return draft;
  };
  const link = (a: string, b: string): void => {
    (byId.get(a) as Draft).links.push(b);
    (byId.get(b) as Draft).links.push(a);
  };
  const passive = (dir: string, slot: string, branch: TreeBranch, p: PassiveSpec): string => {
    const id = `${cls}_${dir}_${slot}`;
    add({
      id,
      kind: "passive",
      displayName: p.name,
      nameZhHant: p.zh,
      direction: dir,
      branch,
      links: [],
      maxRank: TREE_PASSIVE_MAX_RANK,
      entries: [entryOf(p, TREE_PASSIVE_RANK_BP)],
    });
    return id;
  };
  const skill = (dir: string, slot: string, branch: TreeBranch, s: SkillSpec): string => {
    const id = `${cls}_${dir}_${slot}`;
    const sig = (s as Partial<SignatureSpec>).upgradeId;
    add({
      id,
      kind: "skill",
      displayName: s.name,
      nameZhHant: s.zh,
      direction: dir,
      branch,
      links: [],
      maxRank: s.maxRank,
      ...(s.bundle === undefined ? {} : { entries: s.bundle.map((e) => entryOf(e, e.bp)) }),
      ...(s.tunings === undefined ? {} : { tunings: s.tunings }),
      ...(sig === undefined ? {} : { signatureUpgradeId: sig }),
    });
    return id;
  };
  const b2Of: string[] = [];
  const a2Of: string[] = [];
  for (const d of spec.directions) {
    const t1 = passive(d.id, "t1", "trunk", d.trunk[0]);
    const t2 = passive(d.id, "t2", "trunk", d.trunk[1]);
    const sig = skill(d.id, "sig", "trunk", d.trunk[2]);
    link(startId, t1);
    link(t1, t2);
    link(t2, sig);
    const a1 = passive(d.id, "a1", "a", d.a[0]);
    const a2 = skill(d.id, "a2", "a", d.a[1]);
    const a3 = passive(d.id, "a3", "a", d.a[2]);
    const b1 = passive(d.id, "b1", "b", d.b[0]);
    const b2 = skill(d.id, "b2", "b", d.b[1]);
    const b3 = passive(d.id, "b3", "b", d.b[2]);
    link(sig, a1);
    link(a1, a2);
    link(a2, a3);
    link(sig, b1);
    link(b1, b2);
    link(b2, b3);
    add({
      id: d.keystone.id,
      kind: "keystone",
      displayName: d.keystone.name,
      nameZhHant: d.keystone.zh,
      direction: d.id,
      branch: "key",
      links: [],
      maxRank: 1,
      heartwoodId: d.keystone.id,
    });
    link(a3, d.keystone.id);
    link(b3, d.keystone.id);
    a2Of.push(a2);
    b2Of.push(b2);
  }
  spec.crossings.forEach((c, i) => {
    add({
      id: `${cls}_x_${c.id}`,
      kind: "crossing",
      displayName: c.name,
      nameZhHant: c.zh,
      links: [],
      maxRank: 1,
      entries: c.bundle.map((e) => entryOf(e, e.bp)),
    });
    link(b2Of[i] as string, `${cls}_x_${c.id}`);
    link(`${cls}_x_${c.id}`, a2Of[(i + 1) % spec.directions.length] as string);
  });
  return {
    id: `${cls}_tree`,
    classId: cls,
    startNodeId: startId,
    directions: spec.directions.map((d) => d.id),
    nodes: drafts.map((d) => ({ ...d })),
  };
}
