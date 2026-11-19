/**
 * Tree layout (`21` §8, R-22.10): three lanes per class, the smallest in the middle, tiers
 * visibly distinct, no node on another, and no connector through a node or a label, for every
 * class in both orientations.
 */
import { describe, expect, it } from "vitest";
import { branchLabel, SKILL_TREE_DEFS, type SkillTreeDef } from "@/content/skill-trees";
import {
  CLEARANCE,
  distToSegment,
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
  lane: (id: string | null) => (id === null ? "" : branchLabel(id)[lang]),
});
const ORIENTATIONS: readonly Orientation[] = ["down", "across"];
const CASES = SKILL_TREE_DEFS.flatMap((t) =>
  ORIENTATIONS.flatMap((o) => (["en", "zh"] as const).map((l) => [t, o, l] as const)),
);

describe.each(CASES)("layoutTree %# (R-22.10)", (tree, orientation, lang) => {
  const layout = layoutTree(tree, orientation, namesFor(tree, lang));
  const nodes = Object.values(layout.nodes) as LayoutNode[];

  it("R-22.10: places every node once, in three lanes with the shortest in the middle", () => {
    expect(nodes).toHaveLength(tree.nodes.length);
    expect(layout.lanes).toHaveLength(3);
    const sizes = layout.lanes.map((l) => l.nodeIds.length);
    expect(sizes[1]).toBe(Math.min(...sizes));
    expect(sizes.reduce((a, b) => a + b, 0)).toBe(tree.nodes.length - 1);
  });

  it("mirrors the outer lanes about the start node's axis", () => {
    const cross = (n: LayoutNode) => (orientation === "down" ? n.x : n.y);
    const at = (lane: number) => cross(layout.nodes[layout.lanes[lane]!.nodeIds[0]!] as LayoutNode);
    expect(at(0)).toBeCloseTo(-at(2), 6);
    expect(at(1)).toBeCloseTo(0, 6);
    expect(cross(layout.nodes[tree.startNodeId] as LayoutNode)).toBeCloseTo(0, 6);
  });

  it("draws the three tiers at three different sizes", () => {
    expect(new Set(nodes.map((n) => n.r)).size).toBe(3);
    for (const n of nodes) {
      const expected = n.kind === "bud" ? "passive" : n.kind === "bloom" ? "skill" : "core";
      expect(n.tier).toBe(expected);
      expect(n.r).toBe(TIER_RADIUS[n.tier]);
    }
    expect(TIER_RADIUS.core).toBeGreaterThan(TIER_RADIUS.skill);
    expect(TIER_RADIUS.skill).toBeGreaterThan(TIER_RADIUS.passive);
  });

  it("never overlaps two nodes", () => {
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

  it("sends no connector through another node", () => {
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

  it("sends no connector through a label, and no label onto a node or another label", () => {
    for (const link of layout.links) {
      for (const [p, q] of visibleSegments(layout, link)) {
        for (const label of layout.labels) {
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

  it("gives every node but the start a rank counter on a free shoulder", () => {
    const ranks = layout.labels.filter((l) => l.role === "rank").map((l) => l.id);
    expect(ranks.sort()).toEqual(
      tree.nodes
        .filter((n) => n.id !== tree.startNodeId)
        .map((n) => n.id)
        .sort(),
    );
  });

  it("keeps everything drawn inside the bounds", () => {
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
  });

  it("joins the outer lanes with one arc under the middle lane's node, and every other bridge straight", () => {
    const bridges = layout.links.filter((l) => l.kind === "bridge");
    expect(bridges).toHaveLength(6);
    for (const l of bridges) {
      const far =
        Math.abs(
          (layout.nodes[l.a] as LayoutNode).lane - (layout.nodes[l.b] as LayoutNode).lane,
        ) === 2;
      expect(l.pts.length > 2).toBe(far);
    }
  });
});

describe("orientationFor", () => {
  it("runs lanes across a landscape view and down a portrait one", () => {
    expect(orientationFor(1280, 720)).toBe("across");
    expect(orientationFor(390, 844)).toBe("down");
  });
});
