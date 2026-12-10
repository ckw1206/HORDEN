import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MESH_KIND } from "@/core/contracts";
import type { ModelPart, ModelRecipe, ModelVec3 } from "@/render/models/types";
import { FAMILIAR_RECIPES } from "@/render/models/recipes/familiars";
import { HAND_ANCHORS, PROP_TOKENS, isPropPart } from "@/render/models/recipes/familiars/props";
import {
  FAMILIAR_CAPSULE_HEIGHT_M,
  FAMILIAR_CAPSULE_RADIUS_M,
  FAMILIAR_SEGMENTS,
} from "@/render/models/recipes/familiars/scale";

/**
 * The three familiars (`16` §12.2) against the model rules of `09` §11.3, §3.4, §10.7:
 * each is one merged geometry inside the player triangle row, its lateral extent covers
 * the `R-2.7` capsule, its pivot is the feet centre, it faces `+Z`, and its head is at
 * least `PRES_CHIBI_HEAD_FRAC` of its height. Every number is computed from recipe data.
 */

/** `09` §10.10 `PRES_CHIBI_HEAD_FRAC`. */
const PRES_CHIBI_HEAD_FRAC = 0.42;
/** `09` §11.3: the Player row's LOD0 maximum. */
const PLAYER_TRIANGLE_BUDGET = 8000;

const LANE: Readonly<Record<string, number>> = {
  emberling: MESH_KIND.PLAYER,
  aquafin: MESH_KIND.PLAYER_AQUAFIN,
  thornback: MESH_KIND.PLAYER_THORNBACK,
};

/** Tokens a familiar may use: its own family plus the shared ink and cream-style accents. */
const FAMILY_TOKENS: Readonly<Record<string, readonly string[]>> = {
  emberling: ["ember_body", "ember_flame", "ember_cream", "ink"],
  aquafin: ["aqua_body", "aqua_fin", "aqua_pale", "ink"],
  thornback: ["thorn_body", "thorn_shell", "thorn_belly", "leaf_light", "ink"],
};

function triangles(part: ModelPart): number {
  const s = part.segments ?? FAMILIAR_SEGMENTS;
  switch (part.shape) {
    case "sphere":
    case "capsule":
      return s * (2 * s - 2); // upper bound: as many height rings as radial segments
    case "box":
      return 12;
    case "cylinder":
    case "cone":
      return 4 * s;
    case "torus":
      return 4 * s * s;
    case "octahedron":
    case "wedge":
      return 8;
    case "icosahedron":
      return 20;
  }
}

function rad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** Half extents of a part's rotated bounding box (Euler XYZ, degrees). */
function halfExtents(part: ModelPart): ModelVec3 {
  const [rx, ry, rz] = (part.rotationDeg ?? [0, 0, 0]).map(rad) as [number, number, number];
  const [cx, sx, cy, sy, cz, sz] = [
    Math.cos(rx),
    Math.sin(rx),
    Math.cos(ry),
    Math.sin(ry),
    Math.cos(rz),
    Math.sin(rz),
  ];
  // M = Rx * Ry * Rz
  const m = [
    [cy * cz, -cy * sz, sy],
    [cx * sz + sx * sy * cz, cx * cz - sx * sy * sz, -sx * cy],
    [sx * sz - cx * sy * cz, sx * cz + cx * sy * sz, cx * cy],
  ];
  const h = part.size.map((v) => v / 2);
  return [0, 1, 2].map((i) =>
    [0, 1, 2].reduce((acc, j) => acc + Math.abs(m[i]![j]!) * h[j]!, 0),
  ) as unknown as ModelVec3;
}

interface Bounds {
  readonly min: ModelVec3;
  readonly max: ModelVec3;
}

function bounds(parts: readonly ModelPart[]): Bounds {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) {
    const h = halfExtents(p);
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i]!, p.offset[i]! - h[i]!);
      max[i] = Math.max(max[i]!, p.offset[i]! + h[i]!);
    }
  }
  return { min, max };
}

/** The head: the sphere with the tallest extent, the higher one winning a tie. */
function headOf(recipe: ModelRecipe): ModelPart {
  const spheres = recipe.parts.filter((p) => p.shape === "sphere");
  return spheres.reduce((best, p) =>
    p.size[1] > best.size[1] || (p.size[1] === best.size[1] && p.offset[1] > best.offset[1])
      ? p
      : best,
  );
}

const W = 2 * FAMILIAR_CAPSULE_RADIUS_M;

/** Parts of each class's prop: bow (grip, two limbs, string), staff (shaft, head, flame), sword and shield (grip, guard, blade; rim, face, boss). */
const PROP_PARTS: Readonly<Record<string, number>> = { aquafin: 4, emberling: 3, thornback: 6 };

describe("familiar recipes (16 §12.2)", () => {
  it("R-2.7: the scale constants equal the rulebook's player capsule", () => {
    const text = readFileSync("docs/design/01-core-rules.md", "utf8");
    const radius = /`PLAYER_CAPSULE_RADIUS_M`\s*\|\s*([0-9.]+)/.exec(text)?.[1];
    const height = /`PLAYER_CAPSULE_HEIGHT_M`\s*\|\s*([0-9.]+)/.exec(text)?.[1];
    expect(Number(radius)).toBe(FAMILIAR_CAPSULE_RADIUS_M);
    expect(Number(height)).toBe(FAMILIAR_CAPSULE_HEIGHT_M);
  });

  it("lists exactly the three familiars, each in its own lane", () => {
    expect(FAMILIAR_RECIPES.map((r) => r.id)).toEqual(["emberling", "aquafin", "thornback"]);
    for (const r of FAMILIAR_RECIPES) expect(r.meshKind).toBe(LANE[r.id]);
    expect(new Set(FAMILIAR_RECIPES.map((r) => r.meshKind)).size).toBe(3);
  });

  describe.each(FAMILIAR_RECIPES.map((r) => [r.id, r] as const))("%s", (id, full) => {
    // The body is the creature without its held prop (`09` §15.5): the geometry rules below
    // are about the creature; the prop has its own tests.
    const recipe: ModelRecipe = { ...full, parts: full.parts.filter((p) => !isPropPart(p)) };

    it("09 §11.3: the triangle estimate is within the Player row", () => {
      const total = full.parts.reduce((n, p) => n + triangles(p), 0);
      expect(total).toBeGreaterThan(0);
      expect(total).toBeLessThanOrEqual(PLAYER_TRIANGLE_BUDGET);
    });

    it("09 §3.4: the parts cover the capsule laterally", () => {
      const b = bounds(recipe.parts);
      expect(b.max[0] - b.min[0]).toBeGreaterThanOrEqual(W);
      expect(b.max[2] - b.min[2]).toBeGreaterThanOrEqual(W);
    });

    it("09 §11.3: the pivot is the feet centre", () => {
      const b = bounds(recipe.parts);
      expect(b.min[1]).toBeGreaterThanOrEqual(-0.01);
      expect(b.min[1]).toBeLessThanOrEqual(0.02);
      expect(Math.abs((b.min[0] + b.max[0]) / 2)).toBeLessThan(0.01);
      expect(Math.abs((b.min[2] + b.max[2]) / 2)).toBeLessThan(0.3 * W);
    });

    it("09 §11.3: forward is +Z (the face sits ahead of the body centre)", () => {
      const b = bounds(recipe.parts);
      const centreZ = (b.min[2] + b.max[2]) / 2;
      const face = recipe.parts.filter((p) => p.color === "ink");
      expect(face.length).toBeGreaterThanOrEqual(2);
      for (const p of face) expect(p.offset[2]).toBeGreaterThan(centreZ);
      const head = headOf(recipe);
      expect(head.offset[2]).toBeGreaterThan(0);
    });

    it("09 §10.7: the head is at least PRES_CHIBI_HEAD_FRAC of the visual height", () => {
      const b = bounds(recipe.parts);
      const head = headOf(recipe);
      expect(head.size[1] / (b.max[1] - b.min[1])).toBeGreaterThanOrEqual(PRES_CHIBI_HEAD_FRAC);
    });

    it("09 §10.8: colours are palette tokens of the familiar's own family, never hex", () => {
      for (const p of full.parts) {
        expect(p.color.startsWith("#")).toBe(false);
        expect([...FAMILY_TOKENS[id]!, ...PROP_TOKENS]).toContain(p.color);
      }
    });

    it("09 §15.5: holds exactly its class's prop at its 16 §12.2 hand anchor", () => {
      const prop = full.parts.filter(isPropPart);
      expect(prop.length).toBeGreaterThan(0);
      expect(prop.length).toBe(PROP_PARTS[id]);
      const anchor = HAND_ANCHORS[id as keyof typeof HAND_ANCHORS];
      // The prop is a small object about its grip: every part within 1.25 m of the anchor.
      for (const p of prop) {
        // A two-handed kit (the Warrior's sword and shield) holds one part in each hand.
        const dx = Math.min(
          Math.abs(p.offset[0] - anchor[0] * W),
          Math.abs(p.offset[0] + anchor[0] * W),
        );
        const dy = p.offset[1] - anchor[1] * FAMILIAR_CAPSULE_HEIGHT_M;
        const dz = p.offset[2] - anchor[2] * W;
        expect(Math.hypot(dx, dy, dz), `${id} prop part`).toBeLessThan(1.25);
      }
      // The grip sits on the creature's right (+x), forward of the body centre.
      expect(anchor[0]).toBeGreaterThan(0);
      expect(anchor[2]).toBeGreaterThan(0);
    });

    it("09 §10.9: draws the unit ink outline, with a mirrored left and right", () => {
      expect(recipe.outline).toBe("unit");
      // The body mirrors; the one-handed prop is the only asymmetry.
      const sum = recipe.parts.reduce((a, p) => a + p.offset[0], 0);
      expect(Math.abs(sum)).toBeLessThan(1e-9);
    });
  });
});
