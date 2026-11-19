/**
 * Tree layout (`21` §8, R-22.10, R-22.12): one lane per direction with a fork inside it, the
 * crossings between facing branches and the ring-closing one at the far end, tiers visibly
 * distinct, no node on another, and no connector through a node or a label, for every class in
 * both orientations and both languages.
 */
import { describe, expect, it } from "vitest";
import { directionLabel, SKILL_TREE_DEFS, type SkillTreeDef } from "@/content/skill-trees";
import {
  BRANCH_OFFSET,
  CLEARANCE,
  distToSegment,
  focusLayout,
  LANE_GAP,
  layoutTree,
  orientationFor,
  segmentHitsRect,
  TIER_RADIUS,
  visibleSegments,
  type LayoutNode,
  type Orientation,
} from "@/ui/hub/tree/tree-layout";

type Lang = "en" | "zh";
/** The real shown names, so label widths are the ones a player sees. */
const namesFor = (tree: SkillTreeDef, lang: Lang) => ({
  node: (id: string) => {
    const n = tree.nodes.find((x) => x.id === id);
    return (lang === "en" ? n?.displayName : n?.nameZhHant) ?? id;
  },
  lane: (id: string) => directionLabel(id).name[lang],
});
const ORIENTATIONS: readonly Orientation[] = ["down", "across"];
const CASES = SKILL_TREE_DEFS.flatMap((t) =>
  ORIENTATIONS.flatMap((o) => (["en", "zh"] as const).map((l) => [t, o, l] as const)),
);

describe.each(CASES)("layoutTree %# (R-22.10, R-22.12)", (tree, orientation, lang) => {
  const layout = layoutTree(tree, orientation, namesFor(tree, lang));
  const nodes = Object.values(layout.nodes) as LayoutNode[];
  const cross = (n: { x: number; y: number }) => (orientation === "down" ? n.x : n.y);
  const along = (n: { x: number; y: number }) => (orientation === "down" ? n.y : n.x);

  it("R-22.12: places every node once, three lanes of ten nodes in the tree's direction order", () => {
    expect(nodes).toHaveLength(tree.nodes.length);
    expect(layout.lanes.map((l) => l.directionId)).toEqual(tree.directions);
    for (const lane of layout.lanes) expect(lane.nodeIds).toHaveLength(10);
  });

  it("R-22.12: runs each lane on its own axis with branch A and branch B either side of it", () => {
    const [top, mid, bottom] = layout.lanes.map(
      (l) => layout.nodes[`${tree.classId}_${l.directionId}_t1`] as LayoutNode,
    ) as [LayoutNode, LayoutNode, LayoutNode];
    expect(cross(mid)).toBeCloseTo(0, 6);
    expect(cross(top)).toBeCloseTo(-LANE_GAP, 6);
    expect(cross(bottom)).toBeCloseTo(LANE_GAP, 6);
    for (const dir of tree.directions) {
      const keystoneId = tree.nodes.find((n) => n.direction === dir && n.kind === "keystone")!.id;
      const id = (slot: string) =>
        layout.nodes[slot === "k" ? keystoneId : `${tree.classId}_${dir}_${slot}`] as LayoutNode;
      const axis = cross(id("t1"));
      expect(cross(id("sig"))).toBeCloseTo(axis, 6);
      expect(cross(id("k"))).toBeCloseTo(axis, 6);
      for (const slot of ["a1", "a2", "a3"])
        expect(cross(id(slot))).toBeCloseTo(axis - BRANCH_OFFSET, 6);
      for (const slot of ["b1", "b2", "b3"])
        expect(cross(id(slot))).toBeCloseTo(axis + BRANCH_OFFSET, 6);
      // Depth increases along the lane: trunk, fork, rejoin.
      expect(along(id("t1"))).toBeLessThan(along(id("t2")));
      expect(along(id("sig"))).toBeLessThan(along(id("a1")));
      expect(along(id("a3"))).toBeLessThan(along(id("k")));
    }
  });

  it("R-22.12: puts the crossings between the facing branches and the ring-closing one past the keystones", () => {
    const crossings = tree.nodes.filter((n) => n.kind === "crossing");
    const [x0, x1, x2] = crossings.map((c) => layout.nodes[c.id] as LayoutNode) as [
      LayoutNode,
      LayoutNode,
      LayoutNode,
    ];
    const lastKey = Math.max(
      ...tree.nodes
        .filter((n) => n.kind === "keystone")
        .map((n) => along(layout.nodes[n.id] as LayoutNode)),
    );
    expect(cross(x0)).toBeCloseTo(-LANE_GAP / 2, 6);
    expect(cross(x1)).toBeCloseTo(LANE_GAP / 2, 6);
    expect(along(x0)).toBeCloseTo(along(x1), 6);
    expect(along(x2)).toBeGreaterThan(lastKey);
    expect(cross(x2)).toBeCloseTo(0, 6);
  });

  it("R-22.10: draws the tiers at three different sizes", () => {
    expect(new Set(nodes.map((n) => n.r)).size).toBe(3);
    for (const n of nodes) {
      const expected =
        n.kind === "passive"
          ? "passive"
          : n.kind === "skill" || n.kind === "crossing"
            ? "skill"
            : "core";
      expect(n.tier).toBe(expected);
      expect(n.r).toBe(TIER_RADIUS[n.tier]);
    }
    expect(TIER_RADIUS.core).toBeGreaterThan(TIER_RADIUS.skill);
    expect(TIER_RADIUS.skill).toBeGreaterThan(TIER_RADIUS.passive);
  });

  it("R-22.10: never overlaps two nodes", () => {
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i] as LayoutNode;
        const b = nodes[j] as LayoutNode;
        expect(Math.hypot(a.x - b.x, a.y - b.y), `${a.id} vs ${b.id}`).toBeGreaterThan(
          a.r + b.r + CLEARANCE,
        );
      }
    }
  });

  it("R-22.10: sends no connector through another node", () => {
    for (const link of layout.links) {
      for (const [p, q] of visibleSegments(layout, link)) {
        for (const n of nodes) {
          if (n.id === link.a || n.id === link.b) continue;
          expect(distToSegment(n, p, q), `${link.a}-${link.b} past ${n.id}`).toBeGreaterThan(
            n.r + CLEARANCE,
          );
        }
      }
    }
  });

  it("R-22.10: sends no connector through a label, and no label onto a node or another label", () => {
    for (const link of layout.links) {
      for (const [p, q] of visibleSegments(layout, link)) {
        for (const label of layout.labels) {
          // A root link ends at its lane's header on purpose: the header sits on the connector.
          if (link.kind === "root" && label.role === "lane") continue;
          expect(
            segmentHitsRect(p, q, label.rect, CLEARANCE),
            `${link.a}-${link.b} through ${label.role} ${label.id}`,
          ).toBe(false);
        }
      }
    }
    const solid = layout.labels.filter((l) => l.role !== "rank");
    for (const label of solid) {
      for (const n of nodes) {
        const near = {
          x: Math.max(label.rect.x, Math.min(n.x, label.rect.x + label.rect.w)),
          y: Math.max(label.rect.y, Math.min(n.y, label.rect.y + label.rect.h)),
        };
        expect(
          Math.hypot(near.x - n.x, near.y - n.y),
          `${label.role} ${label.id} on ${n.id}`,
        ).toBeGreaterThan(n.r);
      }
    }
    for (let i = 0; i < solid.length; i++) {
      for (let j = i + 1; j < solid.length; j++) {
        const a = (solid[i] as (typeof solid)[number]).rect;
        const b = (solid[j] as (typeof solid)[number]).rect;
        const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
        expect(apart, `labels ${i} and ${j}`).toBe(true);
      }
    }
  });

  /** A node's boxes: its ring (radius + 6, the lock or tick sits inside it) and its rank counter. */
  const boxesOf = (n: LayoutNode): { x0: number; y0: number; x1: number; y1: number }[] => {
    const out = [{ x0: n.x - n.r - 6, y0: n.y - n.r - 6, x1: n.x + n.r + 6, y1: n.y + n.r + 6 }];
    const chip = layout.labels.find((l) => l.role === "rank" && l.id === n.id)?.rect;
    if (chip !== undefined)
      out.push({ x0: chip.x, y0: chip.y, x1: chip.x + chip.w, y1: chip.y + chip.h });
    return out;
  };

  it("R-22.10: keeps every node's boxes (ring and rank counter) clear of every other node's boxes", () => {
    const GAP = 4;
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        for (const a of boxesOf(nodes[i] as LayoutNode)) {
          for (const b of boxesOf(nodes[j] as LayoutNode)) {
            const apart =
              a.x1 + GAP <= b.x0 || b.x1 + GAP <= a.x0 || a.y1 + GAP <= b.y0 || b.y1 + GAP <= a.y0;
            expect(
              apart,
              `${(nodes[i] as LayoutNode).id} meets ${(nodes[j] as LayoutNode).id}`,
            ).toBe(true);
          }
        }
      }
    }
  });

  it("R-22.10: passes no link through any node's boxes but its two ends'", () => {
    for (const link of layout.links) {
      for (const [p, q] of visibleSegments(layout, link)) {
        for (const n of nodes) {
          if (n.id === link.a || n.id === link.b) continue;
          for (const b of boxesOf(n)) {
            const rect = { x: b.x0, y: b.y0, w: b.x1 - b.x0, h: b.y1 - b.y0 };
            expect(segmentHitsRect(p, q, rect, 0), `${link.a}-${link.b} through ${n.id}`).toBe(
              false,
            );
          }
        }
      }
    }
  });

  it("R-22.12: seats each neighbour crossing in the empty band between the two lanes it joins, with short links", () => {
    for (const c of tree.nodes
      .filter((n) => n.kind === "crossing")
      .slice(0, tree.directions.length - 1)) {
      const at = layout.nodes[c.id] as LayoutNode;
      const ends = c.links.map((id) => layout.nodes[id] as LayoutNode);
      for (const end of ends) {
        expect(Math.hypot(end.x - at.x, end.y - at.y), c.id).toBeLessThan(LANE_GAP / 2);
      }
      // The two lanes it joins lie either side of it across the lanes' axis.
      const sides = ends.map((e) => Math.sign(cross(e) - cross(at)));
      expect(sides).toContain(-1);
      expect(sides).toContain(1);
    }
  });

  it("R-22.10: gives every node but the start a rank counter on a free shoulder", () => {
    const ranks = layout.labels.filter((l) => l.role === "rank").map((l) => l.id);
    expect(ranks.sort()).toEqual(
      tree.nodes
        .filter((n) => n.id !== tree.startNodeId)
        .map((n) => n.id)
        .sort(),
    );
  });

  it("R-22.10: keeps everything drawn inside the bounds", () => {
    const b = layout.bounds;
    for (const n of nodes) {
      expect(n.x - n.r).toBeGreaterThan(b.x);
      expect(n.x + n.r).toBeLessThan(b.x + b.w);
      expect(n.y - n.r).toBeGreaterThan(b.y);
      expect(n.y + n.r).toBeLessThan(b.y + b.h);
    }
    for (const l of layout.labels) {
      expect(l.rect.x).toBeGreaterThan(b.x);
      expect(l.rect.x + l.rect.w).toBeLessThan(b.x + b.w);
      expect(l.rect.y).toBeGreaterThan(b.y);
      expect(l.rect.y + l.rect.h).toBeLessThan(b.y + b.h);
    }
    for (const link of layout.links) {
      for (const p of link.pts) {
        expect(p.x).toBeGreaterThan(b.x);
        expect(p.x).toBeLessThan(b.x + b.w);
        expect(p.y).toBeGreaterThan(b.y);
        expect(p.y).toBeLessThan(b.y + b.h);
      }
    }
  });

  it("R-22.12: draws every link of the record, a root link in two pieces around its lane header", () => {
    const drawn = new Set(layout.links.map((l) => [l.a, l.b].sort().join("|")));
    for (const n of tree.nodes) {
      for (const other of n.links)
        expect(drawn.has([n.id, other].sort().join("|")), `${n.id}-${other}`).toBe(true);
    }
    expect(layout.links.filter((l) => l.kind === "root")).toHaveLength(2 * tree.directions.length);
  });
});

describe("orientationFor", () => {
  it("runs lanes across a landscape view and down a portrait one", () => {
    expect(orientationFor(1280, 720)).toBe("across");
    expect(orientationFor(390, 844)).toBe("down");
  });
});

describe.each(SKILL_TREE_DEFS.map((t) => [t] as const))("focusLayout %# (R-22.10)", (tree) => {
  const full = layoutTree(tree, "down", namesFor(tree, "en"));
  it.each(tree.directions.map((d, i) => [d, i] as const))(
    "R-22.10: direction %s alone keeps its ten nodes, the start and only linked crossings",
    (_d, lane) => {
      const f = focusLayout(full, lane);
      const ids = Object.keys(f.nodes);
      const own = tree.nodes.filter((n) => n.direction === tree.directions[lane]).map((n) => n.id);
      for (const id of own) expect(ids).toContain(id);
      expect(ids).toContain(tree.startNodeId);
      const linkedCrossings = tree.nodes.filter(
        (n) => n.kind === "crossing" && n.links.some((l) => own.includes(l)),
      );
      expect(linkedCrossings).toHaveLength(2);
      for (const c of linkedCrossings) expect(ids).toContain(c.id);
      for (const id of ids) {
        const n = tree.nodes.find((x) => x.id === id);
        const ok =
          id === tree.startNodeId || own.includes(id) || n?.links.some((l) => own.includes(l));
        expect(ok).toBe(true);
      }
      expect(f.lanes.map((l) => l.index)).toEqual([lane]);
      for (const l of f.links) {
        expect(ids).toContain(l.a);
        expect(ids).toContain(l.b);
      }
      expect(f.bounds.w).toBeLessThan(full.bounds.w);
    },
  );
});
