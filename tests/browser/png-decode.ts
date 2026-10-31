import { inflateSync } from "node:zlib";
import { readFileSync } from "node:fs";

/**
 * A minimal PNG decoder for the browser evidence assertions (`14` §15.2). No
 * image library is a project dependency, and the assertion this supports only
 * needs two numbers: how many **distinct RGB colours** the capture contains and
 * how many pixels are **not the background**. A PNG whose only content is the
 * flat clear colour decodes to 1 distinct colour and 0 non-background pixels, so
 * a blank capture cannot pass the check that uses this (`AGENTS.md` §6: the test
 * must be able to fail).
 *
 * Scope, deliberately: 8-bit RGB/RGBA, non-interlaced, no palette — the only
 * forms Playwright's `page.screenshot` emits for a canvas page. Anything else
 * throws rather than silently returning a wrong count.
 */

/** The colour statistics a PNG yields. */
export interface PngStats {
  readonly width: number;
  readonly height: number;
  /** Number of distinct opaque RGB triples. */
  readonly distinctColours: number;
  /** Pixels differing from the given background colour. */
  readonly nonBackgroundPixels: number;
}

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

/** Read one big-endian uint32 at `offset`. */
function u32(buf: Buffer, offset: number): number {
  return buf.readUInt32BE(offset);
}

/**
 * Collect the concatenated `IDAT` payloads and the `IHDR` fields. Walks the
 * chunk table rather than assuming a single `IDAT`.
 */
function readChunks(buf: Buffer): {
  width: number;
  height: number;
  bitDepth: number;
  colorType: number;
  idat: Buffer;
} {
  for (let i = 0; i < PNG_SIGNATURE.length; i += 1) {
    if (buf[i] !== PNG_SIGNATURE[i]) throw new Error("png: not a PNG (bad signature)");
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatParts: Buffer[] = [];
  while (offset < buf.length) {
    const length = u32(buf, offset);
    const type = buf.toString("ascii", offset + 4, offset + 8);
    const dataStart = offset + 8;
    if (type === "IHDR") {
      width = u32(buf, dataStart);
      height = u32(buf, dataStart + 4);
      bitDepth = buf[dataStart + 8]!;
      colorType = buf[dataStart + 9]!;
    } else if (type === "IDAT") {
      idatParts.push(buf.subarray(dataStart, dataStart + length));
    } else if (type === "IEND") {
      break;
    }
    offset = dataStart + length + 4; // + CRC
  }
  return { width, height, bitDepth, colorType, idat: Buffer.concat(idatParts) };
}

/**
 * Decode a PNG file and return its colour statistics. `background` is the RGB
 * triple treated as "empty" for the non-background count.
 */
export function decodePngStats(
  path: string,
  background: readonly [number, number, number],
): PngStats {
  const buf = readFileSync(path);
  const { width, height, bitDepth, colorType, idat } = readChunks(buf);
  if (bitDepth !== 8) throw new Error(`png: unsupported bit depth ${bitDepth}`);
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : 0;
  if (channels === 0) throw new Error(`png: unsupported colour type ${colorType}`);

  const raw = inflateSync(idat);
  const stride = width * channels;
  const out = Buffer.alloc(height * stride);

  // Undo the per-scanline filters (PNG spec §9). `bpp` is the byte distance to
  // the pixel to the left.
  const bpp = channels;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)]!;
    const inRow = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const outRow = out.subarray(y * stride, (y + 1) * stride);
    const prevRow = y === 0 ? null : out.subarray((y - 1) * stride, y * stride);
    for (let x = 0; x < stride; x += 1) {
      const a = x >= bpp ? outRow[x - bpp]! : 0;
      const b = prevRow === null ? 0 : prevRow[x]!;
      const c = prevRow === null || x < bpp ? 0 : prevRow[x - bpp]!;
      const value = inRow[x]!;
      switch (filter) {
        case 0:
          outRow[x] = value;
          break;
        case 1:
          outRow[x] = (value + a) & 0xff;
          break;
        case 2:
          outRow[x] = (value + b) & 0xff;
          break;
        case 3:
          outRow[x] = (value + ((a + b) >> 1)) & 0xff;
          break;
        case 4:
          outRow[x] = (value + paeth(a, b, c)) & 0xff;
          break;
        default:
          throw new Error(`png: unknown filter ${filter}`);
      }
    }
  }

  const colours = new Set<number>();
  let nonBackgroundPixels = 0;
  const [br, bg, bb] = background;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const p = y * stride + x * channels;
      const r = out[p]!;
      const g = out[p + 1]!;
      const b = out[p + 2]!;
      colours.add((r << 16) | (g << 8) | b);
      if (r !== br || g !== bg || b !== bb) nonBackgroundPixels += 1;
    }
  }

  return { width, height, distinctColours: colours.size, nonBackgroundPixels };
}

/** The PNG spec's Paeth predictor. */
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}
