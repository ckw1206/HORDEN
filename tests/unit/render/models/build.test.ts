import { describe, expect, it } from "vitest";
import { Box3, Vector3, type BufferGeometry } from "three";
import {
  ALL_LANE_RECIPES,
  PALETTE_HEX,
  PALETTE_LINEAR,
  PALETTE_TOKENS,
  PRES_OUTLINE_WIDTH_BOSS_M,
  PRES_OUTLINE_WIDTH_M,
  PROP_MODELS,
  PORTAL_MODEL,
  buildModelGeometry,
  buildOutlineGeometry,
  outlineWidthM,
  srgbToLinear,
  triangleCount,
  type ModelPart,
  type ModelShape,
} from "@/render/models";

/** 09 §11.11 (the build), 09 §10.8 (palette tokens), 09 §10.9 (outline hull). */

const part = (over: Partial<ModelPart> & { shape: ModelShape }): ModelPart => ({
  size: [1, 1, 1],
  offset: [0, 0, 0],
  color: "stone",
  ...over,
});

const bounds = (g: BufferGeometry): Box3 => {
  g.computeBoundingBox();
  return g.boundingBox!.clone();
};

/** Vertices a single part contributes, from building it alone. */
const partVertices = (p: ModelPart): number =>
  buildModelGeometry({ id: "probe", parts: [p] }).getAttribute("position").count;

describe("palette — 09 §10.8", () => {
  it("resolves every token to the hex of the table, in linear light", () => {
    expect(PALETTE_TOKENS.length).toBe(Object.keys(PALETTE_HEX).length);
    expect(PALETTE_HEX.ink).toBe("#2b2140");
    expect(PALETTE_HEX.warning).toBe("#ff4a2e");
    for (const token of PALETTE_TOKENS) {
      const hex = PALETTE_HEX[token];
      expect(hex, token).toMatch(/^#[0-9a-f]{6}$/);
      const v = Number.parseInt(hex.slice(1), 16);
      const [r, g, b] = PALETTE_LINEAR[token];
      expect(r).toBeCloseTo(srgbToLinear(((v >> 16) & 255) / 255), 9);
      expect(g).toBeCloseTo(srgbToLinear(((v >> 8) & 255) / 255), 9);
      expect(b).toBeCloseTo(srgbToLinear((v & 255) / 255), 9);
    }
  });

  it("uses no hex literal outside palette.ts anywhere in src/render, src/ui or src/app (09 §10.8)", async () => {
    const { readdirSync, readFileSync, statSync } = await import("node:fs");
    const { join } = await import("node:path");
    const hits: string[] = [];
    // 3, 4, 6 and 8 digit forms; a longer run of hex digits is not a colour.
    const hex = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![0-9a-zA-Z_])/;
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        // Source files only: a binary asset (a PNG atlas) can hold `#` and hex digits by chance.
        else if (
          /\.(?:ts|tsx|css)$/.test(path) &&
          hex.test(readFileSync(path, "utf8")) &&
          !path.endsWith("palette.ts") &&
          // UI v2 C17: national flag colours are not palette colours; the one exception.
          path !== join("src", "ui", "root", "kit", "flag-colors.ts")
        )
          hits.push(path);
      }
    };
    walk("src/render");
    walk("src/ui");
    walk("src/app");
    expect(hits).toEqual([]);
  });
});

describe("buildModelGeometry — 09 §11.11", () => {
  it("merges the parts: the vertex count is the sum of each part's, in one non-indexed geometry", () => {
    const a = part({ shape: "sphere", color: "ember_body" });
    const b = part({ shape: "box", color: "ink", offset: [0, 2, 0] });
    const c = part({ shape: "cone", color: "bark", offset: [1, 0, 0] });
    const merged = buildModelGeometry({ id: "probe", parts: [a, b, c] });
    expect(merged.getAttribute("position").count).toBe(
      partVertices(a) + partVertices(b) + partVertices(c),
    );
    expect(merged.getIndex()).toBeNull();
    expect(triangleCount(merged) * 3).toBe(merged.getAttribute("position").count);
    expect(Object.keys(merged.attributes).sort()).toEqual(["color", "normal", "position"]);
  });

  it("writes each part's palette token as a linear-light vertex colour, per vertex range", () => {
    const a = part({ shape: "sphere", color: "ember_body" });
    const b = part({ shape: "box", color: "ink", offset: [0, 2, 0] });
    const merged = buildModelGeometry({ id: "probe", parts: [a, b] });
    const colour = merged.getAttribute("color");
    const split = partVertices(a);
    expect(colour.itemSize).toBe(3);
    for (let i = 0; i < colour.count; i += 1) {
      const want = PALETTE_LINEAR[i < split ? "ember_body" : "ink"];
      expect(colour.getX(i)).toBeCloseTo(want[0], 6);
      expect(colour.getY(i)).toBeCloseTo(want[1], 6);
      expect(colour.getZ(i)).toBeCloseTo(want[2], 6);
    }
    // The two tokens differ, so the check could not pass by writing one colour everywhere.
    expect(PALETTE_LINEAR.ember_body[0]).not.toBeCloseTo(PALETTE_LINEAR.ink[0], 3);
  });

  it("takes size as the extent in the part's own frame and offset from the pivot", () => {
    const g = buildModelGeometry({
      id: "probe",
      parts: [part({ shape: "box", size: [2, 4, 6], offset: [1, 2, 3] })],
    });
    const b = bounds(g);
    expect([b.min.x, b.max.x]).toEqual([0, 2]);
    expect([b.min.y, b.max.y]).toEqual([0, 4]);
    expect([b.min.z, b.max.z]).toEqual([0, 6]);
  });

  it("rotates before offsetting, Euler XYZ in degrees", () => {
    const g = buildModelGeometry({
      id: "probe",
      parts: [part({ shape: "box", size: [1, 4, 1], rotationDeg: [0, 0, 90], offset: [0, 5, 0] })],
    });
    const b = bounds(g);
    // A tall box turned 90 degrees about Z lies along X, still centred on its offset.
    expect(b.max.x - b.min.x).toBeCloseTo(4, 5);
    expect(b.max.y - b.min.y).toBeCloseTo(1, 5);
    expect((b.max.y + b.min.y) / 2).toBeCloseTo(5, 5);
  });

  it("keeps the pivot at the feet for a unit model and at the centre for a projectile", () => {
    const bundle = (id: string) => ALL_LANE_RECIPES.find((r) => r.id === id)!;
    const unit = bounds(buildModelGeometry(bundle("basic_crawler")));
    expect(unit.min.y).toBeGreaterThanOrEqual(-1e-6);
    expect(unit.min.y).toBeLessThan(0.1);
    const orb = bounds(buildModelGeometry(bundle("xp_orb")));
    expect(orb.min.y).toBeLessThan(0);
    expect(orb.max.y).toBeCloseTo(-orb.min.y, 5);
  });

  it("builds a torus in XY facing +Z from outer width, outer height and tube diameter", () => {
    const g = buildModelGeometry({
      id: "probe",
      parts: [part({ shape: "torus", size: [2.4, 2.4, 0.2], segments: 12 })],
    });
    const b = bounds(g);
    expect(b.max.x - b.min.x).toBeCloseTo(2.4, 1);
    expect(b.max.y - b.min.y).toBeCloseTo(2.4, 1);
    expect(b.max.z - b.min.z).toBeCloseTo(0.2, 1);
  });

  it("builds a wedge as a triangular prism: apex up, extruded along Z", () => {
    const g = buildModelGeometry({
      id: "probe",
      parts: [part({ shape: "wedge", size: [2, 3, 4], offset: [0, 1.5, 0] })],
    });
    expect(triangleCount(g)).toBe(8);
    const b = bounds(g);
    expect([b.min.x, b.max.x, b.min.y, b.max.y, b.min.z, b.max.z]).toEqual([-1, 1, 0, 3, -2, 2]);
    const pos = g.getAttribute("position");
    const apexAbove = new Vector3();
    let topVerts = 0;
    for (let i = 0; i < pos.count; i += 1) {
      apexAbove.fromBufferAttribute(pos, i);
      if (apexAbove.y > 2.99) {
        topVerts += 1;
        expect(apexAbove.x).toBeCloseTo(0, 6);
      }
    }
    expect(topVerts).toBeGreaterThan(0);
  });

  it("builds every shape with positions, normals and colours of equal length", () => {
    const shapes: ModelShape[] = [
      "sphere",
      "box",
      "cylinder",
      "cone",
      "capsule",
      "torus",
      "octahedron",
      "icosahedron",
      "wedge",
    ];
    for (const shape of shapes) {
      const g = buildModelGeometry({ id: shape, parts: [part({ shape, size: [1, 1, 0.3] })] });
      const n = g.getAttribute("position").count;
      expect(n, shape).toBeGreaterThan(0);
      expect(g.getAttribute("normal").count, shape).toBe(n);
      expect(g.getAttribute("color").count, shape).toBe(n);
    }
  });

  it("builds every recipe in the registry, the props and the portal", () => {
    for (const recipe of [...ALL_LANE_RECIPES, ...PROP_MODELS, PORTAL_MODEL]) {
      const g = buildModelGeometry(recipe);
      expect(triangleCount(g), recipe.id).toBeGreaterThan(0);
      for (const v of g.getAttribute("position").array)
        expect(Number.isFinite(v), recipe.id).toBe(true);
    }
  });

  it("refuses a recipe with no parts, naming it", () => {
    expect(() => buildModelGeometry({ id: "empty", parts: [] })).toThrow(/"empty"/);
  });

  it("leaves detail parts out of the coarse level only (13 §7.5)", () => {
    const body = part({ shape: "box" });
    const accent = { ...part({ shape: "octahedron" }), detail: true };
    const model = { id: "accented", parts: [body, accent] };
    const plain = { id: "plain", parts: [body, { ...accent, detail: false }] };
    expect(triangleCount(buildModelGeometry(model))).toBe(12 + 8);
    expect(triangleCount(buildModelGeometry(model, 1))).toBe(12);
    expect(triangleCount(buildModelGeometry(plain, 1))).toBe(12 + 8);
    expect(() => buildModelGeometry({ id: "all-detail", parts: [accent] }, 1)).toThrow(
      /"all-detail"/,
    );
  });
});

describe("buildOutlineGeometry — 09 §10.9", () => {
  const body = () =>
    buildModelGeometry({
      id: "probe",
      parts: [part({ shape: "sphere", size: [2, 2, 2], offset: [0, 1, 0], segments: 12 })],
    });

  it("pushes every hull vertex outward along its normal by the width", () => {
    const g = body();
    const hull = buildOutlineGeometry(g, 0.1);
    const a = g.getAttribute("position");
    const h = hull.getAttribute("position");
    expect(h.count).toBe(a.count);
    for (let i = 0; i < a.count; i += 1) {
      const dx = h.getX(i) - a.getX(i);
      const dy = h.getY(i) - a.getY(i);
      const dz = h.getZ(i) - a.getZ(i);
      expect(Math.hypot(dx, dy, dz)).toBeCloseTo(0.1, 5);
    }
    // Outward: every hull vertex is farther from the sphere's centre than its body vertex.
    for (let i = 0; i < a.count; i += 1) {
      const r0 = Math.hypot(a.getX(i), a.getY(i) - 1, a.getZ(i));
      const r1 = Math.hypot(h.getX(i), h.getY(i) - 1, h.getZ(i));
      expect(r1).toBeGreaterThan(r0);
    }
  });

  it("grows the bounding box by the width on every side and leaves the body unchanged", () => {
    const g = body();
    const before = bounds(g);
    const hull = bounds(buildOutlineGeometry(g, 0.1));
    expect(bounds(g).equals(before)).toBe(true);
    expect(hull.max.y - before.max.y).toBeGreaterThan(0.09);
    expect(before.min.x - hull.min.x).toBeGreaterThan(0.09);
    expect(hull.max.z - before.max.z).toBeGreaterThan(0.09);
  });

  it("closes a hard edge: a box's hull has no gap, so its corners move diagonally", () => {
    const g = buildModelGeometry({
      id: "box",
      parts: [part({ shape: "box", size: [2, 2, 2], offset: [0, 1, 0] })],
    });
    const hull = buildOutlineGeometry(g, 0.1);
    const a = g.getAttribute("position");
    const h = hull.getAttribute("position");
    // Two vertices at one corner (different faces) land on the same hull point.
    const key = (x: number, y: number, z: number): string =>
      [x, y, z].map((v) => v.toFixed(4)).join(",");
    const byCorner = new Map<string, Set<string>>();
    for (let i = 0; i < a.count; i += 1) {
      const k = key(a.getX(i), a.getY(i), a.getZ(i));
      const set = byCorner.get(k) ?? new Set<string>();
      set.add(key(h.getX(i), h.getY(i), h.getZ(i)));
      byCorner.set(k, set);
    }
    for (const landed of byCorner.values()) expect(landed.size).toBe(1);
  });

  it("carries positions and normals only, and the boss width is thicker than the unit width", () => {
    const hull = buildOutlineGeometry(body(), PRES_OUTLINE_WIDTH_M);
    expect(Object.keys(hull.attributes).sort()).toEqual(["normal", "position"]);
    expect(outlineWidthM("none")).toBe(0);
    expect(outlineWidthM("unit")).toBe(PRES_OUTLINE_WIDTH_M);
    expect(outlineWidthM("boss")).toBe(PRES_OUTLINE_WIDTH_BOSS_M);
    expect(PRES_OUTLINE_WIDTH_BOSS_M).toBeGreaterThan(PRES_OUTLINE_WIDTH_M);
  });
});
