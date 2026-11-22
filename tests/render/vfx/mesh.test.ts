// R-25.2, R-25.5, R-25.9: the mounted effect meshes carry each element's colour into the
// instance buffer (a white default fails), blend as designed and stay within the draw-call budget.
import { describe, expect, it } from "vitest";
import { ShaderMaterial } from "three";
import { createWispPool } from "@/render/feedback";
import {
  POOL_SKILL_VFX_CAPACITY,
  PHASE_TRAVEL,
  VFX_COLOURS,
  VFX_COLOUR_TOKENS,
  VFX_PRIMS,
  VFX_LAYERS_MAX,
  VFX_PARTS_MAX,
  VFX_PRIM_INSTANCES_PER_EFFECT_MAX,
  VFX_PRIM_KINDS,
  VFX_ULT_CAST_MAX_S,
  VFX_ULT_IMPACT_MAX_S,
  VFX_ULT_LINGER_MAX_S,
  VFX_ULT_PARTS_MAX,
  FX_FLOATS,
  MATRIX_FLOATS,
  RGB_FLOATS,
  layoutEffects,
  VFX_SKILL_DRAW_CALLS_MAX,
  createEffectMesh,
  SET_ATTACHED,
  createAttachedBodies,
  createEffectPool,
  playCast,
  vfxSetIndex,
} from "@/render/effects";

const hex = (v: number): number[] =>
  [(v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff].map((c) => c / 255);

function drawSkill(skillId: string) {
  const pool = createEffectPool();
  const mesh = createEffectMesh(pool.capacity);
  playCast(pool, skillId, 0, 0, 0, 3, 0, 0);
  pool.update(0.08);
  // R-32.2: a projectile skill's body is drawn on the projectile, not flown from the origin.
  const bodies = createAttachedBodies(4);
  const set = vfxSetIndex(skillId);
  if (SET_ATTACHED[set] === 1) bodies.add(set, 0, 1, 3, 0);
  mesh.update(pool, false, createWispPool(), { x: 0, y: 0, z: 0 }, bodies, 0.5);
  return { pool, mesh };
}

describe("effect meshes", () => {
  it("R-25.10: the look constants match the rulebook", () => {
    expect([
      VFX_PARTS_MAX,
      VFX_LAYERS_MAX,
      VFX_PRIM_INSTANCES_PER_EFFECT_MAX,
      VFX_PRIM_KINDS,
    ]).toEqual([8, 4, 16, 14]);
  });

  it("R-25.13: the ultimate constants match the rulebook", () => {
    expect([
      VFX_ULT_CAST_MAX_S,
      VFX_ULT_IMPACT_MAX_S,
      VFX_ULT_LINGER_MAX_S,
      VFX_ULT_PARTS_MAX,
    ]).toEqual([0.5, 0.6, 1.4, 16]);
  });

  it("R-25.2: a fire skill's instance colours are fire's, not the default white", () => {
    const { mesh } = drawSkill("cinder_bolt");
    const comet = mesh.root.children[VFX_PRIMS.indexOf("comet")] as import("three").InstancedMesh;
    expect(comet.count).toBeGreaterThan(0);
    const c = comet.instanceColor!.array;
    expect([c[0], c[1], c[2]]).not.toEqual([1, 1, 1]);
    const want = hex(VFX_COLOURS.fire.primary);
    expect(c[0]).toBeCloseTo(want[0]!, 5);
    expect(c[2]).toBeCloseTo(want[2]!, 5);
    expect(c[0]!).toBeGreaterThan(c[2]! * 2);
  });

  it("each element's skill reaches its own colour in the buffer", () => {
    const cases: [string, VfxColourTokenName][] = [
      ["frost_shard", "water"],
      ["creeping_blight", "poison"],
      ["voltaic_arc", "lightning"],
      ["umbral_darts", "shadow"],
      ["stone_eruption", "earth"],
    ];
    for (const [skill, token] of cases) {
      const { mesh } = drawSkill(skill);
      const want = hex(VFX_COLOURS[token].primary);
      let found = false;
      for (const child of mesh.root.children) {
        const m = child as import("three").InstancedMesh;
        for (let i = 0; i < m.count; i += 1) {
          const c = m.instanceColor!.array;
          if (want.every((w, k) => Math.abs(c[i * 3 + k]! - w) < 1e-6)) found = true;
        }
      }
      expect(found, `${skill} draws ${token}`).toBe(true);
    }
  });

  it("R-25.9: one premultiplied shader material per primitive, within the draw-call budget", () => {
    expect(VFX_PRIMS.length).toBe(VFX_PRIM_KINDS);
    expect(VFX_PRIM_KINDS).toBeLessThanOrEqual(VFX_SKILL_DRAW_CALLS_MAX);
    const { mesh } = drawSkill("flame_nova");
    expect(mesh.root.children.length).toBe(VFX_PRIMS.length);
    for (const child of mesh.root.children) {
      const mat = (child as import("three").Mesh).material as ShaderMaterial;
      expect(mat).toBeInstanceOf(ShaderMaterial);
      expect(mat.transparent).toBe(true);
      expect(mat.depthWrite).toBe(false);
    }
    expect(mesh.drawCalls).toBeGreaterThan(1);
    expect(mesh.drawCalls).toBeLessThanOrEqual(VFX_SKILL_DRAW_CALLS_MAX);
  });

  it("a full pool uploads every part it lays out, and never more than a primitive holds", () => {
    const pool = createEffectPool();
    const mesh = createEffectMesh(pool.capacity);
    for (let i = 0; i < POOL_SKILL_VFX_CAPACITY; i += 1)
      pool.spawn(i % 30, i % 33, i % 9, PHASE_TRAVEL, 1, 0, 0, 0, 2, 0, 0, 1, -1, false);
    mesh.update(pool, false, createWispPool(), { x: 0, y: 0, z: 0 });
    for (const child of mesh.root.children) {
      const m = child as import("three").InstancedMesh;
      expect(m.count).toBeLessThanOrEqual(m.instanceMatrix.count);
      expect(m.visible).toBe(m.count > 0);
    }
    const expected = new Int32Array(VFX_PRIMS.length);
    const per = pool.capacity * VFX_PRIM_INSTANCES_PER_EFFECT_MAX;
    layoutEffects(
      pool,
      VFX_PRIMS.map(() => new Float32Array(per * MATRIX_FLOATS)),
      VFX_PRIMS.map(() => new Float32Array(per * RGB_FLOATS)),
      VFX_PRIMS.map(() => new Float32Array(per * FX_FLOATS)),
      expected,
      false,
    );
    expect(expected.reduce((a, n) => a + n, 0)).toBeGreaterThan(100);
    mesh.root.children.forEach((c, p) =>
      expect((c as import("three").InstancedMesh).count).toBe(expected[p]),
    );
    expect(VFX_COLOUR_TOKENS.length).toBe(9);
  });
});

type VfxColourTokenName = (typeof VFX_COLOUR_TOKENS)[number];
