/**
 * `ui/hub/tree/tree-view` — the view-model of the Tree screen (`08` §16.3), built from one
 * class's tree record and its allocation. Node states: `allocated`, `allocatable` (linked to an
 * allocated node, `R-22.2`) and `locked`. Prices and refusals come from the `content` rules
 * (`R-22.3`), so the screen never re-derives a price. Heartwood effects are handed in as plain
 * data, so the screen needs no sim import.
 */

import {
  branchLabel,
  checkAllocate,
  isKind,
  respecRefund,
  statLabel,
  TREE_POINTS_MAX,
  type SkillTreeDef,
  type TreeEntry,
  type TreeNode,
  type TreeNodeKind,
} from "@/content/skill-trees";
import { CLASS_DEFS } from "@/content/classes";
import { DEFAULT_LOCALE, formatNumber, pickLocalized, type Locale } from "../../root/kit";
import { nodeIcon, statGlyphKey, type NodeIcon } from "./tree-icons";
import {
  layoutTree,
  type LayoutNode,
  type Orientation,
  type Tier,
  type TreeLayout,
} from "./tree-layout";
import { treeStrings, type TreeStrings } from "./tree-strings";

export type TreeNodeState = "allocated" | "allocatable" | "locked";

/** A heartwood effect as the screen needs it (the sim registry's record satisfies this). */
export interface HeartwoodInfo {
  readonly entries: readonly TreeEntry[];
  readonly projectileCountAdd: number;
  readonly statusDurationMult: number;
}

export interface TreeInput {
  readonly tree: SkillTreeDef;
  /** Allocated node ids, the start node excluded (`R-22.2`). */
  readonly allocated: readonly string[];
  /** `R-22.4` — the Essence this class's allocations cost. */
  readonly spent: number;
  readonly essenceBalance: number;
  readonly selectedId: string | null;
  readonly heartwoods: Readonly<Record<string, HeartwoodInfo>>;
  /** Depth runs down the screen (`down`, portrait) or across it (`across`, landscape). */
  readonly orientation?: Orientation;
}

export interface TreeNodeView {
  readonly id: string;
  readonly kind: TreeNodeKind;
  /** The free start node: always held, so it has no rank counter and no tick. */
  readonly isStart: boolean;
  readonly tier: Tier;
  readonly name: string;
  /** Screen-space layout position and radius, world px (`tree-layout`). */
  readonly x: number;
  readonly y: number;
  readonly r: number;
  /** The lane's left-to-right index; `-1` for the start node. */
  readonly lane: number;
  readonly state: TreeNodeState;
  readonly selected: boolean;
  readonly links: readonly string[];
  readonly icon: NodeIcon;
  /** Rank held and the most it can reach: every node of this tree has one rank (`R-22.2`). */
  readonly rank: number;
  readonly maxRank: number;
}

/** One core growth direction (`21` §3.2). */
export interface LaneView {
  readonly index: number;
  readonly name: string;
  /** The theme stats in rotation, shown names, e.g. "Attack Speed · Crit Rate". */
  readonly theme: string;
  readonly owned: number;
  readonly total: number;
}

export interface Prerequisite {
  readonly id: string;
  readonly name: string;
  readonly met: boolean;
}

export interface TreeCardView {
  readonly id: string;
  readonly name: string;
  readonly kind: TreeNodeKind;
  readonly state: TreeNodeState;
  readonly kindLabel: string;
  readonly icon: NodeIcon;
  readonly rank: number;
  readonly maxRank: number;
  /** What the node is, in one sentence (no numbers; the numbers are `lines`). */
  readonly description: string;
  /** The lane this node belongs to, or `""` for the start node. */
  readonly laneName: string;
  /** Linked nodes; allocating needs at least one of them allocated (`R-22.2`). */
  readonly prerequisites: readonly Prerequisite[];
  /** Entries and heartwood effect lines in stat units, e.g. "+6% Attack Speed". */
  readonly lines: readonly string[];
  /** The label over `lines`: "Effect" for a heartwood, "Entries" for the rest. */
  readonly linesLabel: "effect" | "entries";
  /** A heartwood's negative entries (`R-22.7`), one per line; empty for every other node. */
  readonly drawback: readonly string[];
  /** The price as shown; "—" for an allocated node or the start node. */
  readonly priceText: string;
  /** The Allocate control's label: "Allocate", "Allocated" or the refusal reason. */
  readonly allocateLabel: string;
  readonly canAllocate: boolean;
  /** An allocated node other than the start: shows the disabled Refund node control (`R-22.4`). */
  readonly showRefund: boolean;
}

export interface ClassTabView {
  readonly id: string;
  readonly name: string;
  readonly active: boolean;
}

export interface TreeView {
  readonly classId: SkillTreeDef["classId"];
  /** The class switcher, in roster order (`R-20.1`). */
  readonly classes: readonly ClassTabView[];
  readonly nodes: readonly TreeNodeView[];
  readonly card: TreeCardView | null;
  readonly lanes: readonly LaneView[];
  readonly layout: TreeLayout;
  /** Allocated nodes besides the start node, and the most a class may hold (`R-22.2`). */
  readonly pointsUsed: number;
  readonly pointsMax: number;
  readonly pointsLeft: number;
  /** "n / TREE_POINTS_MAX". */
  readonly pointsText: string;
  readonly essenceBalance: number;
  /** `R-22.4` — the Essence this class's allocations cost so far. */
  readonly spent: number;
  /** `R-22.4` — the Essence a reset returns now. */
  readonly refund: number;
  readonly refundText: string;
  readonly canRespec: boolean;
}

/** Stat keys whose value is in the stat's own unit, not a fraction (`R-22.5`). */
const UNIT_SUFFIX: Readonly<Record<string, string>> = {
  maxHealthFlat: " HP",
  healthRegenPerSecond: " HP/s",
};

export function formatEntry(entry: TreeEntry, locale: Locale): string {
  const label = statLabel(entry.stat, entry.element);
  const name = pickLocalized(locale, label.en, label.zh);
  const sign = entry.value < 0 ? "−" : "+";
  const abs = Math.abs(entry.value);
  const suffix = UNIT_SUFFIX[entry.stat];
  const amount =
    suffix === undefined
      ? `${formatNumber(Math.round(abs * 10000) / 100, locale)}%`
      : `${formatNumber(Math.round(abs * 100) / 100, locale)}${suffix}`;
  return `${sign}${amount} ${name}`;
}

function kindLabel(kind: TreeNodeKind, strings: TreeStrings): string {
  if (kind === "start") return strings.kindStart;
  if (kind === "bud") return strings.kindBud;
  if (kind === "bloom") return strings.kindBloom;
  return strings.kindHeartwood;
}

function cardLines(
  node: TreeNode,
  input: TreeInput,
  strings: TreeStrings,
  locale: Locale,
): { readonly lines: string[]; readonly drawback: string[] } {
  const lines: string[] = [];
  const drawback: string[] = [];
  const heartwood = node.heartwoodId === undefined ? undefined : input.heartwoods[node.heartwoodId];
  for (const entry of node.entries ?? []) lines.push(formatEntry(entry, locale));
  for (const entry of heartwood?.entries ?? []) {
    (entry.value < 0 ? drawback : lines).push(formatEntry(entry, locale));
  }
  if (heartwood !== undefined) {
    if (heartwood.projectileCountAdd !== 0) {
      lines.push(`+${heartwood.projectileCountAdd} ${strings.projectiles}`);
    }
    if (heartwood.statusDurationMult !== 1) {
      lines.push(
        `×${formatNumber(heartwood.statusDurationMult, locale)} ${strings.statusDuration}`,
      );
    }
  }
  return { lines, drawback };
}

function describe(kind: TreeNodeKind, strings: TreeStrings): string {
  if (kind === "start") return strings.descStart;
  if (kind === "bud") return strings.descBud;
  if (kind === "bloom") return strings.descBloom;
  return strings.descHeartwood;
}

function laneName(branchId: string | null, locale: Locale): string {
  if (branchId === null) return "";
  const label = branchLabel(branchId);
  return pickLocalized(locale, label.en, label.zh);
}

const layoutCache = new WeakMap<SkillTreeDef, Map<string, TreeLayout>>();

/** The layout of `tree`, built once per orientation and language (it is pure of the allocation). */
function layoutFor(tree: SkillTreeDef, orientation: Orientation, locale: Locale): TreeLayout {
  let byKey = layoutCache.get(tree);
  if (byKey === undefined) {
    byKey = new Map();
    layoutCache.set(tree, byKey);
  }
  const key = `${orientation}|${locale}`;
  let layout = byKey.get(key);
  if (layout === undefined) {
    layout = layoutTree(tree, orientation, namesFor(tree, locale));
    byKey.set(key, layout);
  }
  return layout;
}

function namesFor(tree: SkillTreeDef, locale: Locale) {
  return {
    node: (id: string) => {
      const n = tree.nodes.find((x) => x.id === id) as TreeNode;
      return pickLocalized(locale, n.displayName, n.nameZhHant);
    },
    lane: (branchId: string | null) => laneName(branchId, locale),
  };
}

function cardFor(
  node: TreeNode,
  state: TreeNodeState,
  input: TreeInput,
  strings: TreeStrings,
  locale: Locale,
  laneTitle: string,
): TreeCardView {
  const name = pickLocalized(locale, node.displayName, node.nameZhHant);
  const text = cardLines(node, input, strings, locale);
  const base = {
    id: node.id,
    name,
    kind: node.kind,
    state,
    kindLabel: kindLabel(node.kind, strings),
    icon: nodeIcon(input.tree, node),
    rank: state === "allocated" ? 1 : 0,
    maxRank: 1,
    description: describe(node.kind, strings),
    laneName: laneTitle,
    prerequisites: isKind(node, "start")
      ? []
      : node.links.map((id) => {
          const other = input.tree.nodes.find((n) => n.id === id) as TreeNode;
          return {
            id,
            name: pickLocalized(locale, other.displayName, other.nameZhHant),
            met: id === input.tree.startNodeId || input.allocated.includes(id),
          };
        }),
    lines: text.lines,
    linesLabel: (node.heartwoodId === undefined ? "entries" : "effect") as "entries" | "effect",
    drawback: text.drawback,
    showRefund: state === "allocated" && !isKind(node, "start"),
  };
  if (isKind(node, "start")) {
    return {
      ...base,
      priceText: "—",
      allocateLabel: strings.reasonStart,
      canAllocate: false,
    };
  }
  if (state === "allocated") {
    return { ...base, priceText: "—", allocateLabel: strings.allocated, canAllocate: false };
  }
  const check = checkAllocate(input.tree, input.allocated, node.id, input.essenceBalance);
  if (check.ok) {
    return {
      ...base,
      priceText: formatNumber(check.cost, locale),
      allocateLabel: strings.allocate,
      canAllocate: true,
    };
  }
  const price = state === "allocatable" ? priceOf(node, input) : null;
  const reasons: Readonly<Record<typeof check.reason, string>> = {
    UNKNOWN_NODE: strings.reasonNotLinked,
    ALREADY_ALLOCATED: strings.allocated,
    NOT_LINKED: strings.reasonNotLinked,
    POINTS_MAX: strings.reasonPointsMax,
    INSUFFICIENT_ESSENCE: `${strings.reasonNeedPrefix} ${formatNumber(price ?? 0, locale)} ${strings.reasonNeedSuffix}`,
  };
  return {
    ...base,
    priceText: price === null ? "—" : formatNumber(price, locale),
    allocateLabel: reasons[check.reason],
    canAllocate: false,
  };
}

/** The price of `node` as if the balance were unlimited (for a "Need N" reason). */
function priceOf(node: TreeNode, input: TreeInput): number | null {
  const check = checkAllocate(input.tree, input.allocated, node.id, Number.POSITIVE_INFINITY);
  return check.ok ? check.cost : null;
}

export function buildTreeView(input: TreeInput, locale: Locale = DEFAULT_LOCALE): TreeView {
  const strings = treeStrings(locale);
  const { tree, allocated } = input;
  const layout = layoutFor(tree, input.orientation ?? "down", locale);
  const stateOf = (node: TreeNode): TreeNodeState => {
    if (isKind(node, "start") || allocated.includes(node.id)) return "allocated";
    const linked = node.links.some((id) => id === tree.startNodeId || allocated.includes(id));
    return linked ? "allocatable" : "locked";
  };
  const nodes = tree.nodes.map((node): TreeNodeView => {
    const at = layout.nodes[node.id] as LayoutNode;
    const state = stateOf(node);
    return {
      id: node.id,
      kind: node.kind,
      isStart: isKind(node, "start"),
      tier: at.tier,
      name: pickLocalized(locale, node.displayName, node.nameZhHant),
      x: at.x,
      y: at.y,
      r: at.r,
      lane: at.lane,
      state,
      selected: node.id === input.selectedId,
      links: node.links,
      icon: nodeIcon(tree, node),
      rank: state === "allocated" ? 1 : 0,
      maxRank: 1,
    };
  });
  const lanes = layout.lanes.map((lane): LaneView => {
    const members = tree.nodes.filter((n) => lane.nodeIds.includes(n.id));
    const stats: string[] = [];
    for (const n of members) {
      if (!isKind(n, "bud")) continue;
      const entry = (n.entries ?? [])[0];
      if (entry === undefined) continue;
      const label = statLabel(entry.stat, entry.element);
      const text = pickLocalized(locale, label.en, label.zh);
      if (!stats.includes(text) && stats.length < 3) stats.push(text);
    }
    return {
      index: lane.index,
      name: laneName(lane.branchId, locale),
      theme: stats.join(" · "),
      owned: members.filter((n) => allocated.includes(n.id)).length,
      total: members.length,
    };
  });
  const selected = tree.nodes.find((node) => node.id === input.selectedId);
  const refund = respecRefund(input.spent);
  const laneOf = (id: string): string => lanes[layout.nodes[id]?.lane ?? -1]?.name ?? "";
  return {
    classId: tree.classId,
    classes: CLASS_DEFS.map((def) => ({
      id: def.id,
      name: pickLocalized(locale, def.displayName, def.nameZhHant),
      active: def.id === tree.classId,
    })),
    nodes,
    lanes,
    layout,
    card:
      selected === undefined
        ? null
        : cardFor(selected, stateOf(selected), input, strings, locale, laneOf(selected.id)),
    pointsUsed: allocated.length,
    pointsMax: TREE_POINTS_MAX,
    pointsLeft: Math.max(0, TREE_POINTS_MAX - allocated.length),
    pointsText: `${formatNumber(allocated.length, locale)} / ${formatNumber(TREE_POINTS_MAX, locale)}`,
    essenceBalance: input.essenceBalance,
    spent: input.spent,
    refund,
    refundText: formatNumber(refund, locale),
    canRespec: allocated.length > 0,
  };
}

/**
 * Arrow-key navigation (`08` §10): the linked node whose direction from `fromId` best matches
 * `(dx, dy)` in screen terms, or `null` when no linked node lies within 90° of it. Ties break
 * by the node's order in the record.
 */
export function neighbourInDirection(
  view: TreeView,
  fromId: string,
  dx: number,
  dy: number,
): string | null {
  const from = view.nodes.find((n) => n.id === fromId);
  if (from === undefined) return null;
  let best: string | null = null;
  let bestScore = 0;
  for (const id of from.links) {
    const to = view.nodes.find((n) => n.id === id);
    if (to === undefined) continue;
    const vx = to.x - from.x;
    const vy = to.y - from.y;
    const score = (vx * dx + vy * dy) / Math.hypot(vx, vy);
    if (score > bestScore) {
      bestScore = score;
      best = id;
    }
  }
  return best;
}

/**
 * The node the card shows before the player picks one: the first node of the record that is
 * linked to the allocation and not yet allocated (`R-22.2`), else the start node.
 */
export function defaultSelection(tree: SkillTreeDef, allocated: readonly string[]): string {
  const held = (id: string): boolean => id === tree.startNodeId || allocated.includes(id);
  const next = tree.nodes.find((n) => !held(n.id) && n.links.some(held));
  return next?.id ?? tree.startNodeId;
}

export { statGlyphKey };
