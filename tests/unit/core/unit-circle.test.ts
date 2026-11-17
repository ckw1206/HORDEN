// R-16.6 platform-safe set (D-529): the unit-circle table is built with basic operations only, so
// it is the same bits on every platform. Protects: its size, its unit length, its quarter turns,
// the exact bits (a hash of the doubles), the index mapping, and that it matches the true circle.
import { describe, expect, it } from "vitest";
import { UNIT_CIRCLE_STEPS, unitCircleIndex, unitCircleX, unitCircleZ } from "@/core/math";

/** FNV-1a over the table's IEEE-754 bytes, as 32-bit halves of two interleaved passes. */
function tableHash(): number {
  const view = new DataView(new ArrayBuffer(8));
  let h = 0x811c9dc5;
  for (let i = 0; i < UNIT_CIRCLE_STEPS; i += 1) {
    for (const v of [unitCircleX(i), unitCircleZ(i)]) {
      view.setFloat64(0, v);
      for (let k = 0; k < 8; k += 1) h = Math.imul(h ^ view.getUint8(k), 0x01000193);
    }
  }
  return h >>> 0;
}

describe("core/math unit-circle table (R-16.6, D-529)", () => {
  it("has 1024 directions starting at (1, 0)", () => {
    expect(UNIT_CIRCLE_STEPS).toBe(1024);
    expect(unitCircleX(0)).toBe(1);
    expect(unitCircleZ(0)).toBe(0);
  });

  it("every direction has unit length within a billionth", () => {
    for (let i = 0; i < UNIT_CIRCLE_STEPS; i += 1) {
      expect(Math.abs(Math.hypot(unitCircleX(i), unitCircleZ(i)) - 1)).toBeLessThan(1e-9);
    }
  });

  it("the quarter turns land on the axes within a billionth", () => {
    expect(unitCircleX(256)).toBeCloseTo(0, 9);
    expect(unitCircleZ(256)).toBeCloseTo(1, 9);
    expect(unitCircleX(512)).toBeCloseTo(-1, 9);
    expect(unitCircleZ(768)).toBeCloseTo(-1, 9);
  });

  it("matches the true circle to a billionth (the recurrence's drift is below any rule's tolerance)", () => {
    for (let i = 0; i < UNIT_CIRCLE_STEPS; i += 37) {
      const a = (i / UNIT_CIRCLE_STEPS) * 2 * Math.PI;
      expect(Math.abs(unitCircleX(i) - Math.cos(a))).toBeLessThan(1e-9);
      expect(Math.abs(unitCircleZ(i) - Math.sin(a))).toBeLessThan(1e-9);
    }
  });

  it("maps a uniform draw to an index and never past the end", () => {
    expect(unitCircleIndex(0)).toBe(0);
    expect(unitCircleIndex(0.5)).toBe(512);
    expect(unitCircleIndex(0.9999999999999999)).toBe(1023);
    expect(unitCircleIndex(1)).toBe(1023);
  });

  it("pins the exact bits (a libm-dependent rebuild would change them)", () => {
    expect(tableHash()).toBe(TABLE_FNV);
  });
});

const TABLE_FNV = 2221840118;
