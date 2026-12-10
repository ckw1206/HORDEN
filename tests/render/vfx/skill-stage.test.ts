// R-25.7: the layered normal skills keep their draw-call cap, are pooled (a cast, hit or projectile writes
// into pre-built instanced layers and allocates nothing), route their projectile bodies off the primitive
// layers, draw footprints read from the ability record, and write finite shader values (R-29.13).
import { describe, expect, it } from "vitest";
import type { Mesh, InstancedBufferGeometry, ShaderMaterial } from "three";
import { flameNova, glacialBloom, infernoMaelstrom, voltaicArc } from "@/content/abilities";
import {
  SKILL_BUILDERS,
  SKILL_FX_DEFS,
  SKILL_FX_LAYERS_MAX,
  VFX_SETS,
  VFX_SKILL_DRAW_CALLS_MAX,
  createAttachedBodies,
  createSkillStage,
  createUltShared,
  skillFxIndex,
} from "@/render/effects";

function built() {
  const stage = createSkillStage(createUltShared(0.1, 400), false);
  stage.build();
  return stage;
}

function meshes(stage: ReturnType<typeof built>): Mesh[] {
  const out: Mesh[] = [];
  stage.root.traverse((o) => {
    if ((o as Mesh).isMesh === true) out.push(o as Mesh);
  });
  return out;
}

function ofSkill(stage: ReturnType<typeof built>, skillId: string): Mesh[] {
  return meshes(stage).filter((m) =>
    (m.material as ShaderMaterial).name.startsWith(`skill.${skillId}.`),
  );
}

describe("layered normal skills — R-25.7", () => {
  it("R-25.7: the data and builders match one to one, each inside its layer cap and a known set", () => {
    for (const def of SKILL_FX_DEFS) {
      expect(SKILL_BUILDERS.filter((b) => b.skillId === def.skillId)).toHaveLength(1);
      expect(def.drawCalls).toBeLessThanOrEqual(SKILL_FX_LAYERS_MAX);
      expect(def.cue === true || VFX_SETS.some((s) => s.skillId === def.skillId)).toBe(true);
    }
    expect(skillFxIndex("swiftshot")).toBe(-1);
    expect(skillFxIndex("ember_mote")).toBeGreaterThanOrEqual(0);
  });

  it("R-25.7: every skill builds no more layers than its record, and all idle layers draw nothing", () => {
    const stage = built();
    for (const def of SKILL_FX_DEFS) {
      const n = ofSkill(stage, def.skillId).length;
      expect(n).toBeGreaterThan(1);
      expect(n).toBeLessThanOrEqual(def.drawCalls);
    }
    stage.update(1, createAttachedBodies(8), 0, 0, 0, false);
    expect(stage.drawCalls).toBe(0);
    stage.dispose();
  });

  it("R-25.7: a projectile body routes into its layers and leaves the other bodies for the primitive layers", () => {
    const stage = built();
    const bodies = createAttachedBodies(16);
    const mine = VFX_SETS.findIndex((s) => s.skillId === "ember_mote");
    const other = VFX_SETS.findIndex((s) => s.skillId === "swiftshot");
    bodies.add(mine, 1, 1, 2, 0.5);
    bodies.add(other, 3, 1, 4, 0.1);
    bodies.add(mine, 5, 1, 6, 0.2);
    stage.update(0.1, bodies, 0, 0, 0, false);
    expect(bodies.count).toBe(1);
    expect(bodies.setIdx[0]).toBe(other);
    expect(bodies.x[0]).toBe(3);
    expect(stage.drawCalls).toBeGreaterThanOrEqual(2);
    // The skill's own bodies past its cap stay for the generic layers.
    const many = createAttachedBodies(32);
    for (let i = 0; i < 20; i += 1) many.add(mine, i, 1, 0, 0);
    stage.update(0.2, many, 0, 0, 0, false);
    expect(many.count).toBe(20 - SKILL_FX_DEFS[skillFxIndex("ember_mote")]!.bodiesMax);
    // Path wisps and sparks outlive the body; after their lifetime nothing draws.
    stage.update(5, createAttachedBodies(4), 0, 0, 0, false);
    expect(stage.drawCalls).toBe(0);
    stage.dispose();
  });

  it("R-25.7: a hit stays within the cap and ends clean; casting never allocates a mesh", () => {
    const stage = built();
    const before = meshes(stage).length;
    const empty = createAttachedBodies(4);
    let t = 0;
    let peak = 0;
    for (const def of SKILL_FX_DEFS) {
      stage.cast(def.skillId, 0, 0, 0, 0, 3, 3, true);
      for (let i = 0; i < 40; i += 1) stage.impact(def.skillId, i * 0.3, 0, 4, 0);
      t += 0.016;
      stage.update(t, empty, 0, 0, 0, false);
      peak = Math.max(peak, stage.drawCalls);
    }
    expect(peak).toBeGreaterThan(8);
    expect(peak).toBeLessThanOrEqual(VFX_SKILL_DRAW_CALLS_MAX);
    expect(meshes(stage)).toHaveLength(before);
    stage.update(t + 20, empty, 0, 0, 0, false);
    expect(stage.drawCalls).toBe(0);
    stage.dispose();
    expect(stage.ready).toBe(false);
  });

  it("R-5.13: the nova's drawn radius and the maelstrom's reach ring are the records' radius", () => {
    const stage = built();
    stage.cast("flame_nova", 0, 0, 0, 0, 0, 0, false);
    const wall = ofSkill(stage, "flame_nova").find(
      (m) => (m.geometry as InstancedBufferGeometry).getAttribute("aA").getW(0) === 0,
    )!;
    const a = (wall.geometry as InstancedBufferGeometry).getAttribute("aA");
    const radii: number[] = [];
    for (let i = 0; i < a.count; i += 1) radii.push(a.getZ(i));
    expect(radii).toContain(flameNova.radiusM);
    stage.cast("inferno_maelstrom", 0, 0, 0, 0, 0, 0, false);
    stage.update(0.1, createAttachedBodies(4), 0, 0, 0, false);
    const ring = ofSkill(stage, "inferno_maelstrom").find(
      (m) => (m.material as ShaderMaterial).uniforms.uExt?.value.y > 1e4,
    )!;
    const r = (ring.geometry as InstancedBufferGeometry).getAttribute("aA");
    expect(r.getZ(0)).toBe(infernoMaelstrom.radiusM);
    stage.dispose();
  });

  it("R-5.19: the flame wall and ring reach the radius on the tick the record's first wave lands", () => {
    expect(flameNova.impactDelayS).toBeGreaterThan(0);
    const stage = built();
    const travel = `/${flameNova.impactDelayS!.toFixed(2)}`;
    const mats = ofSkill(stage, "flame_nova").map((m) => m.material as ShaderMaterial);
    const timed = mats.filter(
      (m) => m.vertexShader.includes(travel) || m.fragmentShader.includes(travel),
    );
    expect(timed.length).toBeGreaterThanOrEqual(2);
    stage.dispose();
  });

  it("R-5.13: glacial bloom draws its zone at the record's radius", () => {
    const stage = built();
    stage.cast("glacial_bloom", 0, 0, 0, 0, 0, 0, false);
    const radii: number[] = [];
    for (const m of ofSkill(stage, "glacial_bloom")) {
      const a = (m.geometry as InstancedBufferGeometry).getAttribute("aA");
      for (let i = 0; i < a.count; i += 1) radii.push(a.getZ(i));
    }
    expect(radii).toContain(glacialBloom.radiusM);
    stage.dispose();
  });

  it("R-5.7: voltaic arc draws no arc longer than the record range, and a chain hop is drawn between the two struck bodies", () => {
    const stage = built();
    stage.impact("voltaic_arc", 0, 0, 0, 0);
    stage.impact("voltaic_arc", voltaicArc.chainRangeM - 0.2, 0, 0, 0);
    stage.update(0.01, createAttachedBodies(4), 0, 0, 0, false);
    const bolt = ofSkill(stage, "voltaic_arc")[0]!;
    const geo = bolt.geometry as InstancedBufferGeometry;
    const o = geo.getAttribute("aO");
    const a = geo.getAttribute("aA");
    const lengths: number[] = [];
    for (let i = 0; i < o.count; i += 1) {
      if (o.getW(i) < 0) continue;
      lengths.push(Math.hypot(a.getX(i) - o.getX(i), a.getY(i) - o.getY(i), a.getZ(i) - o.getZ(i)));
    }
    expect(lengths.length).toBeGreaterThanOrEqual(2);
    for (const l of lengths) expect(l).toBeLessThanOrEqual(voltaicArc.range);
    expect(lengths.some((l) => Math.abs(l - (voltaicArc.chainRangeM - 0.2)) < 1e-3)).toBe(true);
    stage.dispose();
  });

  it("R-29.13: every pow() base in the skill shaders is clamped at 0, and no normalize() takes a bare vector", () => {
    const stage = built();
    for (const m of meshes(stage)) {
      const mat = m.material as ShaderMaterial;
      for (const src of [mat.vertexShader, mat.fragmentShader]) {
        for (let at = src.indexOf("pow("); at >= 0; at = src.indexOf("pow(", at + 4)) {
          expect(
            /^(max|clamp)\(/.test(src.slice(at + 4).trim()),
            `${mat.name}: ${src.slice(at, at + 40)}`,
          ).toBe(true);
        }
        for (let at = src.indexOf("normalize("); at >= 0; at = src.indexOf("normalize(", at + 4)) {
          const call = src.slice(at, at + 90);
          expect(/1e-4|vec3\(0\.|toCam/.test(call), `${mat.name}: ${call}`).toBe(true);
        }
      }
    }
    stage.dispose();
  });
});
