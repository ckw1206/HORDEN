import { MeshBasicMaterial, MeshToonMaterial, ShaderLib, Vector4, DataTexture } from "three";
import { describe, expect, it } from "vitest";
import { createAnimator, ENEMY_BAKED_CLIPS, type AnimProfile } from "@/render/models";
import {
  ACT_CLIP,
  ACT_FLOATS,
  DEATH_GHOST_S,
  ENEMY_HIT_BLEND_RAMP,
  MATRIX_FLOATS,
  clipTable,
  createBakedOutlineMaterial,
  createBakedToonMaterial,
  createDeathGhosts,
  createGradientMap,
  createInstancePool,
  patchBakedSkinShader,
  TREASURE_GLOW,
} from "@/render/scene";

/**
 * R-27.18, R-27.19: the baked-skin vertex stage, how it is driven by the animator's pose and act
 * rows, and the death ghost that plays the death clip.
 */

const TOON_VERTEX = ShaderLib.toon!.vertexShader;
const BASIC_VERTEX = ShaderLib.basic!.vertexShader;

const clips = {
  idle: { start: 0, frames: 30, loop: true, seconds: 1 },
  move: { start: 30, frames: 30, loop: true, seconds: 1 },
  attack: { start: 60, frames: 26, loop: false, seconds: 0.86 },
  hit: { start: 86, frames: 19, loop: false, seconds: 0.6 },
  death: { start: 105, frames: 24, loop: false, seconds: 0.76 },
};
const texture = new DataTexture(new Float32Array(4), 1, 1);

describe("the baked-skin vertex stage (R-27.18)", () => {
  it("patches the toon and the basic vertex shaders in the three places it needs", () => {
    for (const stock of [TOON_VERTEX, BASIC_VERTEX]) {
      const shader = { vertexShader: stock, uniforms: {} as Record<string, { value: unknown }> };
      patchBakedSkinShader(shader, texture, clipTable({ clips }));
      expect(shader.vertexShader).toContain("hzSkin");
      expect(shader.vertexShader).toContain("texelFetch( uBoneTex");
      expect(shader.vertexShader).toContain(
        "transformed = ( hzM * vec4( transformed, 1.0 ) ).xyz;",
      );
      expect(shader.vertexShader).toContain("objectNormal = hzN * objectNormal;");
      expect(shader.uniforms.uBoneTex!.value).toBe(texture);
      // The hit blend ramp in the shader is the rule's constant, not a copy.
      expect(shader.vertexShader).toContain(`/ ${ENEMY_HIT_BLEND_RAMP.toFixed(3)}`);
      expect(stock).not.toContain("hzSkin");
    }
  });

  it("the clip table holds one row per baked clip: start, frames, loop flag, in the shader's order", () => {
    const table = clipTable({ clips });
    expect(table).toHaveLength(ENEMY_BAKED_CLIPS.length);
    expect(table[1]).toEqual(new Vector4(30, 30, 1, 0));
    expect(table[ACT_CLIP.attack]).toEqual(new Vector4(60, 26, 0, 0));
    expect(table[ACT_CLIP.death]).toEqual(new Vector4(105, 24, 0, 0));
    expect(ENEMY_BAKED_CLIPS[ACT_CLIP.attack]).toBe("attack");
    expect(ENEMY_BAKED_CLIPS[ACT_CLIP.death]).toBe("death");
    expect(ENEMY_BAKED_CLIPS[3]).toBe("hit");
  });

  it("builds a vertex-coloured toon body and a back-face outline with their own program keys", () => {
    const body = createBakedToonMaterial(createGradientMap(), { boneTexture: texture, clips });
    const hull = createBakedOutlineMaterial({ boneTexture: texture, clips });
    expect(body).toBeInstanceOf(MeshToonMaterial);
    expect(body.vertexColors).toBe(true);
    expect(hull).toBeInstanceOf(MeshBasicMaterial);
    expect(body.customProgramCacheKey!()).toBe("horden-toon-baked-skin");
    expect(hull.customProgramCacheKey!()).toBe("horden-outline-baked-skin");
    const shader = {
      vertexShader: TOON_VERTEX,
      fragmentShader: ShaderLib.toon!.fragmentShader,
      uniforms: {} as Record<string, { value: unknown }>,
    };
    body.onBeforeCompile!(shader as never, undefined as never);
    expect(shader.vertexShader).toContain("hzSkin");
    expect(shader.fragmentShader).toContain("uRimStrength");
    expect(shader.fragmentShader).not.toContain("uGlowColor");
  });

  it("adds a golden emissive shine under its own program key when given a glow", () => {
    const body = createBakedToonMaterial(
      createGradientMap(),
      { boneTexture: texture, clips },
      TREASURE_GLOW,
    );
    expect(body.customProgramCacheKey!()).toBe("horden-toon-baked-skin-glow");
    const shader = {
      vertexShader: TOON_VERTEX,
      fragmentShader: ShaderLib.toon!.fragmentShader,
      uniforms: {} as Record<string, { value: unknown }>,
    };
    body.onBeforeCompile!(shader as never, undefined as never);
    expect(shader.fragmentShader).toContain("uGlowColor");
    expect(shader.uniforms.uGlowEdge!.value).toBe(TREASURE_GLOW.edge);
  });
});

describe("the animator hands a lane to its model (R-27.19)", () => {
  const profile: AnimProfile = {
    bobHz: 1.5,
    squash: 1,
    cyclesPerM: 0.5,
    lean: 0,
    waddle: 1,
    heightM: 1.2,
    liftM: 0,
  };
  const FRAME = 1 / 60;

  function row(a: ReturnType<typeof createAnimator>, x: number, handle = 9) {
    const m = new Float32Array(16);
    const c = new Float32Array([1, 1, 1]);
    const poses = new Float32Array(4);
    const acts = new Float32Array(ACT_FLOATS);
    a.apply(m, 0, c, 0, 0, handle, x, 0, 0, 0, poses, 0, acts, 0);
    return { m, poses, acts };
  }

  it("R-27.19: one walk cycle is strideM metres of travel, and the procedural squash, waddle and bob are off", () => {
    const procedural = createAnimator([profile]);
    const baked = createAnimator([profile]);
    baked.setLaneBaked(0, 2, 1);
    const scaleY: number[] = [];
    const bakedY: number[] = [];
    const phases: number[] = [];
    let x = 0;
    for (let i = 0; i < 120; i += 1) {
      procedural.begin(FRAME);
      baked.begin(FRAME);
      x += 3 * FRAME;
      const p = row(procedural, x);
      const b = row(baked, x);
      scaleY.push(p.m[5]!);
      bakedY.push(b.m[5]!);
      phases.push(b.poses[0]!);
    }
    // A lane with no model squashes with the walk; a baked lane stays at its spawn pop's scale.
    expect(Math.max(...scaleY) - Math.min(...scaleY)).toBeGreaterThan(0.01);
    expect(bakedY.slice(60).every((v) => Math.abs(v - bakedY[119]!) < 1e-6)).toBe(true);
    // Travel of one stride (2 m) advances the phase by one cycle (2π): 3 m/s over 2/3 s = 40 frames.
    const turned = (phases[100]! - phases[60]! + 2 * Math.PI * 4) % (2 * Math.PI);
    expect(Math.min(turned, 2 * Math.PI - turned)).toBeLessThan(0.02);
    const half = (phases[80]! - phases[60]! + 2 * Math.PI * 4) % (2 * Math.PI);
    expect(Math.abs(half - Math.PI)).toBeLessThan(0.05);
  });

  it("R-27.19: an attack wind-up writes the attack act scrubbed by its fill, for one frame only", () => {
    const a = createAnimator([profile]);
    a.setLaneBaked(0, 2, 1);
    a.begin(FRAME);
    a.tell(9, 0.4);
    const during = row(a, 0);
    expect(Array.from(during.acts.slice(0, 3))).toEqual([
      ACT_CLIP.attack,
      expect.closeTo(0.4, 5),
      1,
    ]);
    a.begin(FRAME);
    const after = row(a, 0);
    expect(Array.from(after.acts)).toEqual([0, 0, 0, 0]);
  });

  it("R-27.19: setLaneBaked ignores a lane that is not there and a stride or idle rate that is not positive", () => {
    const a = createAnimator([profile]);
    a.setLaneBaked(5, 2, 1);
    a.setLaneBaked(0, 0, 1);
    a.setLaneBaked(0, 2, 0);
    a.begin(FRAME);
    const r = row(a, 0);
    expect(r.m[5]).toBeGreaterThan(0);
  });
});

describe("a death ghost of a baked lane (R-27.19)", () => {
  function fixture() {
    const pools = [createInstancePool(4)];
    const far = [null];
    const pool = pools[0]!;
    const slot = pool.acquire();
    pool.ids[slot] = 7;
    pool.matrices.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 2, 0.5, 3, 1], slot * MATRIX_FLOATS);
    pool.colors.set([0.5, 0.5, 0.5], slot * 3);
    return { pools, far, pool };
  }

  it("plays the death clip over its life and shrinks only at the end, where a recipe lane flattens at once", () => {
    const baked = new Uint8Array([1]);
    const g = createDeathGhosts();
    const { pools, far, pool } = fixture();
    g.spawn(7, 0, pools, far);
    g.step(DEATH_GHOST_S * 0.25);
    pool.releaseAll();
    g.emit(pools, far, baked);
    expect(Array.from(pool.acts.slice(0, 3))).toEqual([ACT_CLIP.death, expect.closeTo(0.25, 5), 1]);
    expect(pool.matrices[0]).toBeCloseTo(1, 5);
    expect(pool.matrices[5]).toBeCloseTo(1, 5);
    g.step(DEATH_GHOST_S * 0.7);
    pool.releaseAll();
    g.emit(pools, far, baked);
    expect(pool.matrices[0]!).toBeLessThan(0.5);
    expect(pool.acts[1]!).toBeCloseTo(0.95, 5);
    // The same ghost in a lane with no model keeps the flatten and writes no act.
    const plain = fixture();
    const h = createDeathGhosts();
    h.spawn(7, 0, plain.pools, plain.far);
    h.step(DEATH_GHOST_S * 0.25);
    plain.pool.releaseAll();
    h.emit(plain.pools, plain.far, new Uint8Array([0]));
    expect(plain.pool.matrices[5]!).toBeLessThan(0.7);
    expect(Array.from(plain.pool.acts.slice(0, 4))).toEqual([0, 0, 0, 0]);
  });
});
