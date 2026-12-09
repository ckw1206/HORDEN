// R-25.5 and R-25.9: the sprite atlas keeps every cell apart at every mip level.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { LinearMipmapLinearFilter, type DataArrayTexture } from "three";
import {
  FLIPBOOK_LAYOUT,
  SPRITE_CELL_PX,
  SPRITE_GRID,
  SPRITE_LAYERS,
  SPRITE_LAYOUT,
  type AtlasLayout,
  VFX_ATLAS_PX,
  VFX_SPRITES,
  createSpriteAtlas,
  fillSpriteAtlas,
  splitAtlasLayers,
} from "@/render/effects";
import { materialFor } from "@/render/effects/material";
import { createStatusFx } from "@/render/effects/status-fx";
import type { InstancedMesh, ShaderMaterial } from "three";

const PNG = resolve("src/render/effects/assets/kenney/atlas.png");
const FLIP_PNG = resolve("src/render/effects/assets/flipbook/flipbook.png");

/** The pixels of an 8-bit greyscale, non-interlaced PNG (all five scanline filters). */
function decodeGrey(file: string): { size: number; px: Uint8Array } {
  const buf = readFileSync(file);
  let o = 8;
  let size = 0;
  const idat: Buffer[] = [];
  while (o < buf.length) {
    const len = buf.readUInt32BE(o);
    const type = buf.toString("ascii", o + 4, o + 8);
    if (type === "IHDR") size = buf.readUInt32BE(o + 8);
    if (type === "IDAT") idat.push(buf.subarray(o + 8, o + 8 + len));
    o += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const px = new Uint8Array(size * size);
  for (let y = 0; y < size; y += 1) {
    const f = raw[y * (size + 1)]!;
    for (let x = 0; x < size; x += 1) {
      const v = raw[y * (size + 1) + 1 + x]!;
      const a = x > 0 ? px[y * size + x - 1]! : 0;
      const b = y > 0 ? px[(y - 1) * size + x]! : 0;
      const c = x > 0 && y > 0 ? px[(y - 1) * size + x - 1]! : 0;
      const p = a + b - c;
      const pa = Math.abs(p - a);
      const pb = Math.abs(p - b);
      const pc = Math.abs(p - c);
      const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      const add = [0, a, b, (a + b) >> 1, paeth][f]!;
      px[y * size + x] = (v + add) & 255;
    }
  }
  return { size, px };
}

/** The atlas as RGBA, the form a canvas hands the loader. */
function rgbaOf(px: Uint8Array): Uint8Array {
  const out = new Uint8Array(px.length * 4);
  for (let i = 0; i < px.length; i += 1) out.fill(px[i]!, i * 4, i * 4 + 3);
  for (let i = 3; i < out.length; i += 4) out[i] = 255;
  return out;
}

/** A square greyscale image and its box-filtered mip chain down to one texel. */
function mips(base: Float32Array, side: number): { side: number; data: Float32Array }[] {
  const levels = [{ side, data: base }];
  while (levels[levels.length - 1]!.side > 1) {
    const { side: s, data } = levels[levels.length - 1]!;
    const n = s / 2;
    const next = new Float32Array(n * n);
    for (let y = 0; y < n; y += 1) {
      for (let x = 0; x < n; x += 1) {
        next[y * n + x] =
          (data[2 * y * s + 2 * x]! +
            data[2 * y * s + 2 * x + 1]! +
            data[(2 * y + 1) * s + 2 * x]! +
            data[(2 * y + 1) * s + 2 * x + 1]!) /
          4;
      }
    }
    levels.push({ side: n, data: next });
  }
  return levels;
}

/** A bilinear tap at texel-space position (`tx`, `ty`), clamp to edge, as the GPU filters it. */
function tap(level: { side: number; data: Float32Array }, tx: number, ty: number): number {
  const fx = tx - 0.5;
  const fy = ty - 0.5;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const wx = fx - x0;
  const wy = fy - y0;
  const at = (x: number, y: number): number =>
    level.data[
      Math.min(Math.max(y, 0), level.side - 1) * level.side +
        Math.min(Math.max(x, 0), level.side - 1)
    ]!;
  return (
    at(x0, y0) * (1 - wx) * (1 - wy) +
    at(x0 + 1, y0) * wx * (1 - wy) +
    at(x0, y0 + 1) * (1 - wx) * wy +
    at(x0 + 1, y0 + 1) * wx * wy
  );
}

const ATLAS = decodeGrey(PNG);
const FLIP = decodeGrey(FLIP_PNG);
const CELL_COUNT = SPRITE_LAYERS;

/**
 * The atlas with every cell but `keep` set to `fill`; with `inset`, only the part of a cell
 * inside that many pixels of its border (a gutter stays as drawn).
 */
function othersFilled(
  img: { size: number; px: Uint8Array },
  layout: AtlasLayout,
  keep: number,
  fill: number,
  inset = 0,
): Uint8Array {
  const out = new Uint8Array(img.px.length);
  const { size, px } = img;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const cell = Math.floor(y / layout.cellPx) * layout.grid + Math.floor(x / layout.cellPx);
      const lx = x % layout.cellPx;
      const ly = y % layout.cellPx;
      const inner =
        lx >= inset && ly >= inset && lx < layout.cellPx - inset && ly < layout.cellPx - inset;
      out[y * size + x] = cell === keep || !inner ? px[y * size + x]! : fill;
    }
  }
  return out;
}

/**
 * The taps that sit exactly on a cell's four borders, at every mip level the cell has, as the
 * texture the renderer builds filters them. `layered` is the production layout (one chain per
 * cell); otherwise the flat atlas image.
 */
function borderTaps(
  img: { size: number; px: Uint8Array },
  layout: AtlasLayout,
  px: Uint8Array,
  cell: number,
  layered: boolean,
): number[] {
  const out: number[] = [];
  const c = layout.cellPx;
  const cx = (cell % layout.grid) * c;
  const cy = Math.floor(cell / layout.grid) * c;
  if (layered) {
    // the production cut: each cell's layer is what the renderer uploads and mips on its own
    const rgba = new Uint8Array(px.length * 4);
    for (let i = 0; i < px.length; i += 1) rgba.fill(px[i]!, i * 4, i * 4 + 3);
    const base = Float32Array.from(
      splitAtlasLayers(rgba, layout).subarray(cell * c * c, (cell + 1) * c * c),
    );
    for (const level of mips(base, c)) {
      const s = level.side;
      for (const t of [0, s / 2, s]) {
        out.push(tap(level, 0, t), tap(level, s, t), tap(level, t, 0), tap(level, t, s));
      }
    }
  } else {
    const flat = mips(Float32Array.from(px), img.size);
    for (let m = 0; m < flat.length; m += 1) {
      const level = flat[m]!;
      const k = 2 ** m;
      const [x0, y0, x1, y1] = [cx / k, cy / k, (cx + c) / k, (cy + c) / k];
      if (x1 - x0 < 1) break;
      for (const t of [0, (x1 - x0) / 2, x1 - x0]) {
        out.push(
          tap(level, x0, y0 + t),
          tap(level, x1, y0 + t),
          tap(level, x0 + t, y0),
          tap(level, x0 + t, y1),
        );
      }
    }
  }
  return out;
}

describe("R-25.9 sprite atlas as an array texture", () => {
  it("R-25.5: the atlas image is the size and grid the constants name", () => {
    expect(ATLAS.size).toBe(VFX_ATLAS_PX);
    expect(SPRITE_GRID * SPRITE_CELL_PX).toBe(VFX_ATLAS_PX);
    expect(CELL_COUNT).toBe(VFX_SPRITES.length);
  });

  it("each layer is exactly one cell of the image, rows bottom first", () => {
    const layers = splitAtlasLayers(rgbaOf(ATLAS.px));
    expect(layers.length).toBe(CELL_COUNT * SPRITE_CELL_PX * SPRITE_CELL_PX);
    for (let cell = 0; cell < CELL_COUNT; cell += 1) {
      const cx = (cell % SPRITE_GRID) * SPRITE_CELL_PX;
      const cy = Math.floor(cell / SPRITE_GRID) * SPRITE_CELL_PX;
      for (const [x, y] of [
        [0, 0],
        [127, 0],
        [0, 127],
        [63, 40],
        [127, 127],
      ] as const) {
        expect(
          layers[cell * SPRITE_CELL_PX ** 2 + (SPRITE_CELL_PX - 1 - y) * SPRITE_CELL_PX + x],
        ).toBe(ATLAS.px[(cy + y) * ATLAS.size + cx + x]);
      }
    }
    expect(
      layers.some((v) => v > 200),
      "the atlas is not blank",
    ).toBe(true);
  });

  it("the texture mips every layer on its own, clamps at the edge and loads in place", () => {
    const tex: DataArrayTexture = createSpriteAtlas();
    expect(tex.image.depth).toBe(SPRITE_LAYERS);
    expect(tex.image.width).toBe(SPRITE_CELL_PX);
    expect(tex.generateMipmaps).toBe(true);
    expect(tex.minFilter).toBe(LinearMipmapLinearFilter);
    const data = tex.image.data as Uint8Array;
    expect(data.some((v) => v !== 0)).toBe(false);
    fillSpriteAtlas(tex, rgbaOf(ATLAS.px));
    expect(tex.image.data).toBe(data);
    expect(data.some((v) => v !== 0)).toBe(true);
  });

  it("the sprite shaders sample a layer of the array, not a flat atlas", () => {
    const src = (materialFor("sprite", {} as never, {} as never) as ShaderMaterial).fragmentShader;
    expect(src).toContain("sampler2DArray uAtlas");
    expect(src).toMatch(/texture\(uAtlas, vec3\(vUv, cell\)\)/);
    expect(src).not.toMatch(/texture2D\(uAtlas/);
  });

  it("the status sprites (status-fx) sample a layer of the same array, not a flat atlas", () => {
    const fx = createStatusFx(
      {
        setStatusTint: () => undefined,
        clearStatusTint: () => undefined,
        setPoseHold: () => undefined,
      },
      () => 1,
    );
    const mesh = fx.root.children[0] as InstancedMesh;
    const material = mesh.material as ShaderMaterial;
    const src = material.fragmentShader;
    expect(src).toContain("sampler2DArray uAtlas");
    expect(src).toMatch(/texture\(uAtlas, vec3\(vUv, cell\)\)/);
    expect(src).not.toMatch(/texture2D\(uAtlas/);
    const atlas = material.uniforms.uAtlas!.value as DataArrayTexture;
    expect(atlas.isDataArrayTexture).toBe(true);
    expect(atlas.image.depth).toBe(SPRITE_LAYERS);
    expect(atlas.minFilter).toBe(LinearMipmapLinearFilter);
    fx.dispose();
  });

  it("a tap on a cell's border at any mip level never reads another cell", () => {
    for (let cell = 0; cell < CELL_COUNT; cell += 1) {
      const dark = borderTaps(
        ATLAS,
        SPRITE_LAYOUT,
        othersFilled(ATLAS, SPRITE_LAYOUT, cell, 0),
        cell,
        true,
      );
      const bright = borderTaps(
        ATLAS,
        SPRITE_LAYOUT,
        othersFilled(ATLAS, SPRITE_LAYOUT, cell, 255),
        cell,
        true,
      );
      expect(bright, `cell ${cell}`).toEqual(dark);
    }
  });

  it("control: the same taps on the flat, unpadded atlas do read the neighbour (the test can fail)", () => {
    let bled = 0;
    for (let cell = 0; cell < CELL_COUNT; cell += 1) {
      const dark = borderTaps(
        ATLAS,
        SPRITE_LAYOUT,
        othersFilled(ATLAS, SPRITE_LAYOUT, cell, 0),
        cell,
        false,
      );
      const bright = borderTaps(
        ATLAS,
        SPRITE_LAYOUT,
        othersFilled(ATLAS, SPRITE_LAYOUT, cell, 255),
        cell,
        false,
      );
      if (bright.some((v, i) => v !== dark[i])) bled += 1;
    }
    expect(bled).toBe(CELL_COUNT);
  });
});

describe("R-32.1 flipbook atlas as an array texture", () => {
  const SAMPLE = [0, 7, 27, 35, 56, 63];
  const gutter = 2;

  it("the flipbook layers equal the PNG's cells, rows bottom first", () => {
    const rgba = new Uint8Array(FLIP.px.length * 4);
    for (let i = 0; i < FLIP.px.length; i += 1) rgba.fill(FLIP.px[i]!, i * 4, i * 4 + 3);
    const layers = splitAtlasLayers(rgba, FLIPBOOK_LAYOUT);
    const c = FLIPBOOK_LAYOUT.cellPx;
    expect(layers.length).toBe(64 * c * c);
    for (const cell of [0, 9, 40, 63]) {
      const cx = (cell % 8) * c;
      const cy = Math.floor(cell / 8) * c;
      for (const [x, y] of [
        [0, 0],
        [255, 0],
        [100, 60],
        [128, 128],
        [255, 255],
      ] as const) {
        expect(layers[cell * c * c + (c - 1 - y) * c + x]).toBe(
          FLIP.px[(cy + y) * FLIP.size + cx + x],
        );
      }
    }
    expect(layers.some((v) => v > 200)).toBe(true);
  });

  it("the flipbook texture is one mip chain per frame", () => {
    const tex = createSpriteAtlas(FLIPBOOK_LAYOUT);
    expect(tex.image.depth).toBe(64);
    expect(tex.image.width).toBe(256);
    expect(tex.generateMipmaps).toBe(true);
    expect(tex.minFilter).toBe(LinearMipmapLinearFilter);
  });

  it("the sprite shader samples a layer of the flipbook array", () => {
    const src = (materialFor("sprite", {} as never, {} as never) as ShaderMaterial).fragmentShader;
    expect(src).toContain("sampler2DArray uFlip");
    expect(src).toMatch(/texture\(uFlip, vec3\(inner, c0\)\)/);
    expect(src).not.toMatch(/texture2D\(uFlip/);
  });

  it("a tap on a frame's border at any mip level never reads another frame", () => {
    for (const cell of SAMPLE) {
      const dark = borderTaps(
        FLIP,
        FLIPBOOK_LAYOUT,
        othersFilled(FLIP, FLIPBOOK_LAYOUT, cell, 0, gutter),
        cell,
        true,
      );
      const bright = borderTaps(
        FLIP,
        FLIPBOOK_LAYOUT,
        othersFilled(FLIP, FLIPBOOK_LAYOUT, cell, 255, gutter),
        cell,
        true,
      );
      expect(bright, `frame ${cell}`).toEqual(dark);
    }
  });

  it("control: on the flat image the 2-px gutter stops the neighbour at mip 0 and 1 and no deeper", () => {
    let bled = 0;
    for (const cell of SAMPLE) {
      const dark = borderTaps(
        FLIP,
        FLIPBOOK_LAYOUT,
        othersFilled(FLIP, FLIPBOOK_LAYOUT, cell, 0, gutter),
        cell,
        false,
      );
      const bright = borderTaps(
        FLIP,
        FLIPBOOK_LAYOUT,
        othersFilled(FLIP, FLIPBOOK_LAYOUT, cell, 255, gutter),
        cell,
        false,
      );
      const perLevel = 12;
      expect(bright.slice(0, perLevel), `frame ${cell} mip 0`).toEqual(dark.slice(0, perLevel));
      if (bright.some((v, i) => v !== dark[i])) bled += 1;
    }
    expect(bled).toBe(SAMPLE.length);
  });
});
