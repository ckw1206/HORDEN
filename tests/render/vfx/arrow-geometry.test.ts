// R-25.9, R-25.8, `22` §4: the arrow primitive is slim, the Archer's basic shot draws it at the
// slim size, and the lance keeps its heavier shaft through its own layer row.
import { describe, expect, it } from "vitest";
import type { BufferAttribute, InstancedMesh } from "three";
import { VFX_PRIMS, VFX_SHAPES, createEffectMesh } from "@/render/effects";

/** The extents of the arrow mesh's parts, by `aTone` (0 shaft, 1 head, 0.5 vanes). */
function arrowParts(): {
  shaftR: number;
  headR: number;
  headLen: number;
  vaneHalf: number;
  triangles: number;
} {
  const fx = createEffectMesh(1);
  const mesh = fx.root.children[VFX_PRIMS.indexOf("arrow")] as InstancedMesh;
  const pos = mesh.geometry.getAttribute("position") as BufferAttribute;
  const tone = mesh.geometry.getAttribute("aTone") as BufferAttribute;
  let shaftR = 0;
  let headR = 0;
  let headMinZ = Infinity;
  let headMaxZ = -Infinity;
  let vaneHalf = 0;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, y);
    const t = tone.getX(i);
    if (t === 0) shaftR = Math.max(shaftR, r);
    else if (t === 1) {
      headR = Math.max(headR, r);
      headMinZ = Math.min(headMinZ, z);
      headMaxZ = Math.max(headMaxZ, z);
    } else vaneHalf = Math.max(vaneHalf, r);
  }
  const triangles = pos.count / 3;
  fx.dispose();
  return { shaftR, headR, headLen: headMaxZ - headMinZ, vaneHalf, triangles };
}

const arrowRow = (shape: keyof typeof VFX_SHAPES) =>
  VFX_SHAPES[shape].body.find((l) => l.prim === "arrow")!;

describe("the slim arrow — R-25.9, `22` §4", () => {
  it("R-25.9: the shared arrow mesh has a slim shaft, a short narrow head and narrow vanes", () => {
    const a = arrowParts();
    expect(a.shaftR).toBeCloseTo(0.11, 5);
    expect(a.headR).toBeCloseTo(0.42, 5);
    expect(a.headLen).toBeCloseTo(0.2, 5);
    expect(a.vaneHalf).toBeCloseTo(0.4, 5);
    // The slimming changes proportions, not the mesh's cost.
    expect(a.triangles).toBe(34);
  });

  it("R-25.8: swiftshot's arrow layer is drawn at the slim size and aspect", () => {
    const row = arrowRow("needle");
    expect(row.size0).toBeCloseTo(0.07, 6);
    expect(row.aspect).toBeCloseTo(8, 6);
  });

  it("R-25.8: the lance keeps a shaft as thick as its pre-slim one through its own row", () => {
    const a = arrowParts();
    const row = arrowRow("spear");
    // Its shaft diameter and length in layer units, against the pre-slim 0.6 × 0.13 and 0.13 × 11.
    expect(2 * a.shaftR * row.size0).toBeGreaterThan(0.07);
    expect(row.size0 * row.aspect).toBeCloseTo(0.13 * 11, 1);
    const needle = arrowRow("needle");
    expect(row.size0).toBeGreaterThan(3 * needle.size0);
  });
});
