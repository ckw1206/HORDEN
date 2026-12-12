import { describe, expect, it } from "vitest";
import { decodeTerrain, sampleTerrain, type TerrainDef } from "@/core/math";
import { MAP_DEFS, requireRegion } from "@/content/maps";
import { groundFor, sampleGroundHeight } from "@/sim/world";

describe("core/math terrain: bilinear heightfield", () => {
  const def: TerrainDef = { cellM: 2, cols: 3, originX: -2, originZ: -2, levels: "000040000" };
  const grid = decodeTerrain(def);

  it("returns the cell value at a grid point, the bilinear mean between, and clamps outside", () => {
    expect(sampleTerrain(grid, 0, 0)).toBe(1);
    expect(sampleTerrain(grid, -2, -2)).toBe(0);
    expect(sampleTerrain(grid, 1, 0)).toBeCloseTo(0.5, 6);
    expect(sampleTerrain(grid, 1, 1)).toBeCloseTo(0.25, 6);
    expect(sampleTerrain(grid, 99, 99)).toBe(0);
  });

  it("rejects a levels string of the wrong length", () => {
    expect(() => decodeTerrain({ ...def, levels: "00" })).toThrow(/needs 9/);
  });
});

describe("terrain content: the bigger main arenas", () => {
  const regions = MAP_DEFS.flatMap((m) => [...m.regions.keys()].map((id) => requireRegion(id)));
  const withTerrain = regions.filter((r) => r.terrain !== undefined);

  it("every main arena (regions 1-2 of each map) carries a heightfield covering its bounds", () => {
    expect(withTerrain.length).toBe(4);
    for (const r of withTerrain) {
      const t = r.terrain!;
      expect(t.originX).toBeLessThanOrEqual(r.bounds.minX);
      expect(t.originX + (t.cols - 1) * t.cellM).toBeGreaterThanOrEqual(r.bounds.maxX);
      decodeTerrain(t);
    }
  });

  it("the middle of the arena stays flat, so the original authored play space is unchanged", () => {
    for (const r of withTerrain) {
      const grid = decodeTerrain(r.terrain!);
      for (let x = -50; x <= 50; x += 5)
        for (let z = -50; z <= 50; z += 5) expect(sampleTerrain(grid, x, z)).toBe(0);
    }
  });

  it("no slope is steeper than 55 degrees between neighbouring grid points (cliffs are rocks)", () => {
    for (const r of withTerrain) {
      const g = decodeTerrain(r.terrain!);
      let max = 0;
      for (let row = 0; row < g.cols; row += 1)
        for (let col = 0; col < g.cols - 1; col += 1) {
          max = Math.max(
            max,
            Math.abs(g.heights[row * g.cols + col + 1]! - g.heights[row * g.cols + col]!),
            Math.abs(g.heights[(col + 1) * g.cols + row]! - g.heights[col * g.cols + row]!),
          );
        }
      expect(Math.atan2(max, g.cellM)).toBeLessThan((55 * Math.PI) / 180);
    }
  });

  it("ground sits flat under every blocking obstacle, pond and spawn-free solid", () => {
    for (const r of withTerrain) {
      const grid = decodeTerrain(r.terrain!);
      for (const o of r.obstacles) {
        if (o.id.startsWith("prop_") || (o.aabb.maxY <= 0.4 && !o.id.startsWith("pond_"))) continue;
        const cx = (o.aabb.minX + o.aabb.maxX) / 2;
        const cz = (o.aabb.minZ + o.aabb.maxZ) / 2;
        expect(sampleTerrain(grid, cx, cz), `${r.id} ${o.id}`).toBeLessThanOrEqual(0.5);
      }
    }
  });

  it("the ground query is max(terrain, platforms) and is unchanged where there is no terrain", () => {
    const r = requireRegion("region_verdant_outer");
    const ground = groundFor(r);
    expect(sampleGroundHeight(ground, 0, 46)).toBe(1.5);
    const flat = groundFor(requireRegion("region_rootheart_sanctum"));
    expect(flat.terrain).toBeUndefined();
    let hill = 0;
    for (let x = -118; x <= 118; x += 4) hill = Math.max(hill, sampleGroundHeight(ground, x, 100));
    expect(hill).toBeGreaterThan(1);
  });

  it("every pond has water and an obstacle, and water levels stay under the shore", () => {
    for (const r of withTerrain) {
      for (const w of r.water ?? []) expect(w.levelM).toBeLessThan(0.3);
      const ponds = r.obstacles.filter((o) => o.id.startsWith("pond_"));
      const deep = (r.water ?? []).filter((w) => w.deep);
      expect(deep.length).toBe(ponds.length);
    }
  });
});
