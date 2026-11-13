import { describe, expect, it } from "vitest";
import { PRES_MAX_DPR, RESOLUTION_SCALE, computeDrawingBuffer } from "@/render/scene";

/** 13 §9.2 PERF_RESOLUTION_SCALE, 09 §12.4: the buffer follows the host and the pixel ratio,
 * with the ratio capped at `PRES_MAX_DPR` (09 §10.10). */
describe("computeDrawingBuffer", () => {
  it("multiplies CSS size by the device pixel ratio and reports the matching aspect", () => {
    const s = computeDrawingBuffer(1280, 720, 1.5);
    expect(s).toEqual({ width: 1920, height: 1080, aspect: 1920 / 1080 });
  });

  it("is CSS size at ratio 1 and the High-tier scale", () => {
    expect(RESOLUTION_SCALE).toBe(1);
    const s = computeDrawingBuffer(800, 600, 1);
    expect([s.width, s.height]).toEqual([800, 600]);
  });

  it("rounds to whole pixels for a fractional ratio", () => {
    const s = computeDrawingBuffer(1001, 333, 1.5);
    expect(s.width).toBe(Math.round(1001 * 1.5));
    expect(s.height).toBe(Math.round(333 * 1.5));
  });

  it("applies a resolution scale on top of the ratio (13 §9.2 Medium: 0.85)", () => {
    const s = computeDrawingBuffer(1000, 500, 1.5, 0.85);
    expect([s.width, s.height]).toEqual([1275, 638]);
  });

  it("caps the ratio at PRES_MAX_DPR: a DPR-2 panel renders the capped buffer, DPR 1 is unchanged (09 §10.10)", () => {
    const laptop = computeDrawingBuffer(1512, 982, 2);
    expect([laptop.width, laptop.height]).toEqual([2268, 1473]);
    // Control: at and below the cap the ratio passes through untouched.
    const control = computeDrawingBuffer(1512, 982, 1);
    expect([control.width, control.height]).toEqual([1512, 982]);
    const atCap = computeDrawingBuffer(1512, 982, PRES_MAX_DPR);
    expect([atCap.width, atCap.height]).toEqual([2268, 1473]);
    // A higher-DPR phone lands on the same buffer as the cap.
    const phone = computeDrawingBuffer(1512, 982, 3);
    expect([phone.width, phone.height]).toEqual([2268, 1473]);
  });

  it("never returns a zero or non-finite size for a collapsed host", () => {
    for (const [w, h] of [
      [0, 0],
      [-5, 100],
      [Number.NaN, 50],
    ] as const) {
      const s = computeDrawingBuffer(w, h, 2);
      expect(s.width).toBeGreaterThanOrEqual(1);
      expect(s.height).toBeGreaterThanOrEqual(1);
      expect(Number.isFinite(s.aspect)).toBe(true);
      expect(s.aspect).toBeGreaterThan(0);
    }
  });

  it("falls back to ratio 1 for a bad devicePixelRatio", () => {
    expect(computeDrawingBuffer(640, 480, 0).width).toBe(640);
    expect(computeDrawingBuffer(640, 480, Number.NaN).width).toBe(640);
  });

  it("changes the buffer when only the ratio changes", () => {
    const a = computeDrawingBuffer(500, 500, 1);
    const b = computeDrawingBuffer(500, 500, 1.5);
    expect(b.width).toBe(a.width * 1.5);
    expect(b.aspect).toBe(a.aspect);
  });

  it("writes into the object it is given and returns it", () => {
    const out = { width: 0, height: 0, aspect: 0 };
    const back = computeDrawingBuffer(100, 50, 1, 1, out);
    expect(back).toBe(out);
    expect(out).toEqual({ width: 100, height: 50, aspect: 2 });
  });
});
