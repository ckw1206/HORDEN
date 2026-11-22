/**
 * `R-21.14` — the arrow attribute glow is render-only and read from the snapshot: while an
 * attribute is active, the class basic attack's projectile body (the Archer's `swiftshot`)
 * glows in the attribute's colour (red fire, blue ice, yellow lightning, green poison); no other
 * body glows, and nothing glows without an attribute.
 */
import { describe, expect, it } from "vitest";
import { abilityRowOf } from "@/content/abilities";
import { ARROW_ATTRIBUTE_DEFS } from "@/content/arrow-attributes";
import {
  ARROW_ATTRIBUTE_GLOW,
  ARROW_GLOW_HEX,
  VFX_PRIMS,
  arrowGlowFor,
  arrowGlowIndex,
  createAttachedBodies,
  layoutAttached,
  vfxSetIndex,
} from "@/render/effects";
import { MATRIX_FLOATS, MESH_KIND, createSnapshotBridge } from "@/render/scene";
import { makeSnapshot } from "./snapshot-fixture";

const LANE = MESH_KIND.UNSPECIFIED_OR_PROJECTILE;
const rgb = (hex: number) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255] as const;

function buffers() {
  return {
    mats: VFX_PRIMS.map(() => new Float32Array(64 * MATRIX_FLOATS)),
    cols: VFX_PRIMS.map(() => new Float32Array(64 * 3)),
    fxs: VFX_PRIMS.map(() => new Float32Array(64 * 4)),
    counts: new Int32Array(VFX_PRIMS.length),
  };
}

/** The colours `layoutAttached` writes for one swiftshot body with glow index `glow`. */
function colours(glow: number): number[][] {
  const b = buffers();
  const bodies = createAttachedBodies(4);
  bodies.add(vfxSetIndex("swiftshot"), 0, 1, 0, 0, glow);
  layoutAttached(bodies, b.mats, b.cols, b.fxs, b.counts, false, 0);
  const out: number[][] = [];
  for (let p = 0; p < VFX_PRIMS.length; p += 1)
    for (let i = 0; i < b.counts[p]!; i += 1)
      out.push(Array.from(b.cols[p]!.slice(i * 3, i * 3 + 3)));
  return out;
}

describe("R-21.14 the glow colours", () => {
  it("R-21.14: every attribute has a glow: red fire, blue ice, yellow lightning, green poison", () => {
    expect(Object.keys(ARROW_ATTRIBUTE_GLOW).sort()).toEqual(
      ARROW_ATTRIBUTE_DEFS.map((d) => d.id).sort(),
    );
    const [fr, fg, fb] = rgb(ARROW_ATTRIBUTE_GLOW.fire!);
    expect(fr).toBeGreaterThan(2 * fg);
    expect(fr).toBeGreaterThan(2 * fb);
    const [ir, , ib] = rgb(ARROW_ATTRIBUTE_GLOW.ice!);
    expect(ib).toBeGreaterThan(2 * ir);
    const [lr, lg, lb] = rgb(ARROW_ATTRIBUTE_GLOW.lightning!);
    expect(Math.min(lr, lg)).toBeGreaterThan(3 * lb);
    const [pr, pg, pb] = rgb(ARROW_ATTRIBUTE_GLOW.poison!);
    expect(pg).toBeGreaterThan(2 * Math.max(pr, pb));
  });

  it("R-21.14: the glowing body is the Archer's swiftshot body, no other", () => {
    for (let g = 0; g < ARROW_ATTRIBUTE_DEFS.length; g += 1) {
      expect(arrowGlowFor(g, vfxSetIndex("swiftshot"))).toBe(g);
      expect(arrowGlowFor(g, vfxSetIndex("tide_lance"))).toBe(-1);
    }
    expect(arrowGlowFor(-1, vfxSetIndex("swiftshot"))).toBe(-1);
    expect(arrowGlowIndex(undefined)).toBe(-1);
    expect(arrowGlowIndex("acid")).toBe(-1);
  });

  it("R-21.14: layoutAttached lights the body's glow and trail in the colour; the shaft stays steel", () => {
    const plain = colours(-1);
    const fire = colours(arrowGlowIndex("fire"));
    const want = rgb(ARROW_GLOW_HEX[arrowGlowIndex("fire")]!).map((c) => c / 255);
    const isFire = (c: number[]) => c.every((v, i) => Math.abs(v - want[i]!) < 1e-6);
    expect(plain.some(isFire)).toBe(false);
    expect(fire.filter(isFire).length).toBeGreaterThanOrEqual(2);
    // Same parts, so the arrow body keeps its shape; at least one part (the shaft) is unchanged.
    expect(fire.length).toBe(plain.length);
    expect(fire.some((c, i) => c.every((v, k) => v === plain[i]![k]))).toBe(true);
  });
});

describe("R-21.14 the bridge reads the attribute from the snapshot", () => {
  const swift = abilityRowOf("swiftshot") + 1;
  const lance = abilityRowOf("tide_lance") + 1;
  const frame = (arrowAttribute: string | undefined, tint: number) => ({
    ...makeSnapshot([{ index: 5, x: 3, y: 1, z: 4, rotY: 0, meshKind: LANE, tint }], {
      tick: 1,
      alpha: 0,
    }),
    ...(arrowAttribute === undefined ? {} : { arrowAttribute }),
  });

  it("R-21.14: a swiftshot body glows with the snapshot's attribute, then takes the replacement's", () => {
    const bridge = createSnapshotBridge();
    bridge.update(frame("fire", swift));
    expect(bridge.attached.glow[0]).toBe(arrowGlowIndex("fire"));
    expect(bridge.stats.glowing).toBe(1);
    expect(ARROW_GLOW_HEX[bridge.stats.glow]).toBe(ARROW_ATTRIBUTE_GLOW.fire);
    bridge.update(frame("poison", swift));
    expect(ARROW_GLOW_HEX[bridge.stats.glow]).toBe(ARROW_ATTRIBUTE_GLOW.poison);
  });

  it("R-21.14: no attribute, or another skill's body, does not glow", () => {
    const bridge = createSnapshotBridge();
    bridge.update(frame(undefined, swift));
    expect(bridge.attached.glow[0]).toBe(-1);
    expect(bridge.stats.glowing).toBe(0);
    bridge.update(frame("fire", lance));
    expect(bridge.attached.glow[0]).toBe(-1);
    expect(bridge.stats.glow).toBe(-1);
  });
});
