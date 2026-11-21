import { describe, expect, it } from "vitest";
import { MESH_KIND } from "@/core/contracts";
import {
  ALL_LANE_RECIPES,
  CENTRED_LIFT_M,
  LANE_COUNT,
  LANE_IDS,
  LANE_MODELS,
  LOD_TRIANGLE_THRESHOLD,
  PROP_MODELS,
  laneIndexForMeshKind,
  modelExtentY,
} from "@/render/models";

/** 10 §8 R20 (model recipes), 16 §12.1 (lanes), 09 §11.11 rule 5 (fallback to kind 0). */
describe("model registry — 16 §12.1", () => {
  it("has exactly one recipe for every lane of the contract, at the index equal to the lane", () => {
    const named = Object.values(MESH_KIND)
      .slice()
      .sort((a, b) => a - b);
    expect([...LANE_IDS]).toEqual(named);
    expect(LANE_COUNT).toBe(28);
    expect(LANE_MODELS).toHaveLength(28);
    LANE_MODELS.forEach((model, index) => {
      expect(model.meshKind).toBe(index);
      expect(model.recipe.meshKind).toBe(index);
    });
    const lanes = ALL_LANE_RECIPES.map((r) => r.meshKind).sort((a, b) => a - b);
    expect(lanes).toEqual(named);
    expect(new Set(ALL_LANE_RECIPES.map((r) => r.id)).size).toBe(ALL_LANE_RECIPES.length);
  });

  it("draws a lane that is not defined as lane 0, never as another archetype", () => {
    for (const bad of [-1, 28, 29, 100, 2.5, Number.NaN, Number.NEGATIVE_INFINITY]) {
      expect(laneIndexForMeshKind(bad), String(bad)).toBe(MESH_KIND.UNSPECIFIED_OR_PROJECTILE);
    }
    for (const lane of LANE_IDS) expect(laneIndexForMeshKind(lane)).toBe(lane);
    expect(LANE_MODELS[0]!.recipe.id).toBe("bolt_friendly");
  });

  it("derives height from the parts, and centres only projectiles and pickups", () => {
    for (const model of LANE_MODELS) {
      const extent = modelExtentY(model.recipe);
      const centred = model.liftM > 0;
      expect(model.heightM, model.recipe.id).toBeCloseTo(
        centred ? extent.max - extent.min : extent.max,
        9,
      );
      expect(centred, model.recipe.id).toBe(
        model.cls === "projectile" || model.cls === "pickup" || model.cls === "loot",
      );
      if (centred) expect(model.liftM).toBe(CENTRED_LIFT_M);
    }
  });

  it("counts a lane's coarse level in the same load-time pass, mirroring the body where there is none (13 §7.5)", () => {
    for (const model of LANE_MODELS) {
      expect(model.hasLod, model.recipe.id).toBe(model.bodyTriangles > LOD_TRIANGLE_THRESHOLD);
      if (model.hasLod) {
        expect(model.coarseTriangles, model.recipe.id).toBeLessThan(model.bodyTriangles);
      } else {
        expect(model.coarseTriangles, model.recipe.id).toBe(model.bodyTriangles);
      }
    }
  });

  it("keeps the unlaned props out of the lane table", () => {
    const laned = new Set(ALL_LANE_RECIPES.map((r) => r.id));
    for (const prop of PROP_MODELS) expect(laned.has(prop.id), prop.id).toBe(false);
    expect(PROP_MODELS.length).toBeGreaterThan(0);
  });
});
