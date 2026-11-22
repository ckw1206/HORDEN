// R-32.1 flipbooks, R-32.4 soft ground fade, R-32.5 ground marks.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { ShaderMaterial } from "three";
import {
  FLIP,
  FLIPBOOK_ATLAS_PX,
  FLIPBOOK_CELL_PX,
  FLIPBOOK_FPS_MAX,
  FLIPBOOK_FRAMES_MAX,
  FLIPBOOK_PAD_PX,
  FLIP_FRAMES,
  MARK_LIVE_MAX,
  MARK_S,
  PHASE_LINGER,
  SOFT_FADE_M,
  VFX_FLIPS,
  VFX_SHAPES,
  createEffectPool,
  layoutEffects,
  playMark,
  shapeIndex,
} from "@/render/effects";
import { VFX_PRIMS } from "@/render/effects";
import { materialFor } from "@/render/effects/material";

const ATLAS = resolve("src/render/effects/assets/flipbook/flipbook.png");

/**
 * The greyscale pixels of a PNG written by `tools/vfx/pack-flipbook.mjs`, with its IHDR bytes and
 * its inflated (filtered) scanlines.
 */
function decode(file: string): { size: number; px: Uint8Array; ihdr: Buffer; raw: Buffer } {
  const buf = readFileSync(file);
  let o = 8;
  let size = 0;
  let ihdr = Buffer.alloc(0);
  const idat: Buffer[] = [];
  while (o < buf.length) {
    const len = buf.readUInt32BE(o);
    const type = buf.toString("ascii", o + 4, o + 8);
    if (type === "IHDR") {
      size = buf.readUInt32BE(o + 8);
      ihdr = buf.subarray(o + 8, o + 8 + len);
    }
    if (type === "IDAT") idat.push(buf.subarray(o + 8, o + 8 + len));
    o += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const px = new Uint8Array(size * size);
  for (let y = 0; y < size; y += 1) {
    px.set(raw.subarray(y * (size + 1) + 1, (y + 1) * (size + 1)), y * size);
  }
  return { size, px, ihdr, raw };
}

describe("R-32.1 flipbook atlas", () => {
  it("R-32.1: the atlas is the size and grid the constants name, with a transparent gutter in every cell", () => {
    const { size, px } = decode(ATLAS);
    expect(size).toBe(FLIPBOOK_ATLAS_PX);
    const cells = FLIPBOOK_ATLAS_PX / FLIPBOOK_CELL_PX;
    expect(cells).toBe(8);
    let lit = 0;
    for (let cy = 0; cy < cells; cy += 1) {
      for (let cx = 0; cx < cells; cx += 1) {
        for (let y = 0; y < FLIPBOOK_CELL_PX; y += 1) {
          for (let x = 0; x < FLIPBOOK_CELL_PX; x += 1) {
            const v = px[(cy * FLIPBOOK_CELL_PX + y) * size + cx * FLIPBOOK_CELL_PX + x]!;
            const gutter =
              x < FLIPBOOK_PAD_PX ||
              y < FLIPBOOK_PAD_PX ||
              x >= FLIPBOOK_CELL_PX - FLIPBOOK_PAD_PX ||
              y >= FLIPBOOK_CELL_PX - FLIPBOOK_PAD_PX;
            if (gutter) expect(v).toBe(0);
            else if (v > 0) lit += 1;
          }
        }
      }
    }
    expect(lit).toBeGreaterThan(100_000);
  });

  it("R-32.1: every sequence row has eight distinct frames, and the pack script reproduces the file", () => {
    const { size, px } = decode(ATLAS);
    expect(VFX_FLIPS).toHaveLength(8);
    for (const name of VFX_FLIPS) {
      const row = FLIP[name] / 8;
      const sums = new Set<number>();
      for (let f = 0; f < FLIP_FRAMES; f += 1) {
        let sum = 0;
        for (let y = 0; y < FLIPBOOK_CELL_PX; y += 4) {
          for (let x = 0; x < FLIPBOOK_CELL_PX; x += 4) {
            sum += px[(row * FLIPBOOK_CELL_PX + y) * size + f * FLIPBOOK_CELL_PX + x]!;
          }
        }
        sums.add(sum);
      }
      expect(sums.size, name).toBeGreaterThanOrEqual(FLIP_FRAMES - 1);
    }
    const out = join(mkdtempSync(join(tmpdir(), "flip-")), "again.png");
    execFileSync(process.execPath, ["tools/vfx/pack-flipbook.mjs", out]);
    // Compare the header and the inflated scanlines, not the compressed stream: zlib builds on
    // different platforms may emit different deflate bytes for the same input (R-32.1).
    const again = decode(out);
    const atlas = decode(ATLAS);
    expect(again.ihdr.equals(atlas.ihdr)).toBe(true);
    expect(again.raw.equals(atlas.raw)).toBe(true);
  });

  it("R-32.1: a flipbook layer fits the word the layout packs (frames and fps under their maxima)", () => {
    const layers = Object.values(VFX_SHAPES).flatMap((d) => [
      ...d.body,
      ...(d.cast ?? []),
      ...(d.hit ?? []),
    ]);
    const flips = layers.filter((l) => l.frames > 0);
    expect(flips.length).toBeGreaterThan(20);
    for (const l of flips) {
      expect(l.prim).toBe("sprite");
      expect(l.frames).toBeLessThanOrEqual(FLIPBOOK_FRAMES_MAX);
      expect(l.fps).toBeGreaterThan(0);
      expect(l.fps).toBeLessThanOrEqual(FLIPBOOK_FPS_MAX * 2.1);
      expect(l.sprite + l.frames).toBeLessThanOrEqual(64);
    }
  });

  it("R-32.1: the sprite shader samples the flipbook, blends the frame it leaves into the next, and holds the last", () => {
    const m = materialFor("sprite", {} as never, {} as never) as ShaderMaterial;
    expect(m.uniforms.uFlip).toBeDefined();
    expect(m.fragmentShader).toContain("mix(a0, a1, f - i0)");
    expect(m.fragmentShader).toContain("min(vFx.y * fps, frames - 1.0)");
    expect(m.defines!.FLIP_CELL).toBe(`${FLIPBOOK_CELL_PX}.0`);
    expect(m.defines!.FLIP_PAD).toBe(`${FLIPBOOK_PAD_PX}.0`);
  });
});

describe("R-32.4 soft ground fade", () => {
  it("R-32.4: glows and sprites fade in over the ground; solid parts do not", () => {
    for (const prim of ["glow", "sprite"] as const) {
      const m = materialFor(prim, {} as never) as ShaderMaterial;
      expect(m.fragmentShader).toContain("smoothstep(0.0, SOFT_FADE, vWy - uGroundY)");
      expect(m.defines!.SOFT_FADE).toBe(SOFT_FADE_M.toFixed(2));
      expect(m.uniforms.uGroundY).toBeDefined();
    }
    const orb = materialFor("orb", {} as never) as ShaderMaterial;
    // The fade is guarded to the glow (mode 1) and sprite (mode 6) shaders; an orb is mode 0.
    expect(orb.fragmentShader).toContain("#if MODE == 1 || MODE == 6");
    expect(orb.defines!.MODE).toBe("0");
  });
});

describe("R-32.5 ground marks", () => {
  const buffers = () => ({
    mats: VFX_PRIMS.map(() => new Float32Array(64 * 16)),
    cols: VFX_PRIMS.map(() => new Float32Array(64 * 3)),
    fxs: VFX_PRIMS.map(() => new Float32Array(64 * 4)),
    counts: new Int32Array(VFX_PRIMS.length),
  });

  it("R-32.5: each element leaves its own mark; wind, arcane and a skill with no set leave none", () => {
    const marks = createEffectPool(MARK_LIVE_MAX, MARK_LIVE_MAX);
    const hits = [
      "cinder_bolt",
      "frost_shard",
      "stone_eruption",
      "swiftshot",
      "voltaic_arc",
      "creeping_blight",
      "umbral_darts",
    ];
    for (const id of hits) expect(playMark(marks, id, 1, 0, 2, 0), id).toBe(true);
    expect(Array.from(marks.shapeIdx.slice(0, hits.length))).toEqual([
      shapeIndex("mark_scorch"),
      shapeIndex("mark_frost"),
      shapeIndex("mark_crack"),
      shapeIndex("mark_scuff"),
      shapeIndex("mark_bolt"),
      shapeIndex("mark_puddle"),
      shapeIndex("mark_void"),
    ]);
    expect(new Set(marks.shapeIdx.slice(0, hits.length)).size).toBe(hits.length);
    expect(marks.phase[0]).toBe(PHASE_LINGER);
    expect(marks.life[0]).toBeCloseTo(MARK_S);
    expect(playMark(marks, "quickening_gale", 1, 0, 2, 0)).toBe(false);
    expect(playMark(marks, "blink", 1, 0, 2, 0)).toBe(false);
    expect(playMark(marks, "goblin_spit", 1, 0, 2, 0)).toBe(false);
    expect(marks.live).toBe(hits.length);
  });

  it("R-32.5: marks are pooled and capped apart from the skill effects, and fade out", () => {
    const marks = createEffectPool(MARK_LIVE_MAX, MARK_LIVE_MAX);
    const effects = createEffectPool();
    for (let i = 0; i < MARK_LIVE_MAX * 3; i += 1) playMark(marks, "cinder_bolt", i, 0, 0, 0);
    expect(marks.live).toBeLessThanOrEqual(MARK_LIVE_MAX);
    expect(effects.live).toBe(0);
    marks.update(MARK_S + 0.1);
    expect(marks.live).toBe(0);
  });

  it("R-32.5: laid out after the effects, a mark adds flat ground parts and keeps the effects' own", () => {
    const b = buffers();
    const marks = createEffectPool(MARK_LIVE_MAX, MARK_LIVE_MAX);
    playMark(marks, "cinder_bolt", 4, 0, 6, 0);
    const effects = createEffectPool();
    layoutEffects(effects, b.mats, b.cols, b.fxs, b.counts, false);
    expect(b.counts.reduce((a, c) => a + c, 0)).toBe(0);
    layoutEffects(marks, b.mats, b.cols, b.fxs, b.counts, false, true);
    const ring = VFX_PRIMS.indexOf("ring");
    expect(b.counts[ring]).toBeGreaterThan(0);
    expect(b.mats[ring]![12]).toBeCloseTo(4, 3);
    expect(b.mats[ring]![14]).toBeCloseTo(6, 3);
    // A dark mark: its colour is near black, not the fire primary.
    expect(b.cols[ring]![0]).toBeLessThan(0.2);
  });
});
