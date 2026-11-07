/**
 * `sim/world/sweep` — the player's static collision queries (`R-2.9` amendment, `R-2.13`,
 * `R-3.10`, `07` §3.2, §4.2): continuous sweep, step threshold, support surfaces and the ramp
 * direction derived from the platform a ramp meets.
 */
import { describe, expect, it } from "vitest";
import { requireRegion } from "@/content/maps/verdant_wilds";
import { buildSolidSet, rampBlocks, sampleSupportHeight, sweepAxis } from "@/sim/world";

const R = 0.4;
const H = 1.7;
const STEP = 0.4;

function slab(minX: number, maxX: number, maxY: number, minZ = -10, maxZ = 10) {
  return { aabb: { minX, maxX, minY: 0, maxY, minZ, maxZ } };
}

describe("R-2.9 amendment: swept axis collision", () => {
  const set = buildSolidSet(0, [], [slab(5, 5.5, 2)]);

  it("R-2.9: a displacement far larger than the slab is clipped at its face, not passed through", () => {
    expect(sweepAxis(set, "x", 0, 0, 0, 100, R, H, STEP)).toBe(5 - R);
    expect(sweepAxis(set, "x", 10, 0, 0, -100, R, H, STEP)).toBe(5.5 + R);
  });

  it("R-2.9: a move that stops short of the face is untouched, and a clear lane is untouched", () => {
    expect(sweepAxis(set, "x", 0, 0, 0, 3, R, H, STEP)).toBe(3);
    expect(sweepAxis(set, "x", 0, 20, 0, 100, R, H, STEP)).toBe(100);
  });

  it("R-2.9: a capsule already resting on the face stays there, and moving away is free", () => {
    expect(sweepAxis(set, "x", 5 - R, 0, 0, 1, R, H, STEP)).toBe(5 - R);
    expect(sweepAxis(set, "x", 5 - R, 0, 0, -1, R, H, STEP)).toBe(5 - R - 1);
  });

  it("R-2.5: a box 0.4 m tall is stepped over and 0.41 m blocks", () => {
    const low = buildSolidSet(0, [], [slab(5, 6, 0.4)]);
    const high = buildSolidSet(0, [], [slab(5, 6, 0.41)]);
    expect(sweepAxis(low, "x", 0, 0, 0, 10, R, H, STEP)).toBe(10);
    expect(sweepAxis(high, "x", 0, 0, 0, 10, R, H, STEP)).toBe(5 - R);
  });

  it("R-2.13: a capsule whose bottom is above a box's top is not blocked by it", () => {
    expect(sweepAxis(set, "x", 0, 0, 1.7, 10, R, H, STEP)).toBe(10);
  });
});

describe("R-2.13 support surfaces", () => {
  it("R-2.13: an obstacle top is a support surface only for a capsule within a step of it", () => {
    const set = buildSolidSet(0, [], [slab(0, 4, 1.5)]);
    expect(sampleSupportHeight(set, 2, 0, R, 1.5)).toBe(1.5);
    expect(sampleSupportHeight(set, 2, 0, R, 1.49)).toBe(0);
    expect(sampleSupportHeight(set, 4.3, 0, R, 5)).toBe(1.5); // within the capsule radius of the edge
    expect(sampleSupportHeight(set, 4.5, 0, R, 5)).toBe(0);
  });
});

describe("R-2.5 ramps in the shipped regions", () => {
  const region = requireRegion("region_verdant_outer");
  const set = buildSolidSet(region.floorY, region.elevation, region.obstacles);
  const ramp = (id: string) => region.elevation.find((p) => p.id === id)!.aabb;

  it("R-2.5: each ramp rises from the ground toward the platform it meets", () => {
    const north = ramp("ramp_outer_north");
    const south = ramp("ramp_outer_south");
    const east = ramp("ramp_outer_east");
    const top = 100;
    expect(sampleSupportHeight(set, 0, north.minZ, 0, top)).toBeCloseTo(0, 9);
    expect(sampleSupportHeight(set, 0, north.maxZ, 0, top)).toBeCloseTo(1.5, 9);
    expect(sampleSupportHeight(set, -14, south.maxZ, 0, top)).toBeCloseTo(0, 9);
    expect(sampleSupportHeight(set, -14, south.minZ, 0, top)).toBeCloseTo(3, 9);
    expect(sampleSupportHeight(set, east.minX, -6, 0, top)).toBeCloseTo(0, 9);
    expect(sampleSupportHeight(set, east.maxX, -6, 0, top)).toBeCloseTo(2.4, 9);
  });

  it("R-2.5, R-3.10: a ramp's side blocks where the slope is above a step, its low end does not", () => {
    const north = ramp("ramp_outer_north");
    expect(rampBlocks(set, 0, north.minZ + 0.2, 0, R, STEP)).toBe(false);
    expect(rampBlocks(set, 0, north.minZ + 6, 0, R, STEP)).toBe(true);
    expect(rampBlocks(set, 0, north.minZ + 6, 1.5, R, STEP)).toBe(false);
  });
});
