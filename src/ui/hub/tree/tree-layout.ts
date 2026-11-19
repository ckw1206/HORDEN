/**
 * `ui/hub/tree/tree-layout` — the lane layout of the Tree screen (`21` §8, R-22.10). It is
 * derived from the record's links alone: breadth-first depth from the start node, with a link
 * between depths `d` and `d + 1` a chain step and a link between equal depths a bridge. Each
 * subtree under a neighbour of the start node is one lane (a core growth direction). The lane
 * with the fewest nodes sits in the middle, so every bridge between neighbours is a straight
 * line and the one bridge between the outer lanes arcs under the middle lane's node. Depth runs
 * down the screen in a portrait view and across it in a landscape one (`orientation`). The
 * record's own `x`/`y` are not read. Pure maths: no DOM, no React.
 */

import { branchIdOf, type SkillTreeDef, type TreeNodeKind } from "@/content/skill-trees";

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

/** The visual tier of each node kind: keystones large, skills medium, passives small. */
export const TIER_OF: Readonly<Record<TreeNodeKind, Tier>> = {
  start: "core",
  heartwood: "core",
  bloom: "skill",
  bud: "passive",
};
/** Node radius per tier, world px. */
export const TIER_RADIUS: Readonly<Record<Tier, number>> = { core: 42, skill: 30, passive: 22 };

/** Distance between neighbouring depths along a lane, world px. */
export const ROW = 76;
/** Extra distance between the start node and the first depth, world px. */
export const ROOT_GAP = 56;
/** Distance between neighbouring lanes, world px: a portrait view is narrower, so its lanes sit closer. */
export const LANE_GAP: Readonly<Record<Orientation, number>> = { down: 168, across: 175 };
/** The bridge between the outer lanes bulges this far past the nodes it joins, world px. */
const ARC_BULGE = ROW;
const PAD = 28;
const PAD_RECT: Rect = { x: 0, y: 0, w: 0, h: 0 };
/** The gap kept between a connector and any other node or label, world px. */
export const CLEARANCE = 4;

export interface LayoutNode {
  readonly id: string;
  readonly kind: TreeNodeKind;
  readonly tier: Tier;
  readonly r: number;
  /** `-1` for the start node, else the lane's left-to-right index. */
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
  /** Centre-to-centre polyline, world px. */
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
  /** Branch id (`21` §3.2) from the first bud's id, or `null`. */
  readonly branchId: string | null;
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
  /** The shown name of a lane. */
  readonly lane: (branchId: string | null) => string;
}

export const NAME_FONT = 13;
export const LANE_FONT = 16;
export const RANK_W = 36;
export const RANK_H = 18;
const HEADER_H = 48;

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

function depths(tree: SkillTreeDef): Map<string, number> {
  const byId = new Map(tree.nodes.map((n) => [n.id, n]));
  const depth = new Map<string, number>([[tree.startNodeId, 0]]);
  const queue = [tree.startNodeId];
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i] as string;
    for (const next of byId.get(id)?.links ?? []) {
      if (depth.has(next)) continue;
      depth.set(next, (depth.get(id) as number) + 1);
      queue.push(next);
    }
  }
  return depth;
}

/** Lane subtrees in start-link order; each node's id lists once. */
function laneMembers(tree: SkillTreeDef, depth: Map<string, number>): string[][] {
  const byId = new Map(tree.nodes.map((n) => [n.id, n]));
  const lanes: string[][] = [];
  for (const root of byId.get(tree.startNodeId)?.links ?? []) {
    const members: string[] = [];
    const seen = new Set<string>();
    const stack = [root];
    while (stack.length > 0) {
      const id = stack.pop() as string;
      if (seen.has(id)) continue;
      seen.add(id);
      members.push(id);
      for (const next of byId.get(id)?.links ?? []) {
        if ((depth.get(next) as number) === (depth.get(id) as number) + 1) stack.push(next);
      }
    }
    lanes.push(members);
  }
  return lanes;
}

/** The smallest lane goes in the middle; the others keep their order either side of it. */
function middleOut<T>(items: readonly T[], size: (item: T) => number): T[] {
  if (items.length < 3) return [...items];
  let mid = 0;
  items.forEach((item, i) => {
    if (size(item) < size(items[mid] as T)) mid = i;
  });
  const others = items.filter((_, i) => i !== mid);
  const half = Math.floor(others.length / 2);
  return [...others.slice(0, half), items[mid] as T, ...others.slice(half)];
}

function arc(a: Pt, b: Pt, bulge: Pt, steps = 24): Pt[] {
  const ctl = { x: (a.x + b.x) / 2 + bulge.x, y: (a.y + b.y) / 2 + bulge.y };
  const out: Pt[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push({
      x: u * u * a.x + 2 * u * t * ctl.x + t * t * b.x,
      y: u * u * a.y + 2 * u * t * ctl.y + t * t * b.y,
    });
  }
  return out;
}

function union(rects: readonly Rect[]): Rect {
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
  return { x: x0 - PAD, y: y0 - PAD, w: x1 - x0 + 2 * PAD, h: y1 - y0 + 2 * PAD };
}

export function layoutTree(
  tree: SkillTreeDef,
  orientation: Orientation,
  names: LayoutNames,
): TreeLayout {
  const depth = depths(tree);
  const members = middleOut(laneMembers(tree, depth), (m) => m.length);
  const centre = (members.length - 1) / 2;
  const laneOf = new Map<string, number>();
  members.forEach((m, i) => m.forEach((id) => laneOf.set(id, i)));
  const place = (d: number, lane: number): Pt => {
    const along = d === 0 ? 0 : ROOT_GAP + d * ROW;
    const cross = (lane - (members.length - 1) / 2) * LANE_GAP[orientation];
    return orientation === "down" ? { x: cross, y: along } : { x: along, y: cross };
  };
  const nodes: Record<string, LayoutNode> = {};
  for (const node of tree.nodes) {
    const lane = laneOf.get(node.id) ?? -1;
    const d = depth.get(node.id) ?? 0;
    const tier = TIER_OF[node.kind];
    const at = place(d, lane < 0 ? (members.length - 1) / 2 : lane);
    nodes[node.id] = {
      id: node.id,
      kind: node.kind,
      tier,
      r: TIER_RADIUS[tier],
      lane,
      depth: d,
      ...at,
    };
  }
  const links: LayoutLink[] = [];
  for (const node of tree.nodes) {
    for (const other of node.links) {
      if (other <= node.id) continue;
      const a = nodes[node.id] as LayoutNode;
      const b = nodes[other] as LayoutNode;
      const kind: LinkKind =
        a.depth === b.depth ? "bridge" : a.depth === 0 || b.depth === 0 ? "root" : "chain";
      const far = kind === "bridge" && Math.abs(a.lane - b.lane) > 1;
      const bulge = orientation === "down" ? { x: 0, y: ARC_BULGE } : { x: ARC_BULGE, y: 0 };
      links.push({
        a: a.id,
        b: b.id,
        kind,
        pts: far ? arc(a, b, bulge) : [a, b],
      });
    }
  }
  const labels: LayoutLabel[] = [];
  const lanes: LayoutLane[] = members.map((ids, index) => {
    const first = ids
      .map((id) => nodes[id] as LayoutNode)
      .reduce((p, n) => (n.depth < p.depth ? n : p));
    const branchId = branchIdOf(first.id);
    const w = Math.max(100, textWidth(names.lane(branchId), LANE_FONT) + 28);
    // Outer lanes put the header outside the tree, the middle lane on the near side.
    const side = index < members.length / 2 ? -1 : 1;
    const dir = index === centre ? -1 : side;
    const gap = first.r + 10;
    const header: Rect =
      orientation === "down"
        ? {
            x: first.x + dir * (gap + w / 2) - w / 2,
            y: first.y + 38 - HEADER_H / 2,
            w,
            h: HEADER_H,
          }
        : {
            x: first.x + 48 - w / 2,
            y: first.y + dir * (gap + HEADER_H / 2) - HEADER_H / 2,
            w,
            h: HEADER_H,
          };
    labels.push({ id: String(index), role: "lane", rect: header });
    return { index, branchId, nodeIds: ids, header };
  });
  // Core names first (they are placed where no link runs), then the rank counters.
  for (const node of tree.nodes) {
    const n = nodes[node.id] as LayoutNode;
    if (n.tier !== "core") continue;
    const w = textWidth(names.node(n.id), NAME_FONT) + 16;
    const h = 20;
    // Under a lane-end keystone, or behind the start node, where no connector runs.
    const back = n.lane < 0 ? -1 : 1;
    const off = n.r + 6 + (orientation === "down" ? h / 2 : 0);
    labels.push({
      id: n.id,
      role: "name",
      rect:
        orientation === "down"
          ? { x: n.x - w / 2, y: n.y + back * off - h / 2, w, h }
          : { x: n.x + back * (n.r + 6 + w / 2) - w / 2, y: n.y - h / 2, w, h },
    });
  }
  // A rank counter sits on the first shoulder of its node that no link and no label touches.
  // The start node is free and always held, so it carries none.
  const partial = { orientation, nodes, order: [], lanes, links, labels: [], bounds: PAD_RECT };
  const seen: [Pt, Pt][] = links.flatMap((l) => visibleSegments(partial, l));
  for (const node of tree.nodes) {
    const n = nodes[node.id] as LayoutNode;
    if (n.lane < 0) continue;
    const o = n.r * 0.75 + 6;
    const free = [
      [-1, 1],
      [1, 1],
      [1, -1],
      [-1, -1],
    ]
      .map(([sx, sy]) => ({
        x: n.x + (sx as number) * o - RANK_W / 2,
        y: n.y + (sy as number) * o - RANK_H / 2,
        w: RANK_W,
        h: RANK_H,
      }))
      .filter((rect) => !seen.some(([p, q]) => segmentHitsRect(p, q, rect, CLEARANCE)))
      .filter((rect) => !labels.some((l) => rectsTouch(rect, l.rect)));
    const rect = free[0];
    if (rect !== undefined) labels.push({ id: n.id, role: "rank", rect });
  }
  const discs: Rect[] = Object.values(nodes).map((n) => ({
    x: n.x - n.r,
    y: n.y - n.r,
    w: 2 * n.r,
    h: 2 * n.r,
  }));
  return {
    orientation,
    nodes,
    order: tree.nodes.map((n) => n.id),
    lanes,
    links,
    labels,
    bounds: union([...discs, ...labels.map((l) => l.rect)]),
  };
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
