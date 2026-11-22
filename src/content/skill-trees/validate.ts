/**
 * `content/skill-trees/validate` — the load-time checks on the tree records (`21` §2,
 * `R-22.5`, `R-22.12` to `R-22.18`). Every failure names the tree, the node and the rule.
 * Pure: records in, issues out. `heartwoodIds` is the sim registry's key set, passed in
 * because content cannot import sim.
 */

import { ABILITY_DEFS } from "@/content/abilities";
import {
  ARROW_ATTRIBUTE_ACTIVE,
  arrowAttributeById,
  arrowAttributesOf,
} from "@/content/arrow-attributes";
import { classById } from "@/content/classes";
import { BP_WEIGHT } from "@/content/gear";
import { UPGRADE_DEFS } from "@/content/upgrades";
import {
  TREE_BUDGET_TOLERANCE,
  TREE_BUNDLE_BP,
  TREE_CROSSING_NODES,
  TREE_KEYSTONE_MIN_DEPTH,
  TREE_KEYSTONE_NODES,
  TREE_PASSIVE_MAX_RANK,
  TREE_PASSIVE_NODES,
  TREE_PASSIVE_RANK_BP,
  TREE_POINTS_MAX,
  TREE_SKILL_NODES,
} from "./constants";
import { nodeCost } from "./rules";
import {
  ATTRIBUTE_TUNING_FIELDS,
  isKind,
  TUNING_FIELD_DELIVERIES,
  type SkillTreeDef,
  type TreeBranch,
  type TreeNode,
  type TreeNodeKind,
} from "./types";

export interface TreeIssue {
  readonly file: string;
  readonly field: string;
  readonly ruleId: string;
  readonly message: string;
}

const KINDS: readonly Exclude<TreeNodeKind, "start">[] = [
  "passive",
  "skill",
  "crossing",
  "keystone",
];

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

/** The ability ids of a class's kit (`R-21.1`): its basic attack, its pool and every ultimate. */
function kitAbilityIds(classId: string): ReadonlySet<string> {
  const ids = new Set<string>();
  const def = classById(classId);
  if (def !== undefined) ids.add(def.basicAttackId);
  for (const upgrade of UPGRADE_DEFS) {
    if (upgrade.category !== "NewAbility" || upgrade.classIds === undefined) continue;
    if (!upgrade.classIds.includes(classId as never)) continue;
    for (const effect of upgrade.effects) if ("abilityId" in effect) ids.add(effect.abilityId);
  }
  for (const ability of ABILITY_DEFS) if (ability.isUltimate) ids.add(ability.id);
  return ids;
}

export function validateSkillTrees(
  trees: readonly SkillTreeDef[],
  heartwoodIds: readonly string[],
  cost: typeof nodeCost = nodeCost,
): readonly TreeIssue[] {
  const issues: TreeIssue[] = [];
  const abilityById = new Map(ABILITY_DEFS.map((a) => [a.id as string, a]));
  for (const tree of trees) {
    const file = `content/skill-trees/${tree.classId}.ts`;
    const add = (field: string, ruleId: string, message: string): void => {
      issues.push({ file, field, ruleId, message });
    };
    const byId: Record<string, TreeNode> = {};
    for (const node of tree.nodes) {
      if (byId[node.id] !== undefined)
        add(`nodes.${node.id}`, "R-22.12", `duplicate node id ${node.id}`);
      byId[node.id] = node;
    }
    const start = byId[tree.startNodeId];
    if (start === undefined || !isKind(start, "start")) {
      add("startNodeId", "R-22.12", `startNodeId ${tree.startNodeId} is not a start node`);
      continue;
    }
    const counts: Record<TreeNodeKind, number> = {
      start: 0,
      passive: 0,
      skill: 0,
      crossing: 0,
      keystone: 0,
    };
    for (const node of tree.nodes) counts[node.kind] += 1;
    const want: Record<TreeNodeKind, number> = {
      start: 1,
      passive: TREE_PASSIVE_NODES,
      skill: TREE_SKILL_NODES,
      crossing: TREE_CROSSING_NODES,
      keystone: TREE_KEYSTONE_NODES,
    };
    for (const kind of Object.keys(want) as TreeNodeKind[]) {
      if (counts[kind] !== want[kind])
        add("nodes", "R-22.12", `${counts[kind]} ${kind} nodes, need ${want[kind]}`);
    }
    if (tree.directions.length !== TREE_KEYSTONE_NODES)
      add(
        "directions",
        "R-22.12",
        `${tree.directions.length} directions, need ${TREE_KEYSTONE_NODES}`,
      );
    const kit = kitAbilityIds(tree.classId);
    for (const node of tree.nodes) {
      const at = `nodes.${node.id}`;
      for (let i = 0; i < node.links.length; i++) {
        const other = byId[node.links[i] as string];
        if (other === undefined)
          add(`${at}.links`, "R-22.12", `link ${String(node.links[i])} names no node of this tree`);
        else if (other.id === node.id) add(`${at}.links`, "R-22.12", "a node links to itself");
        else if (!other.links.includes(node.id))
          add(`${at}.links`, "R-22.12", `link to ${other.id} is not symmetric`);
        if (node.links.indexOf(node.links[i] as string) !== i)
          add(`${at}.links`, "R-22.12", `duplicate link ${String(node.links[i])}`);
      }
      validatePayload(node, add, heartwoodIds, kit, abilityById, tree);
    }
    const dist = distancesFrom(tree, tree.startNodeId);
    for (const node of tree.nodes) {
      const d = dist[node.id];
      if (d === undefined) add(`nodes.${node.id}`, "R-22.12", "not connected from the start node");
      else if (isKind(node, "keystone") && d < TREE_KEYSTONE_MIN_DEPTH) {
        add(
          `nodes.${node.id}`,
          "R-22.12",
          `keystone at distance ${d}, need at least ${TREE_KEYSTONE_MIN_DEPTH}`,
        );
      }
    }
    validateStructure(tree, byId, add);
    for (const direction of tree.directions) {
      const members = tree.nodes.filter((n) => n.direction === direction);
      const signatures = members.filter((n) => n.signatureUpgradeId !== undefined);
      if (members.length !== 10)
        add(`directions.${direction}`, "R-22.12", `${members.length} nodes, need 10`);
      if (signatures.length !== 1)
        add(`directions.${direction}`, "R-22.17", `${signatures.length} signature skills, need 1`);
    }
    // R-22.14, R-22.21: every price a node of each kind can cost, at every rank, must be
    // positive and finite.
    for (const kind of KINDS) {
      scan: for (let rank = 1; rank <= TREE_PASSIVE_MAX_RANK; rank++) {
        for (let n = 0; n < TREE_POINTS_MAX; n++) {
          const price = cost(kind, n, rank);
          if (!(price > 0 && Number.isFinite(price))) {
            add(
              `cost.${kind}`,
              rank > 2 ? "R-22.21" : "R-22.14",
              `cost of rank ${rank} of a ${kind} at n=${n} is not positive and finite`,
            );
            break scan;
          }
        }
      }
    }
  }
  return issues;
}

/** The slots of a direction's non-keystone nodes, as the id suffix and the branch they sit on (`R-22.12`). */
const DIRECTION_SLOTS: readonly (readonly [string, TreeBranch])[] = [
  ["t1", "trunk"],
  ["t2", "trunk"],
  ["sig", "trunk"],
  ["a1", "a"],
  ["a2", "a"],
  ["a3", "a"],
  ["b1", "b"],
  ["b2", "b"],
  ["b3", "b"],
];

/** The links `R-22.12` requires inside a direction, by slot; `k` is the keystone. */
const DIRECTION_LINKS: readonly (readonly [string, string])[] = [
  ["t1", "t2"],
  ["t2", "sig"],
  ["sig", "a1"],
  ["a1", "a2"],
  ["a2", "a3"],
  ["sig", "b1"],
  ["b1", "b2"],
  ["b2", "b3"],
  ["a3", "k"],
  ["b3", "k"],
];

/**
 * The shape the Tree screen's layout reads (`R-22.12`, `R-22.15`, `R-22.17`): every direction
 * node's id ends in a known slot that matches its branch, the trunk chain from the start, the
 * two branches leaving `SIG`, the keystone on `A3` and `B3`, the signature on `SIG`, a bundle
 * skill of one rank, and crossing `i` joining `B2(i)` to `A2(i + 1)` with two stats.
 */
function validateStructure(
  tree: SkillTreeDef,
  byId: Readonly<Record<string, TreeNode>>,
  add: (field: string, ruleId: string, message: string) => void,
): void {
  const slotNode = (direction: string, slot: string): TreeNode | undefined => {
    if (slot !== "k") return byId[`${tree.classId}_${direction}_${slot}`];
    return tree.nodes.find((n) => n.direction === direction && isKind(n, "keystone"));
  };
  const linked = (a: TreeNode, b: TreeNode): boolean => a.links.includes(b.id);
  for (const node of tree.nodes) {
    const at = `nodes.${node.id}`;
    if (isKind(node, "skill") && node.entries !== undefined && node.maxRank !== 1)
      add(`${at}.maxRank`, "R-22.15", `a bundle skill holds one rank, not ${node.maxRank}`);
    if (node.direction === undefined || isKind(node, "keystone")) continue;
    const prefix = `${tree.classId}_${node.direction}_`;
    const slot = DIRECTION_SLOTS.find(([suffix]) => node.id === prefix + suffix);
    if (slot === undefined)
      add(`${at}.id`, "R-22.12", `id must be ${prefix}<slot>, slot one of t1 t2 sig a1-a3 b1-b3`);
    else if (node.branch !== slot[1])
      add(
        `${at}.branch`,
        "R-22.12",
        `slot ${slot[0]} sits on branch ${slot[1]}, not ${String(node.branch)}`,
      );
    if (node.signatureUpgradeId !== undefined && slot?.[0] !== "sig")
      add(`${at}.signatureUpgradeId`, "R-22.17", "the signature sits on the direction's SIG node");
  }
  const start = byId[tree.startNodeId] as TreeNode;
  tree.directions.forEach((direction, i) => {
    const field = `directions.${direction}`;
    for (const [suffix] of DIRECTION_SLOTS)
      if (slotNode(direction, suffix) === undefined)
        add(field, "R-22.12", `no ${suffix} node (${tree.classId}_${direction}_${suffix})`);
    const t1 = slotNode(direction, "t1");
    if (t1 !== undefined && !linked(start, t1))
      add(field, "R-22.12", `the start node does not link to ${t1.id}`);
    for (const [from, to] of DIRECTION_LINKS) {
      const a = slotNode(direction, from);
      const b = slotNode(direction, to);
      if (a !== undefined && b !== undefined && !linked(a, b))
        add(field, "R-22.12", `${from.toUpperCase()} does not link to ${to.toUpperCase()}`);
    }
    const sig = slotNode(direction, "sig");
    if (sig !== undefined && sig.signatureUpgradeId === undefined)
      add(field, "R-22.17", "the SIG node carries no signature");
    const crossing = tree.nodes.filter((n) => isKind(n, "crossing"))[i];
    if (crossing === undefined) return;
    const at = `nodes.${crossing.id}`;
    const b2 = slotNode(direction, "b2");
    const a2 = slotNode(tree.directions[(i + 1) % tree.directions.length] as string, "a2");
    const ends = [b2?.id, a2?.id];
    if (
      crossing.links.length !== 2 ||
      !ends.every((id) => id !== undefined && crossing.links.includes(id))
    )
      add(
        `${at}.links`,
        "R-22.12",
        `crossing ${i} must link exactly ${String(ends[0])} and ${String(ends[1])}`,
      );
    if (crossing.direction !== undefined)
      add(`${at}.direction`, "R-22.13", "a crossing belongs to no direction");
    const stats = new Set((crossing.entries ?? []).map((e) => `${e.stat}:${e.element ?? ""}`));
    if ((crossing.entries ?? []).length !== 2 || stats.size !== 2)
      add(`${at}.entries`, "R-22.15", "a crossing's bundle is two stats");
  });
}

function validatePayload(
  node: TreeNode,
  add: (field: string, ruleId: string, message: string) => void,
  heartwoodIds: readonly string[],
  kit: ReadonlySet<string>,
  abilityById: ReadonlyMap<string, (typeof ABILITY_DEFS)[number]>,
  tree: SkillTreeDef,
): void {
  const at = `nodes.${node.id}`;
  const hasEntries = node.entries !== undefined && node.entries.length > 0;
  const hasTunings = node.tunings !== undefined && node.tunings.length > 0;
  const wantMax = isKind(node, "start")
    ? 0
    : isKind(node, "passive")
      ? TREE_PASSIVE_MAX_RANK
      : null;
  if (wantMax !== null && node.maxRank !== wantMax)
    add(`${at}.maxRank`, "R-22.13", `${node.kind} max rank ${node.maxRank}, need ${wantMax}`);
  if (wantMax === null && (node.maxRank < 1 || node.maxRank > 2 || !Number.isInteger(node.maxRank)))
    add(`${at}.maxRank`, "R-22.13", `${node.kind} max rank ${node.maxRank}, need 1 or 2`);
  if (isKind(node, "keystone") || isKind(node, "crossing")) {
    if (node.maxRank !== 1) add(`${at}.maxRank`, "R-22.13", `${node.kind} holds one rank`);
  }
  // Payload shape per kind (R-22.15, R-22.16, R-22.7).
  if (isKind(node, "passive") && !(hasEntries && node.entries?.length === 1 && !hasTunings))
    add(`${at}.entries`, "R-22.15", "a passive carries exactly one entry and no tunings");
  if (isKind(node, "crossing") && !(hasEntries && !hasTunings))
    add(`${at}.entries`, "R-22.15", "a crossing carries a bundle and no tunings");
  if (isKind(node, "skill") && hasEntries === hasTunings)
    add(
      `${at}.entries`,
      "R-22.15",
      "a skill carries a bundle or tunings, not both and not neither",
    );
  if (isKind(node, "keystone") && (hasEntries || hasTunings))
    add(`${at}.entries`, "R-22.15", "a keystone carries only its heartwood");
  if (isKind(node, "start") && (hasEntries || hasTunings || node.links.length === 0))
    add(`${at}.entries`, "R-22.12", "the start node carries no payload and links to the trunks");
  if (isKind(node, "keystone") !== (node.heartwoodId !== undefined)) {
    add(
      `${at}.heartwoodId`,
      "R-22.7",
      `${node.kind} node ${node.heartwoodId === undefined ? "has no" : "must not have"} heartwoodId`,
    );
  }
  if (node.heartwoodId !== undefined && !heartwoodIds.includes(node.heartwoodId)) {
    add(`${at}.heartwoodId`, "R-22.7", `heartwood ${node.heartwoodId} is not in the registry`);
  }
  if (node.signatureUpgradeId !== undefined) {
    const upgrade = UPGRADE_DEFS.find((u) => u.id === node.signatureUpgradeId);
    const grants =
      upgrade?.category === "NewAbility" &&
      upgrade.classIds?.includes(tree.classId as never) === true;
    if (!grants || !isKind(node, "skill"))
      add(
        `${at}.signatureUpgradeId`,
        "R-22.17",
        `${node.signatureUpgradeId} is not a NewAbility upgrade of ${tree.classId}'s pool on a skill`,
      );
  }
  // Tunings (R-22.16).
  for (const tuning of node.tunings ?? []) {
    const attributeIds = tuning.attributeIds ?? [];
    if (tuning.abilityIds.length === 0 && attributeIds.length === 0)
      add(`${at}.tunings`, "R-22.16", "a tuning names no ability");
    if (tuning.abilityIds.length > 0 && attributeIds.length > 0)
      add(`${at}.tunings`, "R-22.23", "a tuning names abilities or attributes, not both");
    // R-22.23: an attribute target is an attribute of the tree's class, or "active".
    for (const id of attributeIds) {
      const attribute = arrowAttributeById(id);
      if (id !== ARROW_ATTRIBUTE_ACTIVE && attribute?.classId !== tree.classId)
        add(`${at}.tunings`, "R-22.23", `attribute ${id} is not an attribute of ${tree.classId}`);
      if (id === ARROW_ATTRIBUTE_ACTIVE && arrowAttributesOf(tree.classId).length === 0)
        add(`${at}.tunings`, "R-22.23", `${tree.classId} has no attribute to be active`);
      if (!ATTRIBUTE_TUNING_FIELDS.includes(tuning.field))
        add(`${at}.tunings`, "R-22.23", `${tuning.field} is not an attribute tuning field`);
    }
    for (const id of tuning.abilityIds) {
      const ability = abilityById.get(id);
      if (ability === undefined) {
        add(`${at}.tunings`, "R-22.16", `ability ${id} does not exist`);
        continue;
      }
      if (!kit.has(id))
        add(`${at}.tunings`, "R-22.16", `ability ${id} is not in ${tree.classId}'s kit`);
      if (!TUNING_FIELD_DELIVERIES[tuning.field].includes(ability.deliveryKind))
        add(
          `${at}.tunings`,
          "R-22.16",
          `${tuning.field} is not honoured by ${ability.deliveryKind} (${id})`,
        );
    }
    if (
      tuning.field === "cooldownMult"
        ? !(tuning.value > 0 && tuning.value < 1)
        : !(tuning.value > 0)
    )
      add(`${at}.tunings`, "R-22.16", `${tuning.field} value ${tuning.value} is out of range`);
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
  const budget = isKind(node, "passive") ? TREE_PASSIVE_RANK_BP : TREE_BUNDLE_BP;
  if (Math.abs(bp - budget) > TREE_BUDGET_TOLERANCE)
    add(`${at}.entries`, "R-22.15", `entries sum to ${bp} BP, need ${budget}`);
}
