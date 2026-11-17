/**
 * `ui/hub/tree/tree-view` — the view-model of the Tree screen (`08` §16.3), built from one
 * class's tree record and its allocation. Node states: `allocated`, `allocatable` (linked to an
 * allocated node, `R-22.2`) and `locked`. Prices and refusals come from the `content` rules
 * (`R-22.3`), so the screen never re-derives a price. Heartwood effects are handed in as plain
 * data, so the screen needs no sim import.
 */

import {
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
}

export interface TreeNodeView {
  readonly id: string;
  readonly kind: TreeNodeKind;
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly state: TreeNodeState;
  readonly selected: boolean;
  readonly links: readonly string[];
}

export interface TreeCardView {
  readonly id: string;
  readonly name: string;
  readonly kind: TreeNodeKind;
  readonly state: TreeNodeState;
  readonly kindLabel: string;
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
  /** "n / TREE_POINTS_MAX". */
  readonly pointsText: string;
  readonly essenceBalance: number;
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

function cardFor(
  node: TreeNode,
  state: TreeNodeState,
  input: TreeInput,
  strings: TreeStrings,
  locale: Locale,
): TreeCardView {
  const name = pickLocalized(locale, node.displayName, node.nameZhHant);
  const text = cardLines(node, input, strings, locale);
  const base = {
    id: node.id,
    name,
    kind: node.kind,
    state,
    kindLabel: kindLabel(node.kind, strings),
    lines: text.lines,
    linesLabel: (node.heartwoodId === undefined ? "entries" : "effect") as "entries" | "effect",
    drawback: text.drawback,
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
  const stateOf = (node: TreeNode): TreeNodeState => {
    if (isKind(node, "start") || allocated.includes(node.id)) return "allocated";
    const linked = node.links.some((id) => id === tree.startNodeId || allocated.includes(id));
    return linked ? "allocatable" : "locked";
  };
  const nodes = tree.nodes.map((node): TreeNodeView => ({
    id: node.id,
    kind: node.kind,
    name: pickLocalized(locale, node.displayName, node.nameZhHant),
    x: node.x,
    y: node.y,
    state: stateOf(node),
    selected: node.id === input.selectedId,
    links: node.links,
  }));
  const selected = tree.nodes.find((node) => node.id === input.selectedId);
  const refund = respecRefund(input.spent);
  return {
    classId: tree.classId,
    classes: CLASS_DEFS.map((def) => ({
      id: def.id,
      name: pickLocalized(locale, def.displayName, def.nameZhHant),
      active: def.id === tree.classId,
    })),
    nodes,
    card:
      selected === undefined ? null : cardFor(selected, stateOf(selected), input, strings, locale),
    pointsText: `${formatNumber(allocated.length, locale)} / ${formatNumber(TREE_POINTS_MAX, locale)}`,
    essenceBalance: input.essenceBalance,
    refund,
    refundText: formatNumber(refund, locale),
    canRespec: allocated.length > 0,
  };
}

/**
 * Arrow-key navigation (`08` §10): the linked node whose direction from `fromId` best matches
 * `(dx, dy)` in screen terms (`dy` as the record's `y`, which the graph draws downward), or `null` when no
 * linked node lies within 90° of it. Ties break by the node's order in the record.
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

export interface GraphPoint {
  readonly x: number;
  readonly y: number;
}

export interface BranchLabel extends GraphPoint {
  readonly name: string;
}

export interface GraphLayout {
  readonly width: number;
  readonly height: number;
  /** Screen position of each node id, the record's layout scaled to fit. */
  readonly at: Readonly<Record<string, GraphPoint>>;
  readonly branches: readonly BranchLabel[];
}

/** The graph window's width in px (`08` §16.3). */
export const GRAPH_WIDTH = 830;
const GRAPH_HEIGHT = 470;
const GRAPH_PAD = 48;

/**
 * The tree at its layout coordinates (`y` up in the record, drawn downward so the first spoke runs toward the bottom) scaled to fit the graph window and
 * centred in it. Each spoke is named by its branch id, read from its first bud's id
 * (`<class>_<branch>_b1`), and the label sits beside the spoke's third node, away from the axis.
 */
export function graphLayout(nodes: readonly TreeNodeView[]): GraphLayout {
  let minX = 0;
  let maxX = 0;
  let minY = 0;
  let maxY = 0;
  for (const n of nodes) {
    minX = Math.min(minX, n.x);
    maxX = Math.max(maxX, n.x);
    minY = Math.min(minY, n.y);
    maxY = Math.max(maxY, n.y);
  }
  const scale = Math.min(
    (GRAPH_WIDTH - 2 * GRAPH_PAD) / Math.max(maxX - minX, 1),
    (GRAPH_HEIGHT - 2 * GRAPH_PAD) / Math.max(maxY - minY, 1),
  );
  const cx = GRAPH_WIDTH / 2 - ((minX + maxX) / 2) * scale;
  const cy = GRAPH_HEIGHT / 2 - ((minY + maxY) / 2) * scale;
  const at: Record<string, GraphPoint> = {};
  for (const n of nodes) at[n.id] = { x: cx + n.x * scale, y: cy + n.y * scale };
  const branches: BranchLabel[] = [];
  for (const n of nodes) {
    const match = /^[a-z]+_([a-z]+)_b3$/.exec(n.id);
    const point = at[n.id];
    if (match === null || point === undefined) continue;
    const word = match[1] as string;
    const side = n.x > 0 ? 1 : n.x < 0 ? -1 : 1;
    branches.push({
      name: word.charAt(0).toUpperCase() + word.slice(1),
      x: point.x + side * 24,
      y: point.y,
    });
  }
  return { width: GRAPH_WIDTH, height: GRAPH_HEIGHT, at, branches };
}
