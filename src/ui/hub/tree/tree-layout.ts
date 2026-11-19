/**
 * `ui/hub/tree/tree-layout` — the lane layout of the Tree screen (`21` §8, R-22.10, R-22.12).
 * Each direction is a lane: a trunk on the lane's axis (`T1`, `T2`, `SIG`), two branches
 * either side of it (`A` on the near-negative side, `B` on the other) that leave `SIG` and
 * rejoin at the keystone `K` on the axis. A crossing sits between the facing branches of
 * neighbouring lanes, at the depth of their middle skills. The crossing that closes the ring
 * (the last direction's `B2` to the first direction's `A2`) sits at the far end of the tree
 * and is reached by a loop around the outside, so no link passes through a node. Depth runs
 * down the screen in a portrait view and across it in a landscape one (`orientation`). The
 * layout reads the record's `direction` and `branch`, never coordinates. Pure maths: no DOM,
 * no React.
 */

import { isKind, type SkillTreeDef, type TreeNode, type TreeNodeKind } from "@/content/skill-trees";

export type Orientation = "down" | "across";
export type Tier = "core" | "skill" | "passive";

export interface Pt {
  readonly x: number;
  readonly y: number;
}
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** The visual tier of each node kind: start and keystone large, skills and crossings medium, passives small. */
export const TIER_OF: Readonly<Record<TreeNodeKind, Tier>> = {
  start: "core",
  keystone: "core",
  skill: "skill",
  crossing: "skill",
  passive: "passive",
};
/** Node radius per tier, world px. */
export const TIER_RADIUS: Readonly<Record<Tier, number>> = { core: 42, skill: 28, passive: 22 };

/** Distance between neighbouring depths along a lane, world px. */
export const ROW = 112;
/** Distance from the start node to the first depth, world px (room for the lane's header). */
export const ROOT_GAP = 120;
/** Distance between neighbouring lanes' axes, world px. */
export const LANE_GAP = 240;
/** How far branch `A` and branch `B` sit from the lane's axis, world px. */
export const BRANCH_OFFSET = 40;
const PAD = 28;
/** The ring drawn around a node stands this far outside its body, world px. */
const RING_PAD = 6;
/** The gap between a node's ring and its rank counter, world px. */
const CHIP_GAP = 3;
/** The gap kept between a connector and any other node or label, world px. */
export const CLEARANCE = 4;

/** Depth of each slot of a direction (`R-22.12`). */
const SLOT_DEPTH: Readonly<Record<string, number>> = {
  t1: 1,
  t2: 2,
  sig: 3,
  a1: 4,
  b1: 4,
  a2: 5,
  b2: 5,
  a3: 6,
  b3: 6,
  k: 7,
};

export interface LayoutNode {
  readonly id: string;
  readonly kind: TreeNodeKind;
  readonly tier: Tier;
  readonly r: number;
  /** The direction's index in `tree.directions`; `-1` for the start node and crossings. */
  readonly lane: number;
  readonly depth: number;
  readonly x: number;
  readonly y: number;
}

export type LinkKind = "root" | "chain" | "bridge";
export interface LayoutLink {
  readonly a: string;
  readonly b: string;
  readonly kind: LinkKind;
  /** Centre-to-centre polyline, world px; a root link is drawn in two pieces around its lane header. */
  readonly pts: readonly Pt[];
}

export type LabelRole = "lane" | "name" | "rank";
export interface LayoutLabel {
  /** The lane index, or the node id. */
  readonly id: string;
  readonly role: LabelRole;
  readonly rect: Rect;
}

export interface LayoutLane {
  readonly index: number;
  /** The direction id (`21` §3). */
  readonly directionId: string;
  readonly nodeIds: readonly string[];
  readonly header: Rect;
}

export interface TreeLayout {
  readonly orientation: Orientation;
  readonly nodes: Readonly<Record<string, LayoutNode>>;
  /** Node ids in record order. */
  readonly order: readonly string[];
  readonly lanes: readonly LayoutLane[];
  readonly links: readonly LayoutLink[];
  readonly labels: readonly LayoutLabel[];
  /** Everything drawn, padded. */
  readonly bounds: Rect;
}

export interface LayoutNames {
  /** The shown name of a node, for the width of its label. */
  readonly node: (id: string) => string;
  /** The shown name of a direction. */
  readonly lane: (directionId: string) => string;
}

export const NAME_FONT = 13;
export const LANE_FONT = 16;
export const RANK_W = 36;
export const RANK_H = 18;
const HEADER_H = 40;

/** Estimated text width: a CJK character is one em, any other 0.62 em. */
export function textWidth(text: string, fontSize: number): number {
  let width = 0;
  for (const ch of text) width += (ch.codePointAt(0) ?? 0) >= 0x2e80 ? fontSize : fontSize * 0.62;
  return width;
}

/** Portrait views run depth down the screen, landscape ones across it. */
export function orientationFor(width: number, height: number): Orientation {
  return width >= height ? "across" : "down";
}

function union(rects: readonly Rect[], pad = PAD): Rect {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const r of rects) {
    x0 = Math.min(x0, r.x);
    y0 = Math.min(y0, r.y);
    x1 = Math.max(x1, r.x + r.w);
    y1 = Math.max(y1, r.y + r.h);
  }
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad };
}

/** A node's slot in its direction (`R-22.12`): a keystone's id is its heartwood's, the rest end in the slot. */
function slotOf(node: TreeNode): string {
  return isKind(node, "keystone") ? "k" : node.id.slice(node.id.lastIndexOf("_") + 1);
}

export function layoutTree(
  tree: SkillTreeDef,
  orientation: Orientation,
  names: LayoutNames,
): TreeLayout {
  const byId = new Map(tree.nodes.map((n) => [n.id, n]));
  const count = tree.directions.length;
  const axis = (lane: number): number => (lane - (count - 1) / 2) * LANE_GAP;
  const along = (depth: number): number => (depth === 0 ? 0 : ROOT_GAP + depth * ROW);
  const place = (u: number, v: number): Pt =>
    orientation === "down" ? { x: v, y: u } : { x: u, y: v };
  const nodes: Record<string, LayoutNode> = {};
  const put = (node: TreeNode, lane: number, depth: number, u: number, v: number): void => {
    const tier = TIER_OF[node.kind];
    nodes[node.id] = {
      id: node.id,
      kind: node.kind,
      tier,
      r: TIER_RADIUS[tier],
      lane,
      depth,
      ...place(u, v),
    };
  };
  const start = byId.get(tree.startNodeId) as TreeNode;
  put(start, -1, 0, 0, 0);
  // The ring-closing crossing sits past the widest keystone name, so no label meets it.
  const keyNameW = Math.max(
    ...tree.nodes
      .filter((n) => isKind(n, "keystone"))
      .map((n) => textWidth(names.node(n.id), NAME_FONT) + 16),
  );
  const farU = along(7) + TIER_RADIUS.core + 6 + keyNameW + 12 + TIER_RADIUS.skill;
  for (const node of tree.nodes) {
    if (node.direction === undefined) continue;
    const lane = tree.directions.indexOf(node.direction);
    const slot = slotOf(node);
    const depth = SLOT_DEPTH[slot] ?? 0;
    const side = node.branch === "a" ? -BRANCH_OFFSET : node.branch === "b" ? BRANCH_OFFSET : 0;
    put(node, lane, depth, along(depth), axis(lane) + side);
  }
  // Crossings: the ones between neighbours sit between the facing branches; the closing one at the far end.
  let crossingIndex = 0;
  for (const node of tree.nodes) {
    if (!isKind(node, "crossing")) continue;
    const i = crossingIndex++;
    if (i < count - 1) put(node, -1, 5, along(5) + ROW / 2, (axis(i) + axis(i + 1)) / 2);
    else put(node, -1, 8, farU, 0);
  }
  const links: LayoutLink[] = [];
  const lanes: LayoutLane[] = tree.directions.map((directionId, index) => {
    const t1 = nodes[`${tree.classId}_${directionId}_t1`] as LayoutNode;
    const w = Math.max(96, textWidth(names.lane(directionId), LANE_FONT) + 24);
    const centre = place((TIER_RADIUS.core + along(1) - TIER_RADIUS.passive) / 2, axis(index));
    const header: Rect = { x: centre.x - w / 2, y: centre.y - HEADER_H / 2, w, h: HEADER_H };
    // The start link runs to the header and on from it to the first trunk node.
    const inPt: Pt =
      orientation === "down" ? { x: centre.x, y: header.y } : { x: header.x, y: centre.y };
    const outPt: Pt =
      orientation === "down"
        ? { x: centre.x, y: header.y + header.h }
        : { x: header.x + header.w, y: centre.y };
    links.push({ a: start.id, b: t1.id, kind: "root", pts: [nodes[start.id] as LayoutNode, inPt] });
    links.push({ a: start.id, b: t1.id, kind: "root", pts: [outPt, t1] });
    const ids = tree.nodes.filter((n) => n.direction === directionId).map((n) => n.id);
    return { index, directionId, nodeIds: ids, header };
  });
  // Every other link is straight between centres, except the ring-closing crossing's loop.
  const loopSides = (crossing: TreeNode, other: LayoutNode): Pt[] => {
    const mine = nodes[crossing.id] as LayoutNode;
    // From the branch skill, out past the outermost passive of the tree, along, and in to the crossing.
    const side = other.lane === 0 ? -1 : 1;
    const v = side * (((count - 1) * LANE_GAP) / 2 + BRANCH_OFFSET + TIER_RADIUS.passive + 16);
    return [other, place(along(5), v), place(farU, v), mine];
  };
  for (const node of tree.nodes) {
    if (isKind(node, "start")) continue;
    for (const otherId of node.links) {
      const other = byId.get(otherId) as TreeNode;
      if (isKind(other, "start") || otherId <= node.id) continue;
      const a = nodes[node.id] as LayoutNode;
      const b = nodes[otherId] as LayoutNode;
      const kind: LinkKind = isKind(a, "crossing") || isKind(b, "crossing") ? "bridge" : "chain";
      const loop =
        isKind(a, "crossing") && a.depth === 8
          ? loopSides(node, b)
          : isKind(b, "crossing") && b.depth === 8
            ? loopSides(other, a)
            : null;
      links.push({ a: a.id, b: b.id, kind, pts: loop ?? [a, b] });
    }
  }
  const labels: LayoutLabel[] = lanes.map((l) => ({
    id: String(l.index),
    role: "lane",
    rect: l.header,
  }));
  // Core names first (they sit where no link runs), then the rank counters.
  for (const node of tree.nodes) {
    const n = nodes[node.id] as LayoutNode;
    if (n.tier !== "core") continue;
    const w = textWidth(names.node(n.id), NAME_FONT) + 16;
    const h = 20;
    // Past a keystone, or behind the start node, where no connector runs.
    const back = isKind(n, "start") ? -1 : 1;
    labels.push({
      id: n.id,
      role: "name",
      rect:
        orientation === "down"
          ? { x: n.x - w / 2, y: n.y + back * (n.r + 6 + h / 2) - h / 2, w, h }
          : { x: n.x + back * (n.r + 6 + w / 2) - w / 2, y: n.y - h / 2, w, h },
    });
  }
  // A rank counter sits at the first of eight places around its node (the order depends on the
  // orientation) that touches no link, no label, no other node's ring and no other counter.
  // The start node is free and always held, so it carries none.
  const partial = { orientation, nodes, order: [], lanes, links, labels: [], bounds: PAD_RECT };
  const seen: [Pt, Pt][] = links.flatMap((l) => visibleSegments(partial, l));
  const rings: Rect[] = Object.values(nodes).map((n) => ({
    x: n.x - n.r - RING_PAD,
    y: n.y - n.r - RING_PAD,
    w: 2 * (n.r + RING_PAD),
    h: 2 * (n.r + RING_PAD),
  }));
  for (const node of tree.nodes) {
    const n = nodes[node.id] as LayoutNode;
    if (isKind(n, "start")) continue;
    const ringIndex = Object.keys(nodes).indexOf(n.id);
    const side = n.r + RING_PAD + CHIP_GAP;
    const right = side + RANK_W / 2;
    const down = side + RANK_H / 2;
    const slant = RANK_H / 2 + 6;
    const places: readonly (readonly [number, number])[] =
      orientation === "across"
        ? [
            [right, slant],
            [-right, slant],
            [right, -slant],
            [-right, -slant],
            [0, down],
            [0, -down],
            [right, 0],
            [-right, 0],
          ]
        : [
            [right, 0],
            [-right, 0],
            [right, slant + 4],
            [-right, slant + 4],
            [right, -slant - 4],
            [-right, -slant - 4],
            [0, down],
            [0, -down],
          ];
    const far = RANK_W + 6;
    const outer: readonly (readonly [number, number])[] = [
      [right + far / 2, slant + 10],
      [-right - far / 2, slant + 10],
      [right + far / 2, -slant - 10],
      [-right - far / 2, -slant - 10],
      [0, down + RANK_H],
      [0, -down - RANK_H],
    ];
    const free = [...places, ...outer]
      .map(([dx, dy]) => ({
        x: n.x + dx - RANK_W / 2,
        y: n.y + dy - RANK_H / 2,
        w: RANK_W,
        h: RANK_H,
      }))
      .filter((rect) => !seen.some(([p, q]) => segmentHitsRect(p, q, rect, CLEARANCE)))
      .filter((rect) => !labels.some((l) => rectsTouch(rect, grow(l.rect, CLEARANCE))))
      .filter(
        (rect) => !rings.some((r, i) => i !== ringIndex && rectsTouch(rect, grow(r, CLEARANCE))),
      );
    const rect = free[0];
    if (rect !== undefined) labels.push({ id: n.id, role: "rank", rect });
  }
  const discs: Rect[] = Object.values(nodes).map((n) => ({
    x: n.x - n.r,
    y: n.y - n.r,
    w: 2 * n.r,
    h: 2 * n.r,
  }));
  const paths: Rect[] = links.flatMap((l) => l.pts.map((p) => ({ x: p.x, y: p.y, w: 0, h: 0 })));
  return {
    orientation,
    nodes,
    order: tree.nodes.map((n) => n.id),
    lanes,
    links,
    labels,
    bounds: union([...discs, ...labels.map((l) => l.rect), ...paths]),
  };
}

const PAD_RECT: Rect = { x: 0, y: 0, w: 0, h: 0 };

/** Each node's box: its ring joined with its rank counter and name label, world px, in record order. */
export function nodeBoxes(layout: TreeLayout, withNames = true): Rect[] {
  const extras = new Map<string, Rect[]>();
  for (const l of layout.labels) {
    if (l.role !== "rank" && !(withNames && l.role === "name")) continue;
    extras.set(l.id, [...(extras.get(l.id) ?? []), l.rect]);
  }
  return layout.order.flatMap((id) => {
    const n = layout.nodes[id];
    if (n === undefined) return [];
    const reach = n.r + RING_PAD;
    const ring = { x: n.x - reach, y: n.y - reach, w: 2 * reach, h: 2 * reach };
    return [union([ring, ...(extras.get(id) ?? [])], 0)];
  });
}

/**
 * One direction on its own (the phone view): the start node, the direction's nodes and the
 * crossings joined to them, with only the links and labels between those, framed tight.
 */
export function focusLayout(layout: TreeLayout, lane: number): TreeLayout {
  const own = new Set(
    Object.values(layout.nodes)
      .filter((n) => n.lane === lane)
      .map((n) => n.id),
  );
  const keep = new Set<string>(own);
  for (const n of Object.values(layout.nodes)) {
    if (n.lane !== -1) continue;
    const isStart = isKind(n, "start");
    const touches = layout.links.some(
      (l) => (l.a === n.id && own.has(l.b)) || (l.b === n.id && own.has(l.a)),
    );
    if (isStart || touches) keep.add(n.id);
  }
  const nodes: Record<string, LayoutNode> = {};
  for (const id of layout.order) {
    const n = layout.nodes[id];
    if (n !== undefined && keep.has(id)) nodes[id] = n;
  }
  const links = layout.links.filter((l) => keep.has(l.a) && keep.has(l.b));
  const lanes = layout.lanes.filter((l) => l.index === lane);
  const labels = layout.labels.filter((l) =>
    l.role === "lane" ? l.id === String(lane) : keep.has(l.id),
  );
  const discs: Rect[] = Object.values(nodes).map((n) => ({
    x: n.x - n.r,
    y: n.y - n.r,
    w: 2 * n.r,
    h: 2 * n.r,
  }));
  const paths: Rect[] = links.flatMap((l) => l.pts.map((p) => ({ x: p.x, y: p.y, w: 0, h: 0 })));
  return {
    orientation: layout.orientation,
    nodes,
    order: layout.order.filter((id) => keep.has(id)),
    lanes,
    links,
    labels,
    bounds: union([...discs, ...labels.map((l) => l.rect), ...paths]),
  };
}

function grow(r: Rect, by: number): Rect {
  return { x: r.x - by, y: r.y - by, w: r.w + 2 * by, h: r.h + 2 * by };
}

function rectsTouch(a: Rect, b: Rect): boolean {
  return !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
}

/** Distance from `p` to the segment `a`–`b`. */
export function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Whether the segment `a`–`b` touches `rect` grown by `grow`. */
export function segmentHitsRect(a: Pt, b: Pt, rect: Rect, grow = 0): boolean {
  const x0 = rect.x - grow;
  const y0 = rect.y - grow;
  const x1 = rect.x + rect.w + grow;
  const y1 = rect.y + rect.h + grow;
  const inside = (p: Pt) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;
  if (inside(a) || inside(b)) return true;
  // Liang–Barsky against the box.
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const clip = (p: number, q: number): boolean => {
    if (p === 0) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };
  return clip(-dx, a.x - x0) && clip(dx, x1 - a.x) && clip(-dy, a.y - y0) && clip(dy, y1 - a.y);
}

/**
 * The parts of a link outside both end discs, as `[from, to]` pairs. A link is drawn from node
 * edge to node edge, so these are the only parts the player sees.
 */
export function visibleSegments(layout: TreeLayout, link: LayoutLink): [Pt, Pt][] {
  const a = layout.nodes[link.a] as LayoutNode;
  const b = layout.nodes[link.b] as LayoutNode;
  const out: [Pt, Pt][] = [];
  for (let i = 0; i + 1 < link.pts.length; i++) {
    const p = link.pts[i] as Pt;
    const q = link.pts[i + 1] as Pt;
    const inA = (pt: Pt) => Math.hypot(pt.x - a.x, pt.y - a.y) < a.r;
    const inB = (pt: Pt) => Math.hypot(pt.x - b.x, pt.y - b.y) < b.r;
    // Walk the segment in small steps and keep the stretches outside both discs.
    const steps = 20;
    let start: Pt | null = null;
    let last = p;
    for (let s = 0; s <= steps; s++) {
      const pt = { x: p.x + ((q.x - p.x) * s) / steps, y: p.y + ((q.y - p.y) * s) / steps };
      const hidden = inA(pt) || inB(pt);
      if (!hidden && start === null) start = pt;
      if (hidden && start !== null) {
        out.push([start, last]);
        start = null;
      }
      last = pt;
    }
    if (start !== null) out.push([start, last]);
  }
  return out;
}
