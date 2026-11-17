// The stress scene's load driver places spawns on RING. It is a literal table because V8's
// Math.sin/Math.cos return different bits on arm64 and x64 (R-16.5 hash differed across platforms).
import { describe, expect, it } from "vitest";
import { RING } from "../fixtures/replays/stress.scene";

describe("stress scene RING", () => {
  it("has 32 unit directions", () => {
    expect(RING.length).toBe(32);
    for (const [x, z] of RING) expect(Math.abs(Math.hypot(x, z) - 1)).toBeLessThan(1e-15);
  });

  it("pins exact values (a libm-dependent rebuild would change bits)", () => {
    expect(RING[0]).toEqual([1, 0]);
    expect(RING[1]).toEqual([0.9807852804032304, 0.19509032201612825]);
    expect(RING[4]).toEqual([0.7071067811865476, 0.7071067811865475]);
    expect(RING[8]).toEqual([6.123233995736766e-17, 1]);
    expect(RING[16]![0]).toBe(-1);
    expect(RING[24]![1]).toBe(-1);
    const bits = new DataView(new ArrayBuffer(8));
    let h = 0x811c9dc5;
    for (const [x, z] of RING)
      for (const v of [x, z]) {
        bits.setFloat64(0, v);
        for (let i = 0; i < 8; i += 1) h = Math.imul(h ^ bits.getUint8(i), 0x01000193);
      }
    expect(h >>> 0).toBe(RING_FNV);
  });
});

const RING_FNV = 692567528;
