/**
 * `render/world/boxes` — the region's static boxes as one geometry. L4, headless.
 *
 * Every entry of `buildColliderSet` (`07` §3.2: platforms and ramps, obstacles, then the four
 * boundary walls) is drawn as one box of exactly its AABB, so the drawn set and the sim's set
 * come from one function and cannot drift. A box owns {@link VERTS_PER_BOX} consecutive
 * vertices, in collider order, which is what lets a test read each box back from the geometry.
 * The top face takes a lighter token than the sides, so the cel ramp reads a ledge.
 */

import { BufferGeometry, Float32BufferAttribute, Uint32BufferAttribute } from "three";
import { buildColliderSet } from "@/content/maps/verdant_wilds";
import type { Aabb, ColliderEntry, RegionDef } from "@/content/maps/verdant_wilds";
import { PALETTE_LINEAR } from "@/render/models";
import type { PaletteToken } from "@/render/models";
import { REGION_LOOKS } from "./config";

/** Vertices one drawn box owns: four per face, six faces. */
export const VERTS_PER_BOX = 24;

/** Floats per box in {@link BoxSet.boxes}: `minX, minY, minZ, maxX, maxY, maxZ`. */
export const BOX_FLOATS = 6;

/** The region's drawn boxes. */
export interface BoxSet {
  /** The collider entries, in `buildColliderSet` order. */
  readonly entries: readonly ColliderEntry[];
  /** One geometry of `entries.length × VERTS_PER_BOX` vertices with `position`, `normal`, `color`. */
  readonly geometry: BufferGeometry;
  /** Every box's AABB, `BOX_FLOATS` each, in entry order: the camera's static set (`R-4.3`). */
  readonly boxes: Float64Array;
}

/** A face: its outward normal, and its corner selectors (0 = min, 1 = max) per axis, counter-clockwise from outside. */
const FACES: readonly {
  readonly n: readonly [number, number, number];
  readonly c: readonly (readonly [number, number, number])[];
}[] = [
  {
    n: [0, 1, 0],
    c: [
      [0, 1, 1],
      [1, 1, 1],
      [1, 1, 0],
      [0, 1, 0],
    ],
  },
  {
    n: [0, -1, 0],
    c: [
      [0, 0, 0],
      [1, 0, 0],
      [1, 0, 1],
      [0, 0, 1],
    ],
  },
  {
    n: [1, 0, 0],
    c: [
      [1, 0, 1],
      [1, 0, 0],
      [1, 1, 0],
      [1, 1, 1],
    ],
  },
  {
    n: [-1, 0, 0],
    c: [
      [0, 0, 0],
      [0, 0, 1],
      [0, 1, 1],
      [0, 1, 0],
    ],
  },
  {
    n: [0, 0, 1],
    c: [
      [0, 0, 1],
      [1, 0, 1],
      [1, 1, 1],
      [0, 1, 1],
    ],
  },
  {
    n: [0, 0, -1],
    c: [
      [1, 0, 0],
      [0, 0, 0],
      [0, 1, 0],
      [1, 1, 0],
    ],
  },
];

/** The two tokens (top face, other faces) an entry is drawn with. */
function entryTokens(
  region: RegionDef,
  entry: ColliderEntry,
  index: number,
): readonly [PaletteToken, PaletteToken] {
  const look = REGION_LOOKS[region.id];
  if (entry.source === "wall") return [look.wall, look.wall];
  if (entry.source === "obstacle") return [look.obstacle, look.obstacle];
  const isRamp = region.elevation[index]?.isRamp === true;
  return isRamp ? [look.rampTop, look.platformSide] : [look.platformTop, look.platformSide];
}

/** Build the region's box geometry. The caller owns the geometry and disposes it. */
export function buildBoxSet(region: RegionDef): BoxSet {
  const entries = buildColliderSet(region).entries;
  const count = entries.length;
  const position = new Float32Array(count * VERTS_PER_BOX * 3);
  const normal = new Float32Array(count * VERTS_PER_BOX * 3);
  const color = new Float32Array(count * VERTS_PER_BOX * 3);
  const index = new Uint32Array(count * 36);
  const boxes = new Float64Array(count * BOX_FLOATS);

  for (let b = 0; b < count; b += 1) {
    const entry = entries[b]!;
    const a: Aabb = entry.aabb;
    boxes[b * BOX_FLOATS] = a.minX;
    boxes[b * BOX_FLOATS + 1] = a.minY;
    boxes[b * BOX_FLOATS + 2] = a.minZ;
    boxes[b * BOX_FLOATS + 3] = a.maxX;
    boxes[b * BOX_FLOATS + 4] = a.maxY;
    boxes[b * BOX_FLOATS + 5] = a.maxZ;
    const [topToken, sideToken] = entryTokens(region, entry, b);
    for (let f = 0; f < FACES.length; f += 1) {
      const face = FACES[f]!;
      const rgb = PALETTE_LINEAR[f === 0 ? topToken : sideToken];
      for (let k = 0; k < 4; k += 1) {
        const v = b * VERTS_PER_BOX + f * 4 + k;
        const corner = face.c[k]!;
        position[v * 3] = corner[0] === 1 ? a.maxX : a.minX;
        position[v * 3 + 1] = corner[1] === 1 ? a.maxY : a.minY;
        position[v * 3 + 2] = corner[2] === 1 ? a.maxZ : a.minZ;
        normal[v * 3] = face.n[0];
        normal[v * 3 + 1] = face.n[1];
        normal[v * 3 + 2] = face.n[2];
        color[v * 3] = rgb[0];
        color[v * 3 + 1] = rgb[1];
        color[v * 3 + 2] = rgb[2];
      }
      const first = b * VERTS_PER_BOX + f * 4;
      const at = b * 36 + f * 6;
      index[at] = first;
      index[at + 1] = first + 1;
      index[at + 2] = first + 2;
      index[at + 3] = first;
      index[at + 4] = first + 2;
      index[at + 5] = first + 3;
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normal, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(color, 3));
  geometry.setIndex(new Uint32BufferAttribute(index, 1));
  return { entries, geometry, boxes };
}
