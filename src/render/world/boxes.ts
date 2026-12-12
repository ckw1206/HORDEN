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
import { PROP_OBSTACLE_ID_PREFIX } from "@/content/maps";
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
  /**
   * The boxes a model stands in for when its mesh set is loaded (an authored tree or rock
   * obstacle): the same vertices as {@link geometry}, drawn only while that model is not. `null`
   * when no box has a model. A prop collider is in neither geometry: its mesh is the model.
   */
  readonly replaceable: BufferGeometry | null;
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

/** How far a boundary wall's crest vertices blend from the wall colour toward `sky_mid`. */
const WALL_CREST_HAZE = 0.6;

/** Value scale of a block's top face and of its side faces (walls keep their own gradient). */
const BLOCK_TOP_VALUE = 1.08;
const BLOCK_SIDE_VALUE = 0.78;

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
export function buildBoxSet(
  region: RegionDef,
  hasModel: (obstacleId: string) => boolean = () => false,
): BoxSet {
  const entries = buildColliderSet(region).entries;
  const count = entries.length;
  const position = new Float32Array(count * VERTS_PER_BOX * 3);
  const normal = new Float32Array(count * VERTS_PER_BOX * 3);
  const color = new Float32Array(count * VERTS_PER_BOX * 3);
  const index = new Uint32Array(count * 36);
  const replaceableIndex = new Uint32Array(count * 36);
  let indexLength = 0;
  let replaceableLength = 0;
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
    // A prop collider is drawn by its model alone; an authored obstacle with a model is drawn as
    // a box only until that model's set has loaded.
    // A pond is drawn by its water quad, not as a block.
    const hidden =
      entry.source === "obstacle" &&
      (entry.id.startsWith(PROP_OBSTACLE_ID_PREFIX) || entry.id.startsWith("pond_"));
    const replaced = entry.source === "obstacle" && !hidden && hasModel(entry.id);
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
        // A boundary wall fades from its base colour to the dusk haze at its crest, so the
        // arena's edge reads as a distant ridge against the sky, not a flat band.
        const haze = entry.source === "wall" && corner[1] === 1 ? WALL_CREST_HAZE : 0;
        const crest = PALETTE_LINEAR.sky_mid;
        // A stone or platform block reads as cut planes: its top lit, its sides in shade.
        const plane = entry.source === "wall" ? 1 : f === 0 ? BLOCK_TOP_VALUE : BLOCK_SIDE_VALUE;
        color[v * 3] = (rgb[0] + (crest[0] - rgb[0]) * haze) * plane;
        color[v * 3 + 1] = (rgb[1] + (crest[1] - rgb[1]) * haze) * plane;
        color[v * 3 + 2] = (rgb[2] + (crest[2] - rgb[2]) * haze) * plane;
      }
      if (hidden) continue;
      const out = replaced ? replaceableIndex : index;
      const at = replaced ? replaceableLength : indexLength;
      out[at] = b * VERTS_PER_BOX + f * 4;
      out[at + 1] = b * VERTS_PER_BOX + f * 4 + 1;
      out[at + 2] = b * VERTS_PER_BOX + f * 4 + 2;
      out[at + 3] = b * VERTS_PER_BOX + f * 4;
      out[at + 4] = b * VERTS_PER_BOX + f * 4 + 2;
      out[at + 5] = b * VERTS_PER_BOX + f * 4 + 3;
      if (replaced) replaceableLength += 6;
      else indexLength += 6;
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normal, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(color, 3));
  geometry.setIndex(new Uint32BufferAttribute(index.slice(0, indexLength), 1));
  let replaceable: BufferGeometry | null = null;
  if (replaceableLength > 0) {
    replaceable = new BufferGeometry();
    replaceable.setAttribute("position", geometry.getAttribute("position"));
    replaceable.setAttribute("normal", geometry.getAttribute("normal"));
    replaceable.setAttribute("color", geometry.getAttribute("color"));
    replaceable.setIndex(
      new Uint32BufferAttribute(replaceableIndex.slice(0, replaceableLength), 1),
    );
  }
  return { entries, geometry, replaceable, boxes };
}
