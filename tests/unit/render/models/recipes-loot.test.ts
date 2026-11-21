import { describe, expect, it } from "vitest";
import { Box3 } from "three";
import { MESH_KIND } from "@/core/contracts";
import { buildModelGeometry, triangleCount, type ModelRecipe } from "@/render/models";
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
