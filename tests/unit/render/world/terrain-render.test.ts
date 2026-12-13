import { describe, expect, it } from "vitest";
import { decodeTerrain, sampleTerrain } from "@/core/math";
import { requireRegion, type RegionDef } from "@/content/maps";
import { buildFloorGeometry, paintFloor } from "@/render/world/floor";
import { buildWaterGeometry } from "@/render/world/water";

const STYLE = { patchNoise: () => 0.5, cellM: 4, cells: 80, edgeBandM: 4 } as const;

describe("render/world terrain", () => {
  it("paintFloor lifts the floor vertices to the heightfield and resets them on a flat region", () => {
    const geometry = buildFloorGeometry(STYLE);
    const region = requireRegion("region_verdant_outer");
    paintFloor(geometry, region, STYLE);
    const position = geometry.getAttribute("position");
    const grid = decodeTerrain(region.terrain!);
    let top = 0;
    for (let i = 0; i < position.count; i += 1) {
      const expected = sampleTerrain(grid, position.getX(i), position.getZ(i));
      expect(position.getY(i)).toBeCloseTo(expected, 5);
      top = Math.max(top, position.getY(i));
    }
    expect(top).toBeGreaterThan(1.5);
    const flat = { ...requireRegion("region_verdant_outer") } as {
      -readonly [K in keyof RegionDef]?: RegionDef[K];
    };
    delete flat.terrain;
    paintFloor(geometry, flat as RegionDef, STYLE);
    for (let i = 0; i < position.count; i += 1) expect(position.getY(i)).toBe(0);
    geometry.dispose();
  });

  it("builds one merged quad set for a region's water and none for a dry region", () => {
    const outer = requireRegion("region_verdant_outer");
    const geometry = buildWaterGeometry(outer.water)!;
    expect(geometry.getAttribute("position").count).toBe(outer.water!.length * 4);
    expect(geometry.getIndex()!.count).toBe(outer.water!.length * 6);
    geometry.dispose();
    expect(buildWaterGeometry(requireRegion("region_rootheart_sanctum").water)).toBeNull();
  });
});
