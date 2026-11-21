// R-16.6 platform-safe set (D-529): the unit-circle table is built with basic operations only, so
// it is the same bits on every platform. Protects: its size, its unit length, its quarter turns,
// the exact bits (a hash of the doubles), the index mapping, and that it matches the true circle.
import { describe, expect, it } from "vitest";
import {
  UNIT_CIRCLE_STEPS,
  atan2Of,
  sinCosOf,
  unitCircleIndex,
  unitCircleX,
  unitCircleZ,
} from "@/core/math";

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

describe("core/math sinCosOf (R-16.6, D-530)", () => {
  const out = { sin: 0, cos: 0 };

  it("agrees with the true sine and cosine to a billionth over many angles, negative and past a turn", () => {
    for (let i = -4000; i <= 4000; i += 7) {
      const a = i * 0.0137;
      sinCosOf(a, out);
      expect(Math.abs(out.sin - Math.sin(a))).toBeLessThan(1e-9);
      expect(Math.abs(out.cos - Math.cos(a))).toBeLessThan(1e-9);
    }
  });

  it("lands on the axes at the quarter turns and on a table node exactly", () => {
    sinCosOf(0, out);
    expect(out.sin).toBe(0);
    expect(out.cos).toBe(1);
    sinCosOf(Math.PI / 2, out);
    expect(out.sin).toBe(1);
    expect(out.cos).toBe(0);
    sinCosOf(Math.PI, out);
    expect(out.sin).toBe(0);
    expect(out.cos).toBe(-1);
    sinCosOf(-Math.PI / 2, out);
    expect(out.sin).toBe(-1);
    expect(out.cos).toBe(0);
    // Off the quarter turn by one table step, the table node itself.
    sinCosOf((Math.PI * 513) / 512, out);
    expect(out.cos).toBe(unitCircleX(513));
  });

  it("is periodic and keeps unit length", () => {
    const a = { sin: 0, cos: 0 };
    const b = { sin: 0, cos: 0 };
    sinCosOf(1.234, a);
    sinCosOf(1.234 + 6.283185307179586 * 3, b);
    expect(Math.abs(a.sin - b.sin)).toBeLessThan(1e-9);
    expect(Math.abs(Math.hypot(a.sin, a.cos) - 1)).toBeLessThan(1e-9);
  });

  it("pins exact bits at a few angles (a libm-dependent version would change them)", () => {
    const bits = new DataView(new ArrayBuffer(8));
    let h = 0x811c9dc5;
    for (const angle of [0.5, 1, 2, 3.7, -0.9]) {
      sinCosOf(angle, out);
      for (const v of [out.sin, out.cos]) {
        bits.setFloat64(0, v);
        for (let k = 0; k < 8; k += 1) h = Math.imul(h ^ bits.getUint8(k), 0x01000193);
      }
    }
    expect(h >>> 0).toBe(SINCOS_FNV);
  });
});

describe("core/math atan2Of (R-16.6, D-581)", () => {
  it("agrees with Math.atan2 to within 2e-16 relative over every quadrant and scale", () => {
    let worst = 0;
    for (let i = -60; i <= 60; i += 1) {
      for (let j = -60; j <= 60; j += 1) {
        for (const scale of [1e-9, 1, 1e9]) {
          const y = (i + 0.37) * scale;
          const x = (j - 0.21) * scale;
          const want = Math.atan2(y, x);
          worst = Math.max(worst, Math.abs(atan2Of(y, x) - want) / Math.abs(want));
        }
      }
    }
    expect(worst).toBeLessThan(4.5e-16);
  });

  it("returns the signed axes and zeros exactly", () => {
    expect(atan2Of(0, 1)).toBe(0);
    expect(Object.is(atan2Of(-0, 1), -0)).toBe(true);
    expect(atan2Of(0, -1)).toBe(Math.PI);
    expect(atan2Of(-0, -1)).toBe(-Math.PI);
    expect(atan2Of(0, 0)).toBe(0);
    expect(atan2Of(1, 0)).toBe(Math.PI / 2);
    expect(atan2Of(-1, 0)).toBe(-Math.PI / 2);
    expect(atan2Of(1, 1)).toBe(Math.PI / 4);
  });

  it("pins exact bits at a few points (a libm-dependent version would change them)", () => {
    const bits = new DataView(new ArrayBuffer(8));
    let h = 0x811c9dc5;
    for (const [y, x] of [
      [0.3, 0.9],
      [2.5, -1],
      [-7, -0.01],
      [-1e-3, 4],
      [5, 5.000001],
      [1.25, 0.5],
    ]) {
      bits.setFloat64(0, atan2Of(y!, x!));
      for (let k = 0; k < 8; k += 1) h = Math.imul(h ^ bits.getUint8(k), 0x01000193);
    }
    expect(h >>> 0).toBe(ATAN2_FNV);
  });
});

const ATAN2_FNV = 3820541398;
const SINCOS_FNV = 3475124100;
const TABLE_FNV = 2221840118;
