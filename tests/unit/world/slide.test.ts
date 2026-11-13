/**
 * `tests/unit/world/slide` — the shared XZ mover, guarded at the primitive level.
 *
 * Protects the slide semantics of `06` §4.4 (`R-3.10`: keep the free axis, kill the
 * into-wall axis), the auto-step skip (`R-2.5`), the bounds inset (`R-2.4`), and the
 * agreement between `probeBlocked` and `slideXZ` that the think-tick avoidance probe
 * (`R-11.8`, `06` §4.3) relies on. Capsule sizes here are fixture values, not rules.
 */

import { describe, expect, it } from "vitest";
import { MAX_STEP_HEIGHT_M } from "@/content/hazards";
import {
  buildSolidSet,
  probeBlocked,
  slideXZ,
  type Bounds,
  type SlideOut,
  type SolidSet,
} from "@/sim/world";

/** Test capsule: radius × height, m. */
const R = 0.5;
const H = 1.8;

const BOUNDS: Bounds = { minX: -20, maxX: 20, minZ: -20, maxZ: 20 };

/** A wall a standing capsule cannot step over: a box taller than the auto-step limit. */
const TALL_TOP_M = MAX_STEP_HEIGHT_M + 1;

function boxSet(topY: number): SolidSet {
  return buildSolidSet(
    0,
    [],
    [{ aabb: { minX: 0, maxX: 10, minY: 0, maxY: topY, minZ: -1, maxZ: 1 } }],
  );
}

const WALL: SolidSet = boxSet(TALL_TOP_M);
const STEP: SolidSet = boxSet(MAX_STEP_HEIGHT_M);
const OPEN: SolidSet = buildSolidSet(0, [], []);

function out(): SlideOut {
  return { x: Number.NaN, z: Number.NaN };
}

describe("slideXZ (06 §4.4, R-3.10, R-2.5, R-2.4)", () => {
  it("keeps the free axis and kills the into-wall axis when sliding along a wall", () => {
    const landed = slideXZ(WALL, BOUNDS, -2, 0, 1, 0.5, R, H, out());
    expect(landed.x).toBeCloseTo(-R, 9);
    expect(landed.z).toBeCloseTo(0.5, 9);
  });

  it("stops a head-on push at the face inflated by the radius, not past it", () => {
    const landed = slideXZ(WALL, BOUNDS, -2, 0, 5, 0, R, H, out());
    expect(landed.x).toBeCloseTo(-R, 9);
    expect(landed.z).toBeCloseTo(0, 9);
  });

  it("steps over a box whose top is within the auto-step limit instead of blocking (R-2.5)", () => {
    const landed = slideXZ(STEP, BOUNDS, -2, 0, 1, 0.5, R, H, out());
    expect(landed.x).toBeCloseTo(1, 9);
    expect(landed.z).toBeCloseTo(0.5, 9);
  });

  it("holds a mover past the edge inside the bounds inset by its radius (R-2.4)", () => {
    const landed = slideXZ(OPEN, BOUNDS, 0, 0, 30, -30, R, H, out());
    expect(landed.x).toBeCloseTo(BOUNDS.maxX - R, 9);
    expect(landed.z).toBeCloseTo(BOUNDS.minZ + R, 9);
  });

  it("leaves a target already inside the inset untouched", () => {
    const landed = slideXZ(OPEN, BOUNDS, 0, 0, BOUNDS.maxX - R, 0, R, H, out());
    expect(landed.x).toBeCloseTo(BOUNDS.maxX - R, 9);
    expect(landed.z).toBe(0);
  });

  it("writes the caller-owned out and returns that same object (R-16.4, §4 hot path)", () => {
    const buffer = out();
    const returned = slideXZ(WALL, BOUNDS, -2, 0, 1, 0.5, R, H, buffer);
    expect(returned).toBe(buffer);
  });
});

describe("probeBlocked agrees with slideXZ (R-11.8, 06 §4.3 term 3)", () => {
  const CASES: readonly { x: number; z: number; dirX: number; dirZ: number; probeM: number }[] = [
    { x: -2, z: 0, dirX: 1, dirZ: 0, probeM: 0.25 },
    { x: -2, z: 0, dirX: 1, dirZ: 0, probeM: 1 },
    { x: -2, z: 0, dirX: 1, dirZ: 0, probeM: 2 },
    { x: -R, z: 0, dirX: 1, dirZ: 0, probeM: 0.5 },
    { x: -R, z: 0, dirX: 0, dirZ: 1, probeM: 2 },
    { x: -2, z: 0, dirX: 1, dirZ: 1, probeM: 1 },
    { x: -2, z: -4, dirX: 1, dirZ: 1, probeM: 1 },
    { x: 5, z: -8, dirX: -1, dirZ: 0, probeM: 3 },
    { x: -6, z: 6, dirX: 0, dirZ: -1, probeM: 4 },
  ];

  it("matches slideXZ's verdict for every probe direction against the wall", () => {
    for (const c of CASES) {
      const landed = slideXZ(
        WALL,
        BOUNDS,
        c.x,
        c.z,
        c.x + c.dirX * c.probeM,
        c.z + c.dirZ * c.probeM,
        R,
        H,
        out(),
      );
      const blocked = probeBlocked(WALL, c.x, c.z, c.dirX, c.dirZ, c.probeM, R, H);
      const reached =
        Math.abs(landed.x - (c.x + c.dirX * c.probeM)) <= 1e-9 &&
        Math.abs(landed.z - (c.z + c.dirZ * c.probeM)) <= 1e-9;
      expect(blocked).toBe(!reached);
    }
  });

  it("blocks a push into the wall face but not a push along it, over a step box, or through open ground", () => {
    expect(probeBlocked(WALL, -2, 0, 1, 0, 2, R, H)).toBe(true);
    expect(probeBlocked(WALL, -R, 0, 0, 1, 2, R, H)).toBe(false);
    expect(probeBlocked(STEP, -2, 0, 1, 0, 2, R, H)).toBe(false);
    expect(probeBlocked(OPEN, -2, 0, 1, 0, 2, R, H)).toBe(false);
  });
});
