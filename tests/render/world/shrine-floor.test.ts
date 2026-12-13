import { describe, expect, it } from "vitest";
import {
  SHRINE_FRINGE_RADIUS_M,
  buildShrineFloorGeometry,
  shrineStones,
} from "@/render/world/shrine-floor";

describe("shrine floor (D-683)", () => {
  it("is the same on every call: no clock or random source", () => {
    expect(shrineStones()).toEqual(shrineStones());
  });

  it("holds dozens of stones of several shapes and sizes", () => {
    const stones = shrineStones();
    expect(stones.length).toBeGreaterThan(30);
    expect(new Set(stones.map((s) => s.sides)).size).toBeGreaterThanOrEqual(3);
    expect(new Set(stones.map((s) => s.r.toFixed(2))).size).toBeGreaterThan(10);
  });

  it("has an irregular edge: the outermost stone differs by angle, and none leaves the fringe", () => {
    const stones = shrineStones();
    const reach = new Array<number>(8).fill(0);
    for (const s of stones) {
      const d = Math.hypot(s.x, s.z);
      expect(d).toBeLessThanOrEqual(SHRINE_FRINGE_RADIUS_M + 1);
      const sector = Math.min(
        7,
        Math.floor(((Math.atan2(s.z, s.x) + Math.PI) / (2 * Math.PI)) * 8),
      );
      reach[sector] = Math.max(reach[sector]!, d);
    }
    expect(Math.max(...reach) - Math.min(...reach)).toBeGreaterThan(1.5);
  });

  it("builds coloured, finite geometry", () => {
    const g = buildShrineFloorGeometry();
    const p = g.getAttribute("position");
    expect(p.count).toBeGreaterThan(300);
    expect(g.getAttribute("color").count).toBe(p.count);
    for (let i = 0; i < p.count; i += 1) expect(Number.isFinite(p.getX(i))).toBe(true);
  });
});
