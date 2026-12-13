/**
 * `render/world/shrine-floor` — the flagstone floor under Solenne's dais (D-685).
 *
 * Dozens of differently shaped stones (five to seven sides, each with its own size, height and
 * tone) are packed in rings round the dais. The outer ring is thinned and its stones are pushed
 * in and out, so the edge of the paving is ragged like old ground, not a square or a circle. Every
 * stone gets the same ink outline as the rest of the world. The layout is a pure function of fixed
 * constants (a small integer hash, no clock and no random source), so every client draws the same
 * floor. One body mesh and one hull mesh draw all of it.
 */

import { BufferGeometry, Float32BufferAttribute, Group, Mesh } from "three";
import type { MeshBasicMaterial, MeshToonMaterial } from "three";
import { PALETTE_LINEAR, buildOutlineGeometry } from "@/render/models";

/** Radius of the dense paving and of the ragged fringe beyond it, metres. */
export const SHRINE_PAVED_RADIUS_M = 9;
export const SHRINE_FRINGE_RADIUS_M = 13;
const TOP_Y = 0.16;
const BOTTOM_Y = -0.2;
const OUTLINE_M = 0.05;
const GAP_M = 0.1;

/** A small integer hash to [0, 1): the same on every machine. */
function unit(a: number, b: number, c: number): number {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

interface Stone {
  readonly x: number;
  readonly z: number;
  readonly r: number;
  readonly sides: number;
  readonly spin: number;
  readonly lift: number;
  readonly tone: number;
}

/** The stones of the floor: rings of growing radius, the outer ones thinned and jittered. */
export function shrineStones(): Stone[] {
  const out: Stone[] = [];
  let ring = 0;
  for (let radius = 0; radius < SHRINE_FRINGE_RADIUS_M; radius += 2.1, ring += 1) {
    const count = radius === 0 ? 1 : Math.round((Math.PI * 2 * radius) / 2.3);
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2 + unit(ring, i, 1) * 0.35;
      // The reach of the paving wanders with the angle, so the edge is irregular.
      const reach =
        SHRINE_PAVED_RADIUS_M +
        Math.sin(a * 3 + 1.3) * 1.6 +
        Math.sin(a * 5 + 0.4) * 1.1 +
        (unit(ring, i, 2) - 0.5) * 2;
      const d = radius + (unit(ring, i, 3) - 0.5) * 0.7;
      if (d > reach) continue;
      // Past the dense paving, stones are dropped one in two.
      if (d > SHRINE_PAVED_RADIUS_M - 2 && unit(ring, i, 4) < 0.45) continue;
      const size = 1.0 + unit(ring, i, 5) * 0.55 - (d > SHRINE_PAVED_RADIUS_M - 2 ? 0.25 : 0);
      out.push({
        x: Math.cos(a) * d,
        z: Math.sin(a) * d,
        r: size,
        sides: 5 + Math.floor(unit(ring, i, 6) * 3),
        spin: unit(ring, i, 7) * Math.PI,
        lift: (unit(ring, i, 8) - 0.5) * 0.08,
        tone: unit(ring, i, 9),
      });
    }
  }
  return out;
}

/** The merged flagstone geometry: top and sides of every stone, flat-shaded, vertex-coloured. */
export function buildShrineFloorGeometry(): BufferGeometry {
  const stones = shrineStones();
  const positions: number[] = [];
  const colours: number[] = [];
  const base = PALETTE_LINEAR.stone;
  const push = (x: number, y: number, z: number, k: number): void => {
    positions.push(x, y, z);
    colours.push(base[0] * k, base[1] * k, base[2] * k);
  };
  for (const stone of stones) {
    const k = 0.62 + stone.tone * 0.42;
    const top = TOP_Y + stone.lift;
    const ring: Array<[number, number]> = [];
    for (let s = 0; s < stone.sides; s += 1) {
      const a = stone.spin + (s / stone.sides) * Math.PI * 2;
      const rr = (stone.r - GAP_M) * (0.78 + unit(s, stone.sides, Math.floor(stone.x * 7)) * 0.28);
      ring.push([stone.x + Math.cos(a) * rr, stone.z + Math.sin(a) * rr]);
    }
    for (let s = 1; s < ring.length - 1; s += 1) {
      push(ring[0]![0], top, ring[0]![1], k * 1.08);
      push(ring[s + 1]![0], top, ring[s + 1]![1], k * 1.08);
      push(ring[s]![0], top, ring[s]![1], k * 1.08);
    }
    for (let s = 0; s < ring.length; s += 1) {
      const p = ring[s]!;
      const q = ring[(s + 1) % ring.length]!;
      push(p[0], top, p[1], k * 0.85);
      push(q[0], top, q[1], k * 0.85);
      push(q[0], BOTTOM_Y, q[1], k * 0.7);
      push(p[0], top, p[1], k * 0.85);
      push(q[0], BOTTOM_Y, q[1], k * 0.7);
      push(p[0], BOTTOM_Y, p[1], k * 0.7);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export interface ShrineFloor {
  readonly root: Group;
  /** Put the floor under the goddess, or hide it when there is none. */
  place(x: number | undefined, z: number | undefined, groundY: number): void;
  dispose(): void;
}

export function createShrineFloor(body: MeshToonMaterial, outline: MeshBasicMaterial): ShrineFloor {
  const geometry = buildShrineFloorGeometry();
  const hull = buildOutlineGeometry(geometry, OUTLINE_M);
  const root = new Group();
  root.add(new Mesh(geometry, body), new Mesh(hull, outline));
  root.visible = false;
  return {
    root,
    place(x, z, groundY): void {
      if (x === undefined || z === undefined) {
        root.visible = false;
        return;
      }
      root.visible = true;
      root.position.set(x, groundY, z);
    },
    dispose(): void {
      geometry.dispose();
      hull.dispose();
    },
  };
}
