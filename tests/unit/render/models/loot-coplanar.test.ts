import { describe, expect, it } from "vitest";
import { Vector3 } from "three";
import { MESH_KIND } from "@/core/contracts";
import { buildModelGeometry, type ModelPart, type ModelRecipe } from "@/render/models";
import { OBJECT_RECIPES } from "@/render/models/recipes/objects";

/**
 * R-24.7: no two parts of a loot recipe put faces in one plane, facing the same way and
 * overlapping, in different colours. Such a pair z-fights: depth cannot order the two, so the
 * colour shown flips with the view as the pickup spins (`09` §15.3). Faces facing each other in
 * one plane are a flush contact (one of the two is always a back face) and do not fight; a pair
 * in one colour shows the same colour whichever wins.
 *
 * Read from the built geometry of each part, so a box, a cylinder's cap and an octahedron's face
 * are all compared alike.
 */

const LOOT_LANES: readonly number[] = [
  MESH_KIND.LOOT_GEAR_COMMON,
  MESH_KIND.LOOT_GEAR_RARE,
  MESH_KIND.LOOT_GEAR_EPIC,
  MESH_KIND.LOOT_GEAR_ULTIMATE,
  MESH_KIND.LOOT_EMBER_SHARD,
  MESH_KIND.LOOT_AETHER_CORE,
  MESH_KIND.GOLD_COIN,
  MESH_KIND.GOLD_POUCH,
  MESH_KIND.GOLD_HEAP,
];

/**
 * Two planes closer than this, metres, are one plane to a depth buffer at pickup range. A 24-bit
 * buffer resolves about z² / (near × 2²⁴) at view distance z: with the near plane at 0.1 m
 * (`scene-config.ts` `nearM`) that is 30² / (0.1 × 16 777 216) ≈ 5.4e-4 m at 30 m. This is about
 * twice that, so a pair the buffer cannot order there counts as one plane.
 */
const PLANE_EPS_M = 1e-3;
const NORMAL_DOT_MIN = 0.9999;
/** Shared area below this, square metres, is an edge touching, not a face. */
const AREA_EPS_M2 = 1e-7;

interface Tri {
  readonly n: Vector3;
  readonly d: number;
  readonly p: readonly [Vector3, Vector3, Vector3];
}

function triangles(recipe: ModelRecipe, part: ModelPart): Tri[] {
  const geo = buildModelGeometry({ ...recipe, parts: [part] });
  const flat = geo.index === null ? geo : geo.toNonIndexed();
  const pos = flat.getAttribute("position");
  const out: Tri[] = [];
  for (let i = 0; i + 2 < pos.count; i += 3) {
    const a = new Vector3().fromBufferAttribute(pos, i);
    const b = new Vector3().fromBufferAttribute(pos, i + 1);
    const c = new Vector3().fromBufferAttribute(pos, i + 2);
    const n = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a));
    if (n.length() < 1e-12) continue;
    n.normalize();
    out.push({ n, d: n.dot(a), p: [a, b, c] });
  }
  return out;
}

type P2 = readonly [number, number];

/** Area of the overlap of two convex polygons, counter-clockwise (Sutherland–Hodgman). */
function overlapArea(subject: P2[], clip: P2[]): number {
  let out = subject;
  for (let i = 0; i < clip.length && out.length > 0; i += 1) {
    const [ax, ay] = clip[i]!;
    const [bx, by] = clip[(i + 1) % clip.length]!;
    const side = (p: P2): number => (bx - ax) * (p[1] - ay) - (by - ay) * (p[0] - ax);
    const input = out;
    out = [];
    for (let j = 0; j < input.length; j += 1) {
      const p = input[j]!;
      const q = input[(j + 1) % input.length]!;
      const sp = side(p);
      const sq = side(q);
      if (sp >= 0) out.push(p);
      if (sp >= 0 !== sq >= 0) {
        const t = sp / (sp - sq);
        out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
      }
    }
  }
  let area = 0;
  for (let i = 0; i < out.length; i += 1) {
    const p = out[i]!;
    const q = out[(i + 1) % out.length]!;
    area += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(area) / 2;
}

function to2d(t: Tri, u: Vector3, v: Vector3): P2[] {
  const pts = t.p.map((p) => [p.dot(u), p.dot(v)] as const);
  const [a, b, c] = pts as [P2, P2, P2];
  const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  return cross >= 0 ? [a, b, c] : [a, c, b];
}

/** Every pair of parts with coplanar, same-facing, overlapping faces in different colours. */
function coplanarFights(recipe: ModelRecipe): string[] {
  const tris = recipe.parts.map((part) => triangles(recipe, part));
  const found: string[] = [];
  for (let i = 0; i < recipe.parts.length; i += 1) {
    for (let j = i + 1; j < recipe.parts.length; j += 1) {
      if (recipe.parts[i]!.color === recipe.parts[j]!.color) continue;
      let area = 0;
      for (const a of tris[i]!) {
        for (const b of tris[j]!) {
          if (a.n.dot(b.n) < NORMAL_DOT_MIN || Math.abs(a.d - b.d) > PLANE_EPS_M) continue;
          const u = new Vector3().crossVectors(
            a.n,
            Math.abs(a.n.x) < 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0),
          );
          u.normalize();
          const v = new Vector3().crossVectors(a.n, u);
          area += overlapArea(to2d(a, u, v), to2d(b, u, v));
        }
      }
      if (area > AREA_EPS_M2)
        found.push(`${recipe.id}: parts ${i} and ${j} (${area.toExponential(2)} m²)`);
    }
  }
  return found;
}

describe("loot recipes have no coplanar faces in two colours (R-24.7)", () => {
  const recipes = OBJECT_RECIPES.filter((r) => LOOT_LANES.includes(r.meshKind));

  it("reads every loot lane", () => {
    expect(recipes).toHaveLength(LOOT_LANES.length);
  });

  it.each(recipes.map((r) => [r.id, r] as const))("%s", (_, recipe) => {
    expect(coplanarFights(recipe)).toEqual([]);
  });

  it("finds a fight it is shown, and no fight in one colour or face to face", () => {
    const base = recipes[0]!;
    const box = (y: number, h: number, color: ModelPart["color"]): ModelPart => ({
      shape: "box",
      size: [0.4, h, 0.4],
      offset: [0, y, 0],
      color,
    });
    // Two boxes whose tops share the plane y = 0.2.
    const fight = { ...base, parts: [box(0, 0.4, "drop.epic"), box(0.1, 0.2, "stone")] };
    expect(coplanarFights(fight)).toHaveLength(1);
    expect(
      coplanarFights({ ...fight, parts: [fight.parts[0]!, box(0.1, 0.2, "drop.epic")] }),
    ).toEqual([]);
    // One box on top of the other: their faces meet face to face.
    expect(
      coplanarFights({ ...base, parts: [box(0, 0.4, "drop.epic"), box(0.3, 0.2, "stone")] }),
    ).toEqual([]);
  });
});
