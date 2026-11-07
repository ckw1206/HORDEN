import { describe, expect, it } from "vitest";
import { Box3, type BufferGeometry } from "three";
import {
  MESH_KIND,
  MESH_KIND_COUNT,
  MESH_KIND_IDS,
  SHAPE_BUILDERS,
  TINT_COUNT,
  TINT_PALETTE_LINEAR,
  TINT_PALETTE_SRGB,
  VISUALS,
  buildShape,
  fixedLinearColor,
  srgbToLinear,
  tintIndex,
  visualIndexForMeshKind,
  writeTintColor,
  type ShapeKey,
} from "@/render/scene";
import { ARCHETYPE_STATS } from "@/content/enemies";
import type { EnemyDefId } from "@/core/ids";

/** 10 §8 R14 (presentation registry), 09 §3.1 (per-class representation), 09 §3.4 (silhouette ≥ collider). */
describe("mesh-kind registry — 10 §8 R14", () => {
  it("has a visual for every mesh kind the renderer names, at the index equal to its lane", () => {
    const named = Object.values(MESH_KIND);
    expect(named.length).toBeGreaterThan(0);
    expect(MESH_KIND_COUNT).toBe(named.length);
    expect(VISUALS).toHaveLength(named.length);
    for (const lane of named) {
      const visual = VISUALS[lane];
      expect(visual, `kind ${lane}`).toBeDefined();
      expect(visual!.meshKind).toBe(lane);
    }
    expect([...MESH_KIND_IDS]).toEqual(named.slice().sort((a, b) => a - b));
  });

  it("gives every kind a unique id and a positive size and capacity", () => {
    const ids = new Set<string>();
    for (const v of VISUALS) {
      ids.add(v.id);
      expect(v.halfX).toBeGreaterThan(0);
      expect(v.halfZ).toBeGreaterThan(0);
      expect(v.height).toBeGreaterThan(0);
      expect(Number.isInteger(v.capacity) && v.capacity >= 1, v.id).toBe(true);
    }
    expect(ids.size).toBe(VISUALS.length);
  });

  it("names a buildable shape for every kind, and a builder exists for every shape", () => {
    for (const v of VISUALS) expect(SHAPE_BUILDERS[v.shape], v.id).toBeTypeOf("function");
    const shapes = Object.keys(SHAPE_BUILDERS) as ShapeKey[];
    expect(shapes.length).toBeGreaterThan(0);
    for (const shape of shapes) expect(buildShape(shape).getAttribute("position")).toBeDefined();
  });

  it("gives each class a different silhouette so kinds read apart at a distance (09 §10.2)", () => {
    const classes = [
      MESH_KIND.ENEMY_BASIC,
      MESH_KIND.ENEMY_ELITE,
      MESH_KIND.BOSS,
      MESH_KIND.PLAYER,
      MESH_KIND.XP_ORB,
    ].map((k) => VISUALS[k]!.shape);
    expect(new Set(classes).size).toBe(classes.length);
  });

  it("draws a lane it does not define as kind 0 and a defined lane as itself", () => {
    expect(visualIndexForMeshKind(3)).toBe(3);
    for (const bad of [-1, 7, 999, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(visualIndexForMeshKind(bad), String(bad)).toBe(MESH_KIND.UNSPECIFIED_OR_PROJECTILE);
    }
  });

  it("takes a fixed colour only where the registry says so", () => {
    for (const v of VISUALS) {
      const fixed = fixedLinearColor(v);
      expect(fixed === null, v.id).toBe(v.color.mode === "tint");
    }
    const orb = fixedLinearColor(VISUALS[MESH_KIND.XP_ORB]!)!;
    const srgb = (VISUALS[MESH_KIND.XP_ORB]!.color as { srgb: readonly number[] }).srgb;
    expect(orb[0]).toBeCloseTo(srgbToLinear(srgb[0]!), 8);
  });
});

describe("shape geometry — 09 §11.3 unit box, +Z forward", () => {
  const box = (geometry: BufferGeometry): Box3 => {
    geometry.computeBoundingBox();
    return geometry.boundingBox!.clone();
  };

  it("fits every shape inside the unit box [−0.5, 0.5]³, so a visual's extent is its spec size", () => {
    for (const shape of Object.keys(SHAPE_BUILDERS) as ShapeKey[]) {
      const b = box(buildShape(shape));
      for (const axis of ["x", "y", "z"] as const) {
        expect(b.min[axis], `${shape}.${axis}`).toBeGreaterThanOrEqual(-0.5 - 1e-6);
        expect(b.max[axis], `${shape}.${axis}`).toBeLessThanOrEqual(0.5 + 1e-6);
      }
    }
  });

  it("makes each shape fill the unit height so the registry height is the drawn height", () => {
    for (const shape of Object.keys(SHAPE_BUILDERS) as ShapeKey[]) {
      const b = box(buildShape(shape));
      expect(b.max.y - b.min.y, shape).toBeGreaterThan(0.95);
    }
  });

  it("points the prism's apex along +Z and centres it", () => {
    const b = box(buildShape("prism"));
    expect(b.min.x).toBeCloseTo(-0.5, 5);
    expect(b.max.x).toBeCloseTo(0.5, 5);
    expect(b.min.z).toBeCloseTo(-0.5, 5);
    expect(b.max.z).toBeCloseTo(0.5, 5);
    const pos = buildShape("prism").getAttribute("position");
    let apexAtFront = false;
    for (let i = 0; i < pos.count; i += 1) {
      if (Math.abs(pos.getX(i)) < 1e-6 && Math.abs(pos.getZ(i) - 0.5) < 1e-5) apexAtFront = true;
    }
    expect(apexAtFront).toBe(true);
  });
});

describe("visual size is at least the collision shape — 09 §3.4, R-2.7, R-9.2", () => {
  const stat = (id: string) => ARCHETYPE_STATS.get(id as EnemyDefId)!.capsule;

  it("covers every basic-class archetype's R-11.2 capsule", () => {
    const basic = VISUALS[MESH_KIND.ENEMY_BASIC]!;
    for (const id of ["basic_crawler", "fast_skitter", "ranged_spitter", "explosive_bloom"]) {
      expect(basic.halfX, id).toBeGreaterThanOrEqual(stat(id).radius);
      expect(basic.halfZ, id).toBeGreaterThanOrEqual(stat(id).radius);
      expect(basic.height, id).toBeGreaterThanOrEqual(stat(id).height);
    }
  });

  it("covers the tank archetype's capsule in the elite/tank kind", () => {
    const elite = VISUALS[MESH_KIND.ENEMY_ELITE]!;
    expect(elite.halfX).toBeGreaterThanOrEqual(stat("tank_bulwark").radius);
    expect(elite.height).toBeGreaterThanOrEqual(stat("tank_bulwark").height);
  });

  it("covers the player capsule (R-2.7: radius 0.4, height 1.7), the projectile probe (0.15) and orb radius (0.15)", () => {
    const player = VISUALS[MESH_KIND.PLAYER]!;
    expect(player.halfX).toBeGreaterThanOrEqual(0.4);
    expect(player.height).toBeGreaterThanOrEqual(1.7);
    expect(VISUALS[MESH_KIND.UNSPECIFIED_OR_PROJECTILE]!.halfX).toBeGreaterThanOrEqual(0.15);
    expect(VISUALS[MESH_KIND.XP_ORB]!.halfX).toBeGreaterThanOrEqual(0.15);
  });
});

describe("tint palette — 09 §10.3", () => {
  it("converts sRGB to linear light (IEC 61966-2-1 reference points)", () => {
    expect(srgbToLinear(0)).toBe(0);
    expect(srgbToLinear(1)).toBeCloseTo(1, 6);
    expect(srgbToLinear(0.5)).toBeCloseTo(0.2140411, 6);
    expect(srgbToLinear(0.04)).toBeCloseTo(0.04 / 12.92, 8);
  });

  it("holds every lane in linear light, darker than its sRGB source", () => {
    expect(TINT_PALETTE_LINEAR).toHaveLength(TINT_COUNT * 3);
    for (let lane = 0; lane < TINT_COUNT; lane += 1) {
      for (let c = 0; c < 3; c += 1) {
        const srgb = TINT_PALETTE_SRGB[lane]![c]!;
        expect(TINT_PALETTE_LINEAR[lane * 3 + c]).toBeCloseTo(srgbToLinear(srgb), 6);
        expect(TINT_PALETTE_LINEAR[lane * 3 + c]!).toBeLessThan(srgb);
      }
    }
  });

  it("wraps a lane past the table and sends a non-finite lane to the unassigned grey", () => {
    expect(tintIndex(0)).toBe(0);
    expect(tintIndex(TINT_COUNT)).toBe(0);
    expect(tintIndex(TINT_COUNT + 2)).toBe(2);
    expect(tintIndex(-1)).toBe(TINT_COUNT - 1);
    expect(tintIndex(Number.NaN)).toBe(0);
  });

  it("writes one lane's linear colour at the offset it is given", () => {
    const out = new Float32Array(6);
    writeTintColor(out, 3, 2);
    expect(Array.from(out.slice(0, 3))).toEqual([0, 0, 0]);
    expect(out[3]).toBeCloseTo(TINT_PALETTE_LINEAR[6]!, 6);
    expect(out[5]).toBeCloseTo(TINT_PALETTE_LINEAR[8]!, 6);
  });

  it("keeps the lanes distinct so tints read apart", () => {
    const seen = new Set<string>();
    for (const rgb of TINT_PALETTE_SRGB) seen.add(rgb.join(","));
    expect(seen.size).toBe(TINT_COUNT);
  });
});
