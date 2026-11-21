import { describe, expect, it } from "vitest";
import { Box3 } from "three";
import { MESH_KIND } from "@/core/contracts";
import { PALETTE_HEX, buildModelGeometry, triangleCount, type ModelRecipe } from "@/render/models";
import { MODEL_LOOT_TRIANGLES_MAX, MODEL_PROC_PARTS_MAX } from "@/render/models/joints";
import { OBJECT_RECIPES } from "@/render/models/recipes/objects";

/**
 * R-24.7 and R-27.5: each gear rarity draws its own container, inside the loot-drop budgets,
 * and the four differ in shape as well as colour (`08` §12). Counts are read from the built
 * geometry.
 */

const GEAR = [
  ["common", MESH_KIND.LOOT_GEAR_COMMON, "drop.common"],
  ["rare", MESH_KIND.LOOT_GEAR_RARE, "drop.rare"],
  ["epic", MESH_KIND.LOOT_GEAR_EPIC, "drop.epic"],
  ["ultimate", MESH_KIND.LOOT_GEAR_ULTIMATE, "drop.ultimate"],
] as const;

function lane(meshKind: number): ModelRecipe {
  const found = OBJECT_RECIPES.find((r) => r.meshKind === meshKind);
  if (found === undefined) throw new Error(`no recipe on lane ${meshKind}`);
  return found;
}

/** The shapes of a recipe with their counts, colour left out: what reads without colour. */
function shapeSignature(recipe: ModelRecipe): string {
  const counts = new Map<string, number>();
  for (const part of recipe.parts) counts.set(part.shape, (counts.get(part.shape) ?? 0) + 1);
  return [...counts.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([shape, n]) => `${shape}×${n}`)
    .join(" ");
}

function boxSize(recipe: ModelRecipe): string {
  const geometry = buildModelGeometry(recipe);
  const box = new Box3().setFromBufferAttribute(geometry.getAttribute("position") as never);
  geometry.dispose();
  return [box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z]
    .map((v) => v.toFixed(3))
    .join(",");
}

describe("gear drop containers — R-24.7, R-27.5", () => {
  describe.each(GEAR)("%s", (_name, meshKind, token) => {
    const recipe = lane(meshKind);

    it("R-27.5: within MODEL_LOOT_TRIANGLES_MAX and MODEL_PROC_PARTS_MAX", () => {
      expect(recipe.parts.length).toBeGreaterThan(1);
      expect(recipe.parts.length).toBeLessThanOrEqual(MODEL_PROC_PARTS_MAX);
      const geometry = buildModelGeometry(recipe);
      const triangles = triangleCount(geometry);
      geometry.dispose();
      expect(triangles).toBeGreaterThan(12);
      expect(triangles).toBeLessThanOrEqual(MODEL_LOOT_TRIANGLES_MAX);
    });

    it("R-24.7: the container's body is in the rarity colour", () => {
      expect(recipe.parts[0]!.color).toBe(token);
    });
  });

  it("08 §12: the four rarities differ pairwise in shape and in bounding box", () => {
    const recipes = GEAR.map(([, meshKind]) => lane(meshKind));
    const shapes = recipes.map(shapeSignature);
    const boxes = recipes.map(boxSize);
    expect(new Set(shapes).size).toBe(GEAR.length);
    expect(new Set(boxes).size).toBe(GEAR.length);
  });
});

/** A token's hue in degrees, from its sRGB hex. */
function hueOf(token: string): number {
  const hex = PALETTE_HEX[token as keyof typeof PALETTE_HEX];
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255) as [
    number,
    number,
    number,
  ];
  const max = Math.max(r, g, b);
  const c = max - Math.min(r, g, b);
  if (c === 0) return 0;
  const h = max === r ? ((g - b) / c + 6) % 6 : max === g ? (b - r) / c + 2 : (r - g) / c + 4;
  return h * 60;
}

function hueGap(a: string, b: string): number {
  const gap = Math.abs(hueOf(a) - hueOf(b)) % 360;
  return Math.min(gap, 360 - gap);
}

/**
 * Pickups are unlit with no outline (`16` §12.4), so two touching parts in one token draw as one
 * flat shape: a part that defines the silhouette takes a token other than the body's.
 */
describe("gear containers read at the game camera — R-24.7, 16 §12.4", () => {
  it("R-24.7: the satchel is a rounded bag wider at the bottom, under a flap and a strap of their own tokens", () => {
    const parts = lane(MESH_KIND.LOOT_GEAR_RARE).parts;
    const body = parts.filter((p) => p.color === "drop.rare");
    expect(parts[0]!.shape).toBe("sphere");
    expect(body).toHaveLength(2);
    const [bottom, top] = [...body].sort((a, b) => a.offset[1] - b.offset[1]);
    expect(bottom!.size[0]).toBeGreaterThan(top!.size[0]);
    const flap = parts.find(
      (p) => p.shape === "box" && p.color !== "drop.rare" && p.size[0] >= top!.size[0],
    );
    expect(flap).toBeDefined();
    // The strap rises from the bag's sides to a peak above it: its parts lean in.
    const strap = parts.filter(
      (p) => p.offset[1] > top!.offset[1] && (p.rotationDeg?.[2] ?? 0) !== 0,
    );
    expect(strap.length).toBeGreaterThan(0);
    for (const p of strap) {
      expect(p.color).not.toBe("drop.rare");
      expect(p.color).not.toBe(flap!.color);
    }
  });

  it("R-24.7: the ornate chest's domed lid and corner caps contrast with the body and each other", () => {
    const parts = lane(MESH_KIND.LOOT_GEAR_ULTIMATE).parts;
    const lid = parts.filter((p) => p.shape === "cylinder");
    expect(lid).toHaveLength(1);
    expect(lid[0]!.color).not.toBe("drop.ultimate");
    const caps = parts.filter(
      (p) => p.shape === "octahedron" && p.size[0] === p.size[1] && p.size[1] === p.size[2],
    );
    expect(caps).toHaveLength(8);
    for (const cap of caps) {
      expect(cap.color).not.toBe("drop.ultimate");
      expect(cap.color).not.toBe(lid[0]!.color);
    }
  });

  it("R-24.7: the ornate chest's jewel is a loot token far in hue from the body", () => {
    const parts = lane(MESH_KIND.LOOT_GEAR_ULTIMATE).parts;
    const jewel = parts[parts.length - 1]!;
    expect(jewel.shape).toBe("octahedron");
    expect(jewel.color.startsWith("drop.")).toBe(true);
    expect(hueGap(jewel.color, "drop.ultimate")).toBeGreaterThanOrEqual(60);
  });

  it("R-24.7, R-4.1: every container's front detail sits on the -Z side, toward the camera at yaw 0", () => {
    const rare = lane(MESH_KIND.LOOT_GEAR_RARE).parts;
    const epic = lane(MESH_KIND.LOOT_GEAR_EPIC).parts;
    const ultimate = lane(MESH_KIND.LOOT_GEAR_ULTIMATE).parts;
    const flap = rare.filter((p) => p.shape === "box" && p.color === "bark" && p.size[2] < 0.1);
    const buckle = rare.filter((p) => p.color === "flower_gold");
    const lock = epic.filter((p) => p.shape === "box" && p.color === "ink");
    const jewel = ultimate.filter((p) => p.color === "drop.core");
    for (const group of [flap, buckle, lock, jewel]) {
      expect(group).toHaveLength(1);
      expect(group[0]!.offset[2]).toBeLessThan(0);
    }
  });

  it("R-24.7: no gear container borrows a demon token", () => {
    for (const [, meshKind] of GEAR) {
      for (const p of lane(meshKind).parts) expect(p.color.startsWith("demon_")).toBe(false);
    }
  });
});
