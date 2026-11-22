/**
 * `ui/hub/tree/tree-view` — the view-model of the Tree screen (`08` §16.3), built from one
 * class's tree record and its allocation (node id to rank). Node states: `allocated` (rank at
 * least 1, or the start node), `allocatable` (rank 0 and linked to a held node, `R-22.13`) and
 * `locked`. Prices and refusals come from the `content` rules (`R-22.14`), so the screen never
 * re-derives a price. Heartwood effects are handed in as plain data, so the screen needs no
 * sim import.
 */

import { ABILITY_DEFS } from "@/content/abilities";
import { ARROW_ATTRIBUTE_ACTIVE, arrowAttributeById } from "@/content/arrow-attributes";
import { CLASS_DEFS } from "@/content/classes";
import {
  checkAllocate,
  directionLabel,
  directionPoints,
  guaranteedSignatures,
  isKind,
  pointsHeld,
  rankGate,
  rankOf,
  respecRefund,
  statLabel,
  TREE_GUARANTEE_MAX,
  TREE_KEYSTONE_GATE,
  TREE_POINTS_MAX,
  type SkillTreeDef,
  type TreeAllocation,
  type TreeEntry,
  type TreeNode,
  type TreeNodeKind,
  type TreeTuning,
  type TuningField,
} from "@/content/skill-trees";
import { UPGRADE_DEFS } from "@/content/upgrades";
import { DEFAULT_LOCALE, formatNumber, pickLocalized, type Locale } from "../../root/kit";
import { nodeIcon, statGlyphKey, type NodeIcon } from "./tree-icons";
import {
  focusLayout,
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
  /** Ranks held by node id, the start node excluded (`R-22.13`). */
  readonly allocated: TreeAllocation;
  /** `R-22.4` — the Essence this class's allocations cost. */
  readonly spent: number;
  readonly essenceBalance: number;
  readonly selectedId: string | null;
  readonly heartwoods: Readonly<Record<string, HeartwoodInfo>>;
  /** Depth runs down the screen (`down`, portrait) or across it (`across`, landscape). */
  readonly orientation?: Orientation;
  /** Show only this direction (the phone view), or every direction when absent. */
  readonly focusLane?: number | undefined;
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
  /** The direction's index; `-1` for the start node and crossings. */
  readonly lane: number;
  readonly state: TreeNodeState;
  /** Every rank held. */
  readonly maxed: boolean;
  readonly selected: boolean;
  readonly links: readonly string[];
  readonly icon: NodeIcon;
  readonly rank: number;
  readonly maxRank: number;
}

/** One core growth direction (`21` §3). */
export interface LaneView {
  readonly index: number;
  readonly directionId: string;
  readonly name: string;
  readonly fantasy: string;
  /** Points held in the direction and the most it can hold. */
  readonly points: number;
  readonly maxPoints: number;
  /**
   * The direction's signature ability is guaranteed: its signature skill is held and the
   * direction is among the first `TREE_GUARANTEE_MAX` invested ones in `R-22.17`'s order.
   */
  readonly guaranteed: boolean;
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
  /** The direction this node belongs to, or `""` for the start node and crossings. */
  readonly laneName: string;
  /** Linked nodes; buying needs at least one of them held (`R-22.13`). */
  readonly prerequisites: readonly Prerequisite[];
  /** A keystone's gate: points needed in its direction and held (`R-22.13`), or `null`. */
  readonly gate: { readonly need: number; readonly have: number } | null;
  /** The ability a signature skill guarantees in the first level-up offer (`R-22.17`), or `null`. */
  readonly signature: string | null;
  /** One rank's effect lines in the stat's own units, e.g. "+6% Attack Speed". */
  readonly lines: readonly string[];
  /** The label over `lines`: "Effect" for a keystone, "Per rank" when the node has ranks, else "Entries". */
  readonly linesLabel: "effect" | "entries" | "perRank";
  /** A keystone's negative entries (`R-22.7`), one per line; empty for every other node. */
  readonly drawback: readonly string[];
  /** The next point's price as shown; "—" for the start node or a node at its last rank. */
  readonly priceText: string;
  /** The Allocate control's label: "Allocate", "Rank up", "Maxed" or the refusal reason. */
  readonly allocateLabel: string;
  readonly canAllocate: boolean;
  /** A held node other than the start: shows the disabled Refund node control (`R-22.4`). */
  readonly showRefund: boolean;
}

export interface ClassTabView {
  readonly id: string;
  /** The class's hero name (`ClassDef.heroName`, `DECISIONS.md` D-562). */
  readonly name: string;
  /** The class name, shown under the hero name as its role. */
  readonly role: string;
  readonly active: boolean;
}

export interface TreeView {
  readonly classId: SkillTreeDef["classId"];
  /** The class switcher, in roster order (`R-20.1`). */
  readonly classes: readonly ClassTabView[];
  readonly nodes: readonly TreeNodeView[];
  readonly lanes: readonly LaneView[];
  readonly layout: TreeLayout;
  /** The one direction shown, or `null` when every direction is. */
  readonly focusLane: number | null;
  readonly card: TreeCardView | null;
  /** Points held and the most a class may hold (`R-22.13`). */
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

/** The string key and shown number of one tuning step (`R-22.16`). */
function tuningNumber(tuning: TreeTuning, locale: Locale): string {
  const v = tuning.value;
  if (tuning.field === "cooldownMult") return formatNumber(Math.round((1 - v) * 100), locale);
  if (tuning.field === "statusChanceAdd" || tuning.field === "critChanceAdd")
    return formatNumber(Math.round(v * 100), locale);
  return formatNumber(Math.round(v * 100) / 100, locale);
}

const TUNING_KEY: Readonly<Record<TuningField, keyof TreeStrings>> = {
  rangeAdd: "tuneRange",
  radiusAdd: "tuneRadius",
  projectileCountAdd: "tuneProjectiles",
  piercingAdd: "tunePierce",
  multiHitTicksAdd: "tuneHits",
  critChanceAdd: "tuneCrit",
  angleDegAdd: "tuneArc",
  knockbackAdd: "tuneKnockback",
  chainCountAdd: "tuneChain",
  bounceCountAdd: "tuneBounce",
  lineCountAdd: "tuneLines",
  areaDurationAddS: "tuneDuration",
  statusChanceAdd: "tuneStatus",
  cooldownMult: "tuneCooldown",
};

function abilityName(id: string, locale: Locale): string {
  const def = ABILITY_DEFS.find((a) => a.id === id);
  return def === undefined ? id : pickLocalized(locale, def.name, def.nameZhHant);
}

/** `R-22.23` — an attribute tuning's target as a card shows it. */
function attributeLabel(id: string, strings: TreeStrings, locale: Locale): string {
  if (id === ARROW_ATTRIBUTE_ACTIVE) return strings.activeAttribute;
  const def = arrowAttributeById(id);
  return def === undefined ? id : pickLocalized(locale, def.name, def.nameZhHant);
}

/** One tuning as card lines, one per ability or attribute it names: "Cleave: +20° arc". */
export function formatTuning(tuning: TreeTuning, strings: TreeStrings, locale: Locale): string[] {
  const text = strings[TUNING_KEY[tuning.field]].replace("{v}", tuningNumber(tuning, locale));
  return [
    ...tuning.abilityIds.map((id) => `${abilityName(id, locale)}: ${text}`),
    ...(tuning.attributeIds ?? []).map((id) => `${attributeLabel(id, strings, locale)}: ${text}`),
  ];
}

function kindLabel(kind: TreeNodeKind, strings: TreeStrings): string {
  if (kind === "start") return strings.kindStart;
  if (kind === "passive") return strings.kindPassive;
  if (kind === "skill") return strings.kindSkill;
  if (kind === "crossing") return strings.kindCrossing;
  return strings.kindKeystone;
}

function describe(node: TreeNode, strings: TreeStrings): string {
  if (isKind(node, "start")) return strings.descStart;
  if (isKind(node, "passive")) return strings.descPassive;
  if (isKind(node, "crossing")) return strings.descCrossing;
  if (isKind(node, "keystone")) return strings.descKeystone;
  return node.signatureUpgradeId !== undefined
    ? strings.descSignature.replace("{n}", String(TREE_GUARANTEE_MAX))
    : node.tunings !== undefined
      ? strings.descTuning
      : strings.descBundle;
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
  for (const tuning of node.tunings ?? []) lines.push(...formatTuning(tuning, strings, locale));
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

function directionName(directionId: string | undefined, locale: Locale): string {
  if (directionId === undefined) return "";
  const label = directionLabel(directionId).name;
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
    lane: (directionId: string) => directionName(directionId, locale),
  };
}

function signatureName(node: TreeNode, locale: Locale): string | null {
  if (node.signatureUpgradeId === undefined) return null;
  const upgrade = UPGRADE_DEFS.find((u) => u.id === node.signatureUpgradeId);
  return upgrade === undefined ? null : pickLocalized(locale, upgrade.name, upgrade.nameZhHant);
}

function stateOf(tree: SkillTreeDef, allocation: TreeAllocation, node: TreeNode): TreeNodeState {
  if (isKind(node, "start") || rankOf(allocation, node.id) > 0) return "allocated";
  const linked = node.links.some((id) => id === tree.startNodeId || rankOf(allocation, id) > 0);
  return linked ? "allocatable" : "locked";
}

function cardFor(
  node: TreeNode,
  state: TreeNodeState,
  input: TreeInput,
  strings: TreeStrings,
  locale: Locale,
): TreeCardView {
  const { tree, allocated } = input;
  const rank = rankOf(allocated, node.id);
  const text = cardLines(node, input, strings, locale);
  const gate =
    isKind(node, "keystone") && node.direction !== undefined
      ? {
          need: TREE_KEYSTONE_GATE,
          have: directionPoints(tree, allocated, node.direction),
        }
      : null;
  const base = {
    id: node.id,
    name: pickLocalized(locale, node.displayName, node.nameZhHant),
    kind: node.kind,
    state,
    kindLabel: kindLabel(node.kind, strings),
    icon: nodeIcon(tree, node),
    rank: isKind(node, "start") ? 1 : rank,
    maxRank: isKind(node, "start") ? 1 : node.maxRank,
    description: describe(node, strings),
    laneName: directionName(node.direction, locale),
    prerequisites: isKind(node, "start")
      ? []
      : node.links.map((id) => {
          const other = tree.nodes.find((n) => n.id === id) as TreeNode;
          return {
            id,
            name: pickLocalized(locale, other.displayName, other.nameZhHant),
            met: id === tree.startNodeId || rankOf(allocated, id) > 0,
          };
        }),
    gate,
    signature: signatureName(node, locale),
    lines: text.lines,
    linesLabel: (node.heartwoodId !== undefined
      ? "effect"
      : node.maxRank > 1
        ? "perRank"
        : "entries") as TreeCardView["linesLabel"],
    drawback: text.drawback,
    showRefund: state === "allocated" && !isKind(node, "start"),
  };
  if (isKind(node, "start")) {
    return { ...base, priceText: "—", allocateLabel: strings.reasonStart, canAllocate: false };
  }
  const check = checkAllocate(tree, allocated, node.id, input.essenceBalance);
  if (check.ok) {
    return {
      ...base,
      priceText: formatNumber(check.cost, locale),
      allocateLabel: rank === 0 ? strings.allocate : strings.rankUp,
      canAllocate: true,
    };
  }
  if (check.reason === "MAX_RANK") {
    return { ...base, priceText: "—", allocateLabel: strings.maxed, canAllocate: false };
  }
  const price = priceOf(node, input);
  const reasons: Readonly<Record<typeof check.reason, string>> = {
    UNKNOWN_NODE: strings.reasonNotLinked,
    NOT_LINKED: strings.reasonNotLinked,
    KEYSTONE_GATE: `${strings.reasonGatePrefix} ${TREE_KEYSTONE_GATE} ${strings.reasonGateSuffix}`,
    RANK_GATE: `${strings.reasonGatePrefix} ${rankGate(rank + 1)} ${strings.reasonGateSuffix}`,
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

/** The price of the next point of `node` as if the balance were unlimited (for a "Need N" reason). */
function priceOf(node: TreeNode, input: TreeInput): number | null {
  const check = checkAllocate(input.tree, input.allocated, node.id, Number.POSITIVE_INFINITY);
  return check.ok ? check.cost : null;
}

export function buildTreeView(input: TreeInput, locale: Locale = DEFAULT_LOCALE): TreeView {
  const strings = treeStrings(locale);
  const { tree, allocated } = input;
  const full = layoutFor(tree, input.orientation ?? "down", locale);
  const focusLane = input.focusLane ?? null;
  const layout = focusLane === null ? full : focusLayout(full, focusLane);
  const nodes = tree.nodes
    .filter((node) => layout.nodes[node.id] !== undefined)
    .map((node): TreeNodeView => {
      const at = layout.nodes[node.id] as LayoutNode;
      const isStart = isKind(node, "start");
      const rank = isStart ? 1 : rankOf(allocated, node.id);
      return {
        id: node.id,
        kind: node.kind,
        isStart,
        tier: at.tier,
        name: pickLocalized(locale, node.displayName, node.nameZhHant),
        x: at.x,
        y: at.y,
        r: at.r,
        lane: at.lane,
        state: stateOf(tree, allocated, node),
        maxed: !isStart && rank >= node.maxRank,
        selected: node.id === input.selectedId,
        links: node.links,
        icon: nodeIcon(tree, node),
        rank,
        maxRank: isStart ? 1 : node.maxRank,
      };
    });
  const guaranteedDirs = guaranteedSignatures(tree, allocated).map((n) => n.direction);
  const lanes = tree.directions.map((directionId, index): LaneView => {
    const members = tree.nodes.filter((n) => n.direction === directionId);
    const label = directionLabel(directionId);
    return {
      index,
      directionId,
      name: pickLocalized(locale, label.name.en, label.name.zh),
      fantasy: pickLocalized(locale, label.fantasy.en, label.fantasy.zh),
      points: directionPoints(tree, allocated, directionId),
      maxPoints: members.reduce((sum, n) => sum + n.maxRank, 0),
      guaranteed: guaranteedDirs.includes(directionId),
    };
  });
  const selected = tree.nodes.find((node) => node.id === input.selectedId);
  const used = pointsHeld(allocated);
  const refund = respecRefund(input.spent);
  return {
    classId: tree.classId,
    classes: CLASS_DEFS.map((def) => ({
      id: def.id,
      name: pickLocalized(locale, def.heroName, def.heroNameZhHant),
      role: pickLocalized(locale, def.displayName, def.nameZhHant),
      active: def.id === tree.classId,
    })),
    nodes,
    lanes,
    layout,
    focusLane,
    card:
      selected === undefined
        ? null
        : cardFor(selected, stateOf(tree, allocated, selected), input, strings, locale),
    pointsUsed: used,
    pointsMax: TREE_POINTS_MAX,
    pointsLeft: Math.max(0, TREE_POINTS_MAX - used),
    pointsText: `${formatNumber(used, locale)} / ${formatNumber(TREE_POINTS_MAX, locale)}`,
    essenceBalance: input.essenceBalance,
    spent: input.spent,
    refund,
    refundText: formatNumber(refund, locale),
    canRespec: used > 0,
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
 * linked to the allocation and not yet held (`R-22.13`), else the start node.
 */
export function defaultSelection(tree: SkillTreeDef, allocated: TreeAllocation): string {
  const held = (id: string): boolean => id === tree.startNodeId || rankOf(allocated, id) > 0;
  const next = tree.nodes.find((n) => !held(n.id) && n.links.some(held));
  return next?.id ?? tree.startNodeId;
}

export { statGlyphKey };
