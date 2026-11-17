/**
 * The drawn static set equals `buildColliderSet` (`07` §3.2, R-2.3, R-2.4), each region draws
 * its own ground tokens (`09` §10.8, §10.9), and a region change rebuilds (R-13.1).
 */
import { describe, expect, it } from "vitest";
import {
  VERDANT_REGIONS,
  buildColliderSet,
  type Aabb,
  type RegionDef,
} from "@/content/maps/verdant_wilds";
import { requireRegion } from "@/content/maps";
import { PALETTE_LINEAR, type PaletteToken } from "@/render/models";
import { VERTS_PER_BOX, REGION_LOOKS } from "@/render/world";
import { makeFrame, makeWorld } from "./world-fixture";

/** The min and max of vertices `[from, to)` of a position attribute, as an AABB. */
function vertexBounds(
  position: { getX(i: number): number; getY(i: number): number; getZ(i: number): number },
  from: number,
  to: number,
): Aabb {
  const b = {
    minX: Infinity,
    maxX: -Infinity,
    minY: Infinity,
    maxY: -Infinity,
    minZ: Infinity,
    maxZ: -Infinity,
  };
  for (let i = from; i < to; i += 1) {
    b.minX = Math.min(b.minX, position.getX(i));
    b.maxX = Math.max(b.maxX, position.getX(i));
    b.minY = Math.min(b.minY, position.getY(i));
    b.maxY = Math.max(b.maxY, position.getY(i));
    b.minZ = Math.min(b.minZ, position.getZ(i));
    b.maxZ = Math.max(b.maxZ, position.getZ(i));
  }
  return b;
}

function expectDrawnSetEquals(
  region: RegionDef,
  world: ReturnType<typeof makeWorld>["world"],
): void {
  const set = buildColliderSet(region);
  expect(world.region.id).toBe(region.id);
  expect(world.entries.length).toBe(set.entries.length);
  const geometry = world.boxMesh.geometry;
  const position = geometry.getAttribute("position");
  expect(position.count).toBe(set.entries.length * VERTS_PER_BOX);
  for (let i = 0; i < set.entries.length; i += 1) {
    const want = set.entries[i]!;
    expect(world.entries[i]!.id).toBe(want.id);
    expect(world.entries[i]!.source).toBe(want.source);
    const drawn = vertexBounds(position, i * VERTS_PER_BOX, (i + 1) * VERTS_PER_BOX);
    const a = want.aabb;
    expect(drawn.minX).toBe(Math.fround(a.minX));
    expect(drawn.maxX).toBe(Math.fround(a.maxX));
    expect(drawn.minY).toBe(Math.fround(a.minY));
    expect(drawn.maxY).toBe(Math.fround(a.maxY));
    expect(drawn.minZ).toBe(Math.fround(a.minZ));
    expect(drawn.maxZ).toBe(Math.fround(a.maxZ));
    // The camera's copy is the same box.
    expect(world.boxes[i * 6]).toBe(a.minX);
    expect(world.boxes[i * 6 + 4]).toBe(a.maxY);
  }
}

/** Every floor vertex colour is one of `tokens`. */
function floorColorsAreFrom(
  world: ReturnType<typeof makeWorld>["world"],
  tokens: readonly PaletteToken[],
): void {
  const color = world.floor.geometry.getAttribute("color");
  const allowed = tokens.map((t) => PALETTE_LINEAR[t]);
  for (let i = 0; i < color.count; i += 1) {
    const ok = allowed.some(
      (c) =>
        Math.abs(c[0] - color.getX(i)) < 1e-6 &&
        Math.abs(c[1] - color.getY(i)) < 1e-6 &&
        Math.abs(c[2] - color.getZ(i)) < 1e-6,
    );
    if (!ok) throw new Error(`floor vertex ${i} is not one of ${tokens.join(", ")}`);
  }
}

describe("render/world static set — 07 §3.2, R-2.3, R-2.4", () => {
  it("draws, for each region, exactly the buildColliderSet boxes (platforms, ramps, obstacles, 4 walls)", () => {
    const { world } = makeWorld();
    for (let i = 0; i < VERDANT_REGIONS.length; i += 1) {
      world.update(makeFrame({ regionIndex: i + 1 }));
      // The played region: the authored record plus its generated prop colliders.
      const played = requireRegion(VERDANT_REGIONS[i]!.id);
      expectDrawnSetEquals(played, world);
      const sources = world.entries.map((e) => e.source);
      expect(sources.filter((s) => s === "wall")).toHaveLength(4);
      expect(sources.filter((s) => s === "elevation").length).toBe(
        VERDANT_REGIONS[i]!.elevation.length,
      );
      expect(sources.filter((s) => s === "obstacle").length).toBe(played.obstacles.length);
      expect(played.obstacles.length).toBeGreaterThanOrEqual(VERDANT_REGIONS[i]!.obstacles.length);
    }
    world.dispose();
  });

  it("is not vacuous: every region has platforms and obstacles to draw", () => {
    for (const region of VERDANT_REGIONS) {
      expect(buildColliderSet(region).entries.length).toBeGreaterThan(4);
    }
  });

  it("rebuilds when the region changes, and only then", () => {
    const { world } = makeWorld();
    expect(world.region.regionIndex).toBe(1);
    const first = world.boxMesh.geometry;
    expect(world.update(makeFrame({ regionIndex: 1 }))).toBe(false);
    expect(world.boxMesh.geometry).toBe(first);

    let disposed = false;
    first.addEventListener("dispose", () => {
      disposed = true;
    });
    expect(world.update(makeFrame({ regionIndex: 2 }))).toBe(true);
    expect(world.region.regionIndex).toBe(2);
    expect(world.boxMesh.geometry).not.toBe(first);
    expect(disposed).toBe(true);

    expect(world.update(makeFrame({ regionIndex: 3 }))).toBe(true);
    expect(world.region.regionIndex).toBe(3);
    expect(world.update(makeFrame({ regionIndex: 1 }))).toBe(true);
    expect(world.region.regionIndex).toBe(1);
    world.dispose();
  });

  it("ignores a region index outside 1..3 and a frame without one", () => {
    const { world } = makeWorld();
    expect(world.update(makeFrame({ regionIndex: 7 }))).toBe(false);
    expect(world.update(makeFrame({ regionIndex: 0 }))).toBe(false);
    expect(world.update(makeFrame({ regionIndex: 1.5 }))).toBe(false);
    expect(world.update(makeFrame({}))).toBe(false);
    expect(world.region.regionIndex).toBe(1);
    world.dispose();
  });

  it("paints each region's ground tokens: grass_*, grove_*, sanctum_* plus the path_sand edge", () => {
    const { world } = makeWorld();
    for (let i = 0; i < VERDANT_REGIONS.length; i += 1) {
      const region = VERDANT_REGIONS[i]!;
      world.update(makeFrame({ regionIndex: i + 1 }));
      const g = REGION_LOOKS[region.id].ground;
      floorColorsAreFrom(world, [g.dark, g.mid, g.light, "path_sand"]);
    }
    world.update(makeFrame({ regionIndex: 2 }));
    floorColorsAreFrom(world, ["grove_dark", "grove_mid", "grove_light", "path_sand"]);
    world.update(makeFrame({ regionIndex: 3 }));
    floorColorsAreFrom(world, ["sanctum_dark", "sanctum_mid", "sanctum_light", "path_sand"]);
    // Control: region 3's floor is not region 2's.
    expect(() =>
      floorColorsAreFrom(world, ["grove_dark", "grove_mid", "grove_light", "path_sand"]),
    ).toThrow();
    world.dispose();
  });

  it("sits the floor at the region's floorY and draws one hazard decal per hazard", () => {
    const { world } = makeWorld();
    for (let i = 0; i < VERDANT_REGIONS.length; i += 1) {
      world.update(makeFrame({ regionIndex: i + 1 }));
      const region = VERDANT_REGIONS[i]!;
      expect(world.floor.position.y).toBe(region.floorY);
      expect(world.hazards.meshes).toHaveLength(region.hazards.length);
    }
    world.dispose();
  });
});
