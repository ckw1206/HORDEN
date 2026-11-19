/** Tree zoom and pan (`21` §8, R-22.11): zoom keeps the point under the cursor, limits hold, the tree cannot be lost. */
import { describe, expect, it } from "vitest";
import {
  clampCamera,
  clampScale,
  ensureVisible,
  fitCamera,
  openCamera,
  panBy,
  TREE_OPEN_ZOOM_MAX,
  TREE_OPEN_ZOOM_MIN,
  TREE_PAN_SLACK,
  TREE_WHEEL_RATE,
  TREE_ZOOM_MAX,
  TREE_ZOOM_MIN,
  TREE_ZOOM_STEP,
  zoomAbout,
  type Camera,
} from "@/ui/hub/tree/tree-camera";

const view = { w: 900, h: 520 };
const bounds = { x: -300, y: -100, w: 1500, h: 650 };
const cam0: Camera = { scale: 1, x: 100, y: 50 };
const screenOf = (c: Camera, wx: number, wy: number) => [wx * c.scale + c.x, wy * c.scale + c.y];

describe("tree camera (R-22.11)", () => {
  it("pins the constants of R-22.11", () => {
    expect([
      TREE_ZOOM_MIN,
      TREE_ZOOM_MAX,
      TREE_ZOOM_STEP,
      TREE_WHEEL_RATE,
      TREE_PAN_SLACK,
      TREE_OPEN_ZOOM_MAX,
      TREE_OPEN_ZOOM_MIN,
    ]).toEqual([0.25, 2.5, 1.25, 0.0015, 80, 1, 0.75]);
  });

  it("clamps the zoom to its limits however far it is pushed", () => {
    expect(clampScale(100)).toBe(TREE_ZOOM_MAX);
    expect(clampScale(0.001)).toBe(TREE_ZOOM_MIN);
    let c = cam0;
    for (let i = 0; i < 60; i++) c = zoomAbout(c, TREE_ZOOM_STEP, 450, 260, view, bounds);
    expect(c.scale).toBe(TREE_ZOOM_MAX);
    for (let i = 0; i < 90; i++) c = zoomAbout(c, 1 / TREE_ZOOM_STEP, 450, 260, view, bounds);
    expect(c.scale).toBe(TREE_ZOOM_MIN);
  });

  it("keeps the world point under the cursor fixed while zooming", () => {
    const c = clampCamera({ scale: 1, x: -100, y: -20 }, view, bounds);
    const wx = (300 - c.x) / c.scale;
    const wy = (200 - c.y) / c.scale;
    const z = zoomAbout(c, 1.6, 300, 200, view, bounds);
    expect(z.scale).toBeCloseTo(1.6, 6);
    const [sx, sy] = screenOf(z, wx, wy);
    expect(sx).toBeCloseTo(300, 4);
    expect(sy).toBeCloseTo(200, 4);
  });

  it("cannot pan the tree out of reach: it always overlaps the view", () => {
    for (const scale of [0.25, 0.7, 1, 2.5]) {
      for (const [dx, dy] of [
        [1e5, 0],
        [-1e5, 0],
        [0, 1e5],
        [0, -1e5],
        [-1e5, -1e5],
      ] as const) {
        const c = panBy({ scale, x: 0, y: 0 }, dx, dy, view, bounds);
        const left = bounds.x * scale + c.x;
        const right = (bounds.x + bounds.w) * scale + c.x;
        const top = bounds.y * scale + c.y;
        const bottom = (bounds.y + bounds.h) * scale + c.y;
        expect(right, `scale ${scale} ${dx},${dy}`).toBeGreaterThanOrEqual(
          Math.min(view.w, TREE_PAN_SLACK),
        );
        expect(left).toBeLessThanOrEqual(Math.max(0, view.w - TREE_PAN_SLACK));
        expect(bottom).toBeGreaterThanOrEqual(Math.min(view.h, TREE_PAN_SLACK));
        expect(top).toBeLessThanOrEqual(Math.max(0, view.h - TREE_PAN_SLACK));
      }
    }
  });

  it("fits the whole tree inside the view", () => {
    const c = fitCamera(view, bounds);
    expect(bounds.x * c.scale + c.x).toBeGreaterThanOrEqual(-0.001);
    expect((bounds.x + bounds.w) * c.scale + c.x).toBeLessThanOrEqual(view.w + 0.001);
    expect(bounds.y * c.scale + c.y).toBeGreaterThanOrEqual(-0.001);
    expect((bounds.y + bounds.h) * c.scale + c.y).toBeLessThanOrEqual(view.h + 0.001);
  });

  it("opens readable: between the opening floor and cap, all lanes across the view when the floor allows", () => {
    const across = openCamera(view, bounds, true);
    expect(across.scale).toBeLessThanOrEqual(TREE_OPEN_ZOOM_MAX);
    expect(across.scale).toBeGreaterThanOrEqual(TREE_OPEN_ZOOM_MIN);
    expect(bounds.h * across.scale).toBeLessThanOrEqual(view.h + 0.001);
    const roomy = openCamera({ w: 3000, h: 3000 }, bounds, true);
    expect(roomy.scale).toBe(TREE_OPEN_ZOOM_MAX);
    const narrow = openCamera({ w: 390, h: 600 }, { x: 0, y: 0, w: 1000, h: 1400 }, false);
    expect(narrow.scale).toBe(TREE_OPEN_ZOOM_MIN);
    const fits = openCamera({ w: 390, h: 600 }, { x: 0, y: 0, w: 500, h: 1400 }, false);
    expect(500 * fits.scale).toBeLessThanOrEqual(390 + 0.001);
  });

  it("pans the least distance to bring a node into view", () => {
    const inside = ensureVisible({ scale: 1, x: 0, y: 0 }, 400, 250, 22, view, bounds);
    expect(inside).toEqual({ scale: 1, x: 0, y: 0 });
    const off = ensureVisible({ scale: 1, x: 0, y: 0 }, 1200, 250, 22, view, bounds);
    expect(1200 * off.scale + off.x).toBeLessThanOrEqual(view.w);
    expect(off.x).toBeLessThan(0);
  });
});
