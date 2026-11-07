/**
 * The ten demon recipes (`16` §12.3): one per roster entry, inside the `09` §11.3
 * triangle budget, covering the collider (`09` §3.4), pivoted at the feet centre with
 * +Z forward (`09` §11.3), free of the reserved `warning` token (`09` §10.8), and
 * pairwise distinct in silhouette (`09` §10.2). Everything is computed from the recipe
 * data; nothing touches three.js.
 */

import { describe, expect, it } from "vitest";
import { MESH_KIND } from "@/core/contracts";
import { BOSS_DEFS } from "@/content/bosses";
import { ARCHETYPE_STATS } from "@/content/enemies";
import { ELITE_DEFS } from "@/content/enemies/elites";
import { DEMON_DIMS, DEMON_RECIPES } from "@/render/models/recipes/demons";
import type { ModelPart, ModelRecipe, ModelShape } from "@/render/models/types";

type Id = keyof typeof DEMON_DIMS;

/** `16` §12.1: the lane each demon draws in. */
const LANE: Record<Id, number> = {
  basic_crawler: MESH_KIND.ENEMY_BASIC,
  fast_skitter: MESH_KIND.ENEMY_FAST,
  tank_bulwark: MESH_KIND.ENEMY_TANK,
  ranged_spitter: MESH_KIND.ENEMY_RANGED,
  explosive_bloom: MESH_KIND.ENEMY_EXPLOSIVE,
  treasure_imp: MESH_KIND.ENEMY_TREASURE,
  elite_alpha: MESH_KIND.ENEMY_ELITE,
  elite_stormshell: MESH_KIND.ELITE_STORMSHELL,
  guardian_rootbeast: MESH_KIND.BOSS,
  finalboss_rootheart: MESH_KIND.BOSS_FINAL,
};

/** `09` §11.3's LOD0 triangle budget of each demon's asset class. */
const TRI_BUDGET: Record<Id, number> = {
  basic_crawler: 2500,
  fast_skitter: 2500,
  tank_bulwark: 4000,
  ranged_spitter: 3000,
  explosive_bloom: 3000,
  treasure_imp: 2500,
  elite_alpha: 5000,
  elite_stormshell: 5000,
  guardian_rootbeast: 25000,
  finalboss_rootheart: 25000,
};

const IDS = Object.keys(DEMON_DIMS) as Id[];
const bodyOf = (id: Id): ModelRecipe => {
  const r = DEMON_RECIPES.find((x) => x.id === id);
  if (r === undefined) throw new Error(`no recipe for ${id}`);
  return r;
};

/** A conservative triangle count per primitive at its authored segment count. */
function partTriangles(p: ModelPart): number {
  const s = p.segments;
  if (s === undefined && ["sphere", "cone", "cylinder", "capsule", "torus"].includes(p.shape)) {
    throw new Error(`part ${p.shape} has no explicit segments`);
  }
  const n = s ?? 0;
  const fixed: Partial<Record<ModelShape, number>> = {
    box: 12,
    octahedron: 8,
    icosahedron: 20,
    wedge: 12,
  };
  switch (p.shape) {
    case "sphere":
      return 2 * n * Math.ceil(n / 2);
    case "cone":
      return 3 * n;
    case "cylinder":
      return 4 * n;
    case "capsule":
      return 2 * n * (n + 1);
    case "torus":
      return 2 * n * 2 * n;
    default:
      return fixed[p.shape] ?? 0;
  }
}

const triangles = (r: ModelRecipe): number => r.parts.reduce((t, p) => t + partTriangles(p), 0);

interface Box {
  min: [number, number, number];
  max: [number, number, number];
}

/** The axis-aligned box of a part after its rotation (Euler XYZ) and offset. */
function partBox(p: ModelPart): Box {
  const [rx, ry, rz] = (p.rotationDeg ?? [0, 0, 0]).map((a) => (a * Math.PI) / 180);
  const cx = Math.cos(rx as number);
  const sx = Math.sin(rx as number);
  const cy = Math.cos(ry as number);
  const sy = Math.sin(ry as number);
  const cz = Math.cos(rz as number);
  const sz = Math.sin(rz as number);
  // R = Rx * Ry * Rz, rows as |entries| so a box's half-extent maps to the world half-extent.
  const m = [
    [cy * cz, -cy * sz, sy],
    [cx * sz + sx * sy * cz, cx * cz - sx * sy * sz, -sx * cy],
    [sx * sz - cx * sy * cz, sx * cz + cx * sy * sz, cx * cy],
  ];
  const half = p.size.map((v) => v / 2);
  const min: [number, number, number] = [0, 0, 0];
  const max: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const row = m[i] as number[];
    const e =
      Math.abs(row[0] as number) * (half[0] as number) +
      Math.abs(row[1] as number) * (half[1] as number) +
      Math.abs(row[2] as number) * (half[2] as number);
    min[i] = (p.offset[i] as number) - e;
    max[i] = (p.offset[i] as number) + e;
  }
  return { min, max };
}

function unionBox(parts: readonly ModelPart[]): Box {
  const out: Box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  for (const p of parts) {
    const b = partBox(p);
    for (let i = 0; i < 3; i++) {
      out.min[i] = Math.min(out.min[i] as number, b.min[i] as number);
      out.max[i] = Math.max(out.max[i] as number, b.max[i] as number);
    }
  }
  return out;
}

const EPS = 1e-6;

/** Lateral width and depth of the union reach the collider's width (`09` §3.4). */
function coversCollider(r: ModelRecipe, w: number): boolean {
  const b = unionBox(r.parts);
  return b.max[0] - b.min[0] >= w - EPS && b.max[2] - b.min[2] >= w - EPS;
}

const ROUND_SHAPES: readonly ModelShape[] = ["sphere", "capsule", "icosahedron", "octahedron"];

/** A coarse binary silhouette of the recipe on two axes, normalised to its own bounding box. */
function silhouette(r: ModelRecipe, a: 0 | 1 | 2, b: 0 | 1 | 2, n = 40): boolean[] {
  const u = unionBox(r.parts);
  const grid = new Array<boolean>(n * n).fill(false);
  const lo = [u.min[a] as number, u.min[b] as number];
  const span = [(u.max[a] as number) - lo[0]!, (u.max[b] as number) - lo[1]!];
  for (const p of r.parts) {
    const box = partBox(p);
    const round = ROUND_SHAPES.includes(p.shape);
    const ca = ((box.min[a] as number) + (box.max[a] as number)) / 2;
    const cb = ((box.min[b] as number) + (box.max[b] as number)) / 2;
    const ra = ((box.max[a] as number) - (box.min[a] as number)) / 2;
    const rb = ((box.max[b] as number) - (box.min[b] as number)) / 2;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const pa = lo[0]! + ((i + 0.5) / n) * span[0]!;
        const pb = lo[1]! + ((j + 0.5) / n) * span[1]!;
        const da = (pa - ca) / ra;
        const db = (pb - cb) / rb;
        const inside = round ? da * da + db * db <= 1 : Math.abs(da) <= 1 && Math.abs(db) <= 1;
        if (inside) grid[i * n + j] = true;
      }
    }
  }
  return grid;
}

function iou(x: boolean[], y: boolean[]): number {
  let inter = 0;
  let uni = 0;
  for (let i = 0; i < x.length; i++) {
    if (x[i] === true && y[i] === true) inter++;
    if (x[i] === true || y[i] === true) uni++;
  }
  return inter / uni;
}

/**
 * How far apart two silhouettes are, scale-free: the difference in bounding-box aspect
 * (width:height and depth:height, log scale) plus the part layout's mismatch on the XY
 * and XZ projections (one minus the overlap of the normalised outlines).
 */
function silhouetteDistance(p: ModelRecipe, q: ModelRecipe): number {
  const bp = unionBox(p.parts);
  const bq = unionBox(q.parts);
  const asp = (b: Box, i: 0 | 2): number => (b.max[i] - b.min[i]) / (b.max[1] - b.min[1]);
  const aspect =
    Math.abs(Math.log(asp(bp, 0) / asp(bq, 0))) + Math.abs(Math.log(asp(bp, 2) / asp(bq, 2)));
  const xy = 1 - iou(silhouette(p, 0, 1), silhouette(q, 0, 1));
  const xz = 1 - iou(silhouette(p, 0, 2), silhouette(q, 0, 2));
  return aspect + xy + xz;
}

/** The smallest pairwise distance the recipes must keep (`09` §10.2). */
const MIN_SILHOUETTE_DISTANCE = 0.2;

describe("demon recipes: roster (16 §12.3)", () => {
  it("has exactly one recipe per entry, on its own lane (16 §12.1)", () => {
    expect(DEMON_RECIPES.map((r) => r.id).sort()).toEqual([...IDS].sort());
    for (const id of IDS) expect(bodyOf(id).meshKind).toBe(LANE[id]);
    expect(new Set(DEMON_RECIPES.map((r) => r.meshKind)).size).toBe(DEMON_RECIPES.length);
  });

  it("gives units the unit outline and the two bosses the boss outline (09 §10.9)", () => {
    for (const id of IDS) {
      const boss = id === "guardian_rootbeast" || id === "finalboss_rootheart";
      expect(bodyOf(id).outline).toBe(boss ? "boss" : "unit");
    }
  });

  it("carries finite, positive procedural-animation multipliers (09 §10.10)", () => {
    for (const r of DEMON_RECIPES) {
      for (const v of Object.values(r.anim)) {
        expect(Number.isFinite(v)).toBe(true);
        expect(v).toBeGreaterThan(0);
      }
    }
  });
});

describe("demon recipes: triangle budget (09 §11.3)", () => {
  it.each(IDS)("%s stays within its class budget", (id) => {
    const t = triangles(bodyOf(id));
    expect(t).toBeGreaterThan(0);
    expect(t).toBeLessThanOrEqual(TRI_BUDGET[id]);
  });
});

describe("demon recipes: collider coverage (09 §3.4)", () => {
  it.each(IDS)("%s reaches its collider width and depth", (id) => {
    expect(coversCollider(bodyOf(id), DEMON_DIMS[id].w)).toBe(true);
  });

  it("is never narrower than the simulation's content capsule", () => {
    const cases: [string, { radius: number }][] = [];
    for (const [id, row] of ARCHETYPE_STATS) cases.push([id, row.capsule]);
    for (const d of BOSS_DEFS) cases.push([d.id, d.capsule]);
    for (const d of ELITE_DEFS) {
      const c = (d as { capsule?: { radius: number } }).capsule;
      if (c !== undefined) cases.push([d.id, c]);
    }
    expect(cases.length).toBeGreaterThanOrEqual(7);
    for (const [id, c] of cases) {
      expect(IDS).toContain(id);
      expect(coversCollider(bodyOf(id as Id), 2 * c.radius)).toBe(true);
    }
  });

  it("detects a recipe that tucks inside its collider (negative control)", () => {
    const r = bodyOf("tank_bulwark");
    const shrunk: ModelRecipe = {
      ...r,
      parts: r.parts.map((p) => ({
        ...p,
        size: [p.size[0] * 0.5, p.size[1], p.size[2] * 0.5],
        offset: [p.offset[0] * 0.5, p.offset[1], p.offset[2] * 0.5],
      })),
    };
    expect(coversCollider(shrunk, DEMON_DIMS.tank_bulwark.w)).toBe(false);
  });
});

describe("demon recipes: pivot and forward axis (09 §11.3)", () => {
  it.each(IDS)("%s stands on y = 0 with a left-right symmetric footprint", (id) => {
    const b = unionBox(bodyOf(id).parts);
    expect(Math.abs(b.min[1])).toBeLessThan(EPS);
    expect(Math.abs(b.min[0] + b.max[0])).toBeLessThan(EPS);
    // The lowest parts sit under the feet centre: within the collider radius of it in Z.
    const radius = DEMON_DIMS[id].w / 2;
    const low = bodyOf(id).parts.filter((p) => Math.abs(partBox(p).min[1]) < EPS);
    expect(low.length).toBeGreaterThan(0);
    for (const p of low) expect(Math.abs(p.offset[2])).toBeLessThanOrEqual(radius);
  });

  it.each(IDS)(
    "%s faces +Z: a mirrored ink pupil pair sits ahead of its eyes and the body",
    (id) => {
      const parts = bodyOf(id).parts;
      const pupils = parts.filter(
        (p) => p.color === "ink" && p.shape === "sphere" && p.offset[0] > 0 && p.offset[1] > 0,
      );
      expect(pupils.length).toBeGreaterThanOrEqual(1);
      for (const pupil of pupils) {
        const mirror = parts.find(
          (p) =>
            p.color === "ink" &&
            p.offset[0] === -pupil.offset[0] &&
            p.offset[1] === pupil.offset[1] &&
            p.offset[2] === pupil.offset[2],
        );
        expect(mirror).toBeDefined();
        const eye = parts.find(
          (p) =>
            p.color !== "ink" &&
            p.shape === "sphere" &&
            p.offset[0] === pupil.offset[0] &&
            p.offset[1] === pupil.offset[1] &&
            p.offset[2] < pupil.offset[2],
        );
        expect(eye).toBeDefined();
        expect(pupil.offset[2]).toBeGreaterThan(0);
      }
      const box = unionBox(parts);
      const mean = parts.reduce((s, p) => s + p.offset[2], 0) / parts.length;
      expect(Math.min(...pupils.map((p) => p.offset[2]))).toBeGreaterThan(mean);
      expect(box.max[2]).toBeGreaterThan(0);
    },
  );
});

describe("demon recipes: palette (09 §10.8)", () => {
  it("never uses the reserved warning token", () => {
    for (const r of DEMON_RECIPES) {
      for (const p of r.parts) expect(p.color).not.toBe("warning");
    }
  });

  it("names a segment count for every curved primitive, so the budget is exact", () => {
    for (const r of DEMON_RECIPES) {
      for (const p of r.parts) {
        if (["sphere", "cone", "cylinder", "capsule", "torus"].includes(p.shape)) {
          expect(p.segments).toBeGreaterThanOrEqual(3);
        }
      }
    }
  });

  it("keeps every size positive and finite", () => {
    for (const r of DEMON_RECIPES) {
      for (const p of r.parts) {
        for (const v of [...p.size, ...p.offset]) expect(Number.isFinite(v)).toBe(true);
        for (const v of p.size) expect(v).toBeGreaterThan(0);
      }
    }
  });
});

describe("demon recipes: distinct silhouettes (09 §10.2)", () => {
  const pairs: [Id, Id][] = [];
  for (let i = 0; i < IDS.length; i++) {
    for (let j = i + 1; j < IDS.length; j++) pairs.push([IDS[i] as Id, IDS[j] as Id]);
  }

  it.each(pairs)("%s and %s differ by aspect and part layout", (a, b) => {
    expect(silhouetteDistance(bodyOf(a), bodyOf(b))).toBeGreaterThan(MIN_SILHOUETTE_DISTANCE);
  });

  it("measures an identical recipe as distance zero (negative control)", () => {
    const r = bodyOf("basic_crawler");
    expect(silhouetteDistance(r, { ...r, parts: [...r.parts] })).toBeLessThan(EPS);
  });
});
