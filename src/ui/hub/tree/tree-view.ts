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
  readonly kindLabel: string;
  /** Entries and heartwood lines in stat units, e.g. "+6% Attack Speed". */
  readonly lines: readonly string[];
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
): string[] {
  const lines: string[] = [];
  const heartwood = node.heartwoodId === undefined ? undefined : input.heartwoods[node.heartwoodId];
  for (const entry of [...(node.entries ?? []), ...(heartwood?.entries ?? [])]) {
    lines.push(formatEntry(entry, locale));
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
  return lines;
}

function cardFor(
  node: TreeNode,
  state: TreeNodeState,
  input: TreeInput,
  strings: TreeStrings,
  locale: Locale,
): TreeCardView {
  const name = pickLocalized(locale, node.displayName, node.nameZhHant);
  const base = { id: node.id, name, kindLabel: kindLabel(node.kind, strings) };
  const lines = cardLines(node, input, strings, locale);
  if (isKind(node, "start")) {
    return {
      ...base,
      lines,
      priceText: "—",
      allocateLabel: strings.reasonStart,
      canAllocate: false,
    };
  }
  if (state === "allocated") {
    return { ...base, lines, priceText: "—", allocateLabel: strings.allocated, canAllocate: false };
  }
  const check = checkAllocate(input.tree, input.allocated, node.id, input.essenceBalance);
  if (check.ok) {
    return {
      ...base,
      lines,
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
    lines,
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
 * `(dx, dy)` in screen terms (`dy` up is positive, as the layout's `y`), or `null` when no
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
