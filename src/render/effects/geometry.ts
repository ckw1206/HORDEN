/**
 * `render/effects/geometry` — the procedural low-poly meshes of the primitives (`22` §4,
 * R-25.9). L4, browser (three.js). Every mesh is built once; instances place and scale it.
 *
 * Conventions the shaders read: a length-axis mesh lies along local Z; a ribbon runs from
 * `z = 0` (the head, `uv.y = 1`) back to `z = -1` (the tail, `uv.y = 0`) with `x` across it;
 * `uv.y` of a flame or comet runs from its base or tail (0) to its tip or head (1); the
 * `aTone` attribute of an arrow is 0 on the shaft, 1 on the head.
 */

import {
  BufferAttribute,
  BufferGeometry,
  BoxGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  LatheGeometry,
  Path,
  PlaneGeometry,
  RingGeometry,
  Shape,
  ShapeGeometry,
  Vector2,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { VfxPrim } from "./shapes";

/** Inner radius of the ring and crescent meshes, as a fraction of the outer (the shader reads it). */
export const RING_INNER = 0.7;
export const CRESCENT_INNER = 0.55;
/** Half the angular sweep of the crescent mesh, radians. */
export const CRESCENT_HALF_SWEEP = 1.22;

function tone(g: BufferGeometry, value: number): BufferGeometry {
  const flat = g.index !== null ? g.toNonIndexed() : g;
  const n = flat.getAttribute("position").count;
  flat.setAttribute("aTone", new BufferAttribute(new Float32Array(n).fill(value), 1));
  return flat;
}

/**
 * A slim arrow on a 1-unit length from `z = -0.5` to `0.5`, in units of its width (`22` §4):
 * the shaft runs to the base of the head, the head is a short point, the vanes a narrow cross.
 */
function arrowGeometry(): BufferGeometry {
  const shaft = new CylinderGeometry(0.11, 0.11, 0.8, 5).rotateX(Math.PI / 2).translate(0, 0, -0.1);
  const head = new CylinderGeometry(0, 0.42, 0.2, 5).rotateX(Math.PI / 2).translate(0, 0, 0.4);
  const fin = new PlaneGeometry(0.8, 0.26);
  // Two crossed fletching vanes at the tail: planes in the XZ and YZ planes.
  const vaneH = fin
    .clone()
    .rotateX(Math.PI / 2)
    .translate(0, 0, -0.38);
  const vaneV = fin
    .clone()
    .rotateX(Math.PI / 2)
    .rotateZ(Math.PI / 2)
    .translate(0, 0, -0.38);
  const parts = [tone(shaft, 0), tone(head, 1), tone(vaneH, 0.5), tone(vaneV, 0.5)];
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  fin.dispose();
  vaneH.dispose();
  vaneV.dispose();
  shaft.dispose();
  head.dispose();
  return merged;
}

/** A lathe about Y from a profile of [radius, height] pairs. */
function lathe(profile: readonly (readonly [number, number])[], segments: number): LatheGeometry {
  return new LatheGeometry(
    profile.map(([r, y]) => new Vector2(r, y)),
    segments,
  );
}

function ribbon(lateral: readonly number[], halfWidth: number): BufferGeometry {
  const n = lateral.length;
  const pos = new Float32Array(n * 2 * 3);
  const uv = new Float32Array(n * 2 * 2);
  const index: number[] = [];
  for (let i = 0; i < n; i += 1) {
    const along = i / (n - 1);
    const z = -(1 - along); // head (along = 1) at z = 0
    for (let side = 0; side < 2; side += 1) {
      const v = i * 2 + side;
      pos[v * 3] = lateral[i]! + (side === 0 ? -halfWidth : halfWidth);
      pos[v * 3 + 2] = z;
      uv[v * 2] = side;
      uv[v * 2 + 1] = along;
    }
    if (i < n - 1) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  g.setAttribute("uv", new BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

function sawGeometry(): BufferGeometry {
  const teeth = 10;
  const shape = new Shape();
  for (let i = 0; i < teeth * 2; i += 1) {
    const a = (i / (teeth * 2)) * Math.PI * 2;
    const r = i % 2 === 0 ? 1 : 0.72;
    if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const hole = new Path();
  hole.absarc(0, 0, 0.22, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  return new ShapeGeometry(shape).rotateX(Math.PI / 2);
}

/** The geometry of one primitive. */
export function geometryFor(prim: VfxPrim): BufferGeometry {
  switch (prim) {
    case "orb":
      return new IcosahedronGeometry(0.5, 1);
    case "bar":
      return new BoxGeometry(1, 1, 1);
    case "ring":
      return new RingGeometry(RING_INNER, 1, 32).rotateX(Math.PI / 2);
    case "crescent":
      // A 140° sweep of a thick arc, centred on +Z.
      return new RingGeometry(
        CRESCENT_INNER,
        1,
        24,
        1,
        Math.PI / 2 - CRESCENT_HALF_SWEEP,
        CRESCENT_HALF_SWEEP * 2,
      ).rotateX(Math.PI / 2);
    case "spike":
      return tone(new CylinderGeometry(0, 0.5, 1, 6).translate(0, 0.5, 0), 0);
    case "arrow":
      return arrowGeometry();
    case "glow":
    case "sprite":
      return new PlaneGeometry(1, 1);
    case "streak":
      return ribbon([0, 0], 0.5);
    case "bolt":
      // A jagged centre line, ±3 widths across, so a bolt reads as a fork.
      return ribbon([0, 2.4, -2.6, 2.8, -2.2, 2.6, -2.4, 0], 0.9);
    case "flame":
      return lathe(
        [
          [0, 0],
          [0.45, 0.04],
          [0.58, 0.22],
          [0.5, 0.48],
          [0.3, 0.74],
          [0.1, 0.92],
          [0, 1],
        ],
        10,
      );
    case "comet":
      // A teardrop along Z: round head at +Z, tail point at -Z.
      return lathe(
        [
          [0, 0],
          [0.12, 0.2],
          [0.32, 0.48],
          [0.5, 0.74],
          [0.46, 0.9],
          [0.25, 0.98],
          [0, 1],
        ],
        10,
      )
        .rotateX(Math.PI / 2)
        .translate(0, 0, -0.5);
    case "crystal":
      return lathe(
        [
          [0, 0],
          [0.5, 0.22],
          [0.5, 0.68],
          [0, 1],
        ],
        6,
      ).toNonIndexed();
    case "saw":
      return sawGeometry();
  }
}
