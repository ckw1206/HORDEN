/** `R-5.11`, `07` §5.5: a projectile's sphere probe, swept over its move, stops at a blocker. */

import { describe, expect, it } from "vitest";
import { StaticSet, segmentHitsProjectileBlocker, type StaticVolume } from "@/sim/world";

const BOUNDS = { minX: -50, maxX: 50, minZ: -50, maxZ: 50 };
const wall = (over: Partial<StaticVolume> = {}): StaticVolume => ({
  minX: 10,
  maxX: 10.5,
  minY: 0,
  maxY: 3,
  minZ: -5,
  maxZ: 5,
  blocksLineOfSight: true,
  blocksProjectiles: true,
  ...over,
});
const set = (v: StaticVolume): StaticSet => new StaticSet(BOUNDS, 6, [v]);
const R = 0.15;

describe("segmentHitsProjectileBlocker", () => {
  it("stops a step far longer than the wall is thick (no tunnelling)", () => {
    expect(segmentHitsProjectileBlocker(set(wall()), 0, 1, 0, 40, 1, 0, R)).toBe(true);
  });

  it("passes a shot that misses, stops short, or goes over", () => {
    const s = set(wall());
    expect(segmentHitsProjectileBlocker(s, 0, 1, 20, 40, 1, 20, R)).toBe(false); // beside it
    expect(segmentHitsProjectileBlocker(s, 0, 1, 0, 9, 1, 0, R)).toBe(false); // short of it
    expect(segmentHitsProjectileBlocker(s, 0, 4, 0, 40, 4, 0, R)).toBe(false); // over it
  });

  it("is stopped by a diagonal that clips the wall's corner and by the probe radius", () => {
    const s = set(wall());
    expect(segmentHitsProjectileBlocker(s, 5, 1, 5.5, 15, 1, 4.5, R)).toBe(true);
    expect(segmentHitsProjectileBlocker(s, 0, 1, 5.1, 20, 1, 5.1, R)).toBe(true); // within R of the end face
    expect(segmentHitsProjectileBlocker(s, 0, 1, 5.3, 20, 1, 5.3, R)).toBe(false);
  });

  it("ignores a volume that does not block projectiles", () => {
    expect(
      segmentHitsProjectileBlocker(set(wall({ blocksProjectiles: false })), 0, 1, 0, 40, 1, 0, R),
    ).toBe(false);
  });
});
