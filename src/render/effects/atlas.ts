/**
 * `render/effects/atlas` — the sprite atlas and the flipbook atlas as array textures (`R-25.5`, `R-25.9`, `R-32.1`). L4.
 *
 * `assets/kenney/atlas.png` packs sixteen 128-px cells 4 × 4. Sampled as one flat texture, a
 * cell has no gutter, so once a sprite is small on screen the GPU's mip level is coarse enough
 * that a bilinear tap at a cell's edge reads its neighbour: faint lines of the next sprite
 * round a smoke puff or a lightning bolt. No gutter fits the 512-px atlas of `R-25.5` deep
 * enough to stop that at every level. The cells are therefore uploaded as the layers of one
 * `sampler2DArray`: the GPU builds a separate mip chain for each layer and a tap never leaves
 * its own cell, at any size. The PNG and its packing are the 4 × 4 grid of the image; a shader
 * picks a layer where a flat atlas would compute a cell origin. The flipbook atlas (2048 px, 8 × 8 cells of 256 px) has a 2-px
 * gutter that only holds to mip 1, so it is layered the same way.
 */

import {
  ClampToEdgeWrapping,
  DataArrayTexture,
  ImageLoader,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RedFormat,
  UnsignedByteType,
} from "three";

/** How an atlas image is cut: `grid` cells along a side, each `cellPx` square, layers row by row from the top. */
export interface AtlasLayout {
  readonly grid: number;
  readonly cellPx: number;
}

/** The sprite atlas (`R-25.5`): 4 × 4 cells of 128 px. */
export const SPRITE_LAYOUT: AtlasLayout = { grid: 4, cellPx: 128 };

/** The flipbook atlas (`R-32.1`): 8 × 8 cells of 256 px. */
export const FLIPBOOK_LAYOUT: AtlasLayout = { grid: 8, cellPx: 256 };

/** Cells along one side of the sprite atlas image. */
export const SPRITE_GRID = SPRITE_LAYOUT.grid;

/** Pixels along one side of a sprite cell. */
export const SPRITE_CELL_PX = SPRITE_LAYOUT.cellPx;

/** Layers of the sprite array texture: one per cell, in the order of `VFX_SPRITES`. */
export const SPRITE_LAYERS = SPRITE_GRID * SPRITE_GRID;

/**
 * Cut an atlas image (RGBA, `grid × cellPx` square) into one red-channel layer per cell,
 * `cellPx²` bytes each, laid end to end. A layer's first row is the cell's bottom row, because a
 * texture's `v = 0` is its bottom while an image's first row is its top.
 */
export function splitAtlasLayers(
  rgba: ArrayLike<number>,
  layout: AtlasLayout = SPRITE_LAYOUT,
): Uint8Array {
  const { grid, cellPx } = layout;
  const side = grid * cellPx;
  if (rgba.length !== side * side * 4) {
    throw new Error(
      `render/effects/atlas: the atlas must be ${side}x${side} RGBA, got ${rgba.length} bytes (violates R-25.5, R-32.1)`,
    );
  }
  const layerBytes = cellPx * cellPx;
  const out = new Uint8Array(grid * grid * layerBytes);
  for (let cell = 0; cell < grid * grid; cell += 1) {
    const cx = (cell % grid) * cellPx;
    const cy = Math.floor(cell / grid) * cellPx;
    for (let row = 0; row < cellPx; row += 1) {
      const src = (cy + cellPx - 1 - row) * side + cx;
      const dst = cell * layerBytes + row * cellPx;
      for (let col = 0; col < cellPx; col += 1) out[dst + col] = rgba[(src + col) * 4]!;
    }
  }
  return out;
}

/**
 * An atlas texture: empty layers until {@link fillSpriteAtlas} runs, so nothing draws meanwhile.
 * Each layer gets its own mip chain.
 */
export function createSpriteAtlas(layout: AtlasLayout = SPRITE_LAYOUT): DataArrayTexture {
  const { grid, cellPx } = layout;
  const texture = new DataArrayTexture(
    new Uint8Array(grid * grid * cellPx * cellPx),
    cellPx,
    cellPx,
    grid * grid,
  );
  texture.format = RedFormat;
  texture.type = UnsignedByteType;
  texture.colorSpace = NoColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.wrapS = ClampToEdgeWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.generateMipmaps = true;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

/** Put the atlas image's cells into `texture`'s layers (same size, so no storage is reallocated). */
export function fillSpriteAtlas(
  texture: DataArrayTexture,
  rgba: ArrayLike<number>,
  layout: AtlasLayout = SPRITE_LAYOUT,
): void {
  (texture.image.data as Uint8Array).set(splitAtlasLayers(rgba, layout));
  texture.needsUpdate = true;
}

/**
 * The atlas texture, loading `url` in the browser. Without a document (a headless test) the
 * layers stay empty.
 */
export function loadSpriteAtlas(
  url: string,
  layout: AtlasLayout = SPRITE_LAYOUT,
): DataArrayTexture {
  const texture = createSpriteAtlas(layout);
  if (typeof document === "undefined") return texture;
  new ImageLoader().load(url, (image) => {
    const side = layout.grid * layout.cellPx;
    const canvas = document.createElement("canvas");
    canvas.width = side;
    canvas.height = side;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (ctx === null) return;
    ctx.drawImage(image, 0, 0);
    fillSpriteAtlas(texture, ctx.getImageData(0, 0, side, side).data, layout);
  });
  return texture;
}
