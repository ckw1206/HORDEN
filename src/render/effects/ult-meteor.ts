/**
 * `render/effects/ult-meteor` — Pyre Cataclysm, the Mage's ultimate (`23` §5.1, R-25.14): a meteor
 * from the sky. L4, three.js.
 *
 * Layers, each one draw call: the rock (core), its wake and the pillar (flow shells), the impact
 * flash, the baked-flipbook fireball, the rune, the shock ring and the scorch (ground SDF
 * decals), the debris and the embers (instanced, ballistic in the vertex shader). Ten draw calls,
 * one pooled point light. The group sits on the impact point; every layer is posed in its frame.
 */

import {
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  PointLight,
  Quaternion,
  Scene,
  SphereGeometry,
  Vector3,
  DoubleSide,
  type Camera,
  type ShaderMaterial,
  type WebGLRenderer,
} from "three";
import { VFX_LOW_PARTICLE_FRAC, VFX_REDUCED_FLASH_MULT } from "./constants";
import { FLIP } from "./layer";
import { ultEndS, ultImpactAtS } from "./ult-data";
import type { UltBuilder, UltCast, UltFx, UltFxEnv, UltPost } from "./ult-fx";
import {
  DEBRIS,
  EMBERS,
  FIREBALL,
  FLASH,
  PILLAR,
  ROCK,
  RUNE,
  SCORCH,
  SHOCK,
  SMOKE,
  WAKE,
} from "./ult-meteor-glsl";
import { ultMaterial } from "./ult-material";

const DEBRIS_COUNT = 44;
/** The radius of the rune ring drawn by the rune shader, metres. */
const RUNE_RING_M = 5.5;
const EMBER_COUNT = 420;
/** The rock's radius, metres (the modelled mesh's). */
const ROCK_RADIUS_M = 2.1;
/** Where the fall begins: height over the impact and distance back along the view. */
const FALL_HEIGHT_M = 7;
const FALL_BACK_M = 9;
/** The seconds the fall holds before the impact's hit-stop beat, and the fireball plume's flipbook row. */
const FLIPBOOK_ROW = FLIP.explosion / 8;
const SMOKE_ROW = FLIP.smoke / 8;

const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));
const outExpo = (t: number): number => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
const outCubic = (t: number): number => 1 - Math.pow(1 - t, 3);

/** A deterministic stream, so two casts of the one build draw the same particles. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function instanced(base: BufferGeometry, count: number, seed: number): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  g.index = base.index;
  g.setAttribute("position", base.getAttribute("position"));
  const normal = base.getAttribute("normal");
  if (normal !== undefined) g.setAttribute("normal", normal);
  const uv = base.getAttribute("uv");
  if (uv !== undefined) g.setAttribute("uv", uv);
  const rand = seeded(seed);
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < seeds.length; i += 1) seeds[i] = rand();
  g.setAttribute("aSeed", new InstancedBufferAttribute(seeds, 4));
  g.instanceCount = count;
  return g;
}

export const meteorBuilder: UltBuilder = {
  skillId: "pyre_cataclysm",
  build(env: UltFxEnv): UltFx {
    const { def, shared, ramp, assets } = env;
    const impactAt = ultImpactAtS(def);
    const fallStart = def.timeline.castS;
    const fallS = def.timeline.travelS;
    const endS = ultEndS(def);
    const keep = env.lowTier ? VFX_LOW_PARTICLE_FRAC : 1;

    const group = new Group();
    group.visible = false;
    const materials: ShaderMaterial[] = [];
    const meshes: Mesh[] = [];
    const add = (geo: BufferGeometry, material: ShaderMaterial, order: number): Mesh => {
      const mesh = new Mesh(geo, material);
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      mesh.visible = false;
      group.add(mesh);
      materials.push(material);
      meshes.push(mesh);
      return mesh;
    };
    // The caller owns `assets`: the rock and chunk geometry are shared, not disposed here.
    const own = new Set<BufferGeometry>();
    const addOwn = (geo: BufferGeometry, material: ShaderMaterial, order: number): Mesh => {
      own.add(geo);
      return add(geo, material, order);
    };

    const T = { uT: { value: 0 }, uAge: { value: -1 } };

    // Core: the cratered rock.
    const rockMat = ultMaterial(
      shared,
      ramp,
      "ult.rock",
      { uHeat: { value: 0 } },
      ROCK.vertex,
      ROCK.fragment,
      {
        additive: false,
        depthWrite: true,
        transparent: false,
        vertexColors: true,
      },
    );
    const rock = add(assets.rock, rockMat, 0);

    // Flow shell: the wake, a cone whose axis points along +z.
    const wakeMat = ultMaterial(
      shared,
      ramp,
      "ult.wake",
      { uT: T.uT, uFade: { value: 1 } },
      WAKE.vertex,
      WAKE.fragment,
      { side: DoubleSide, premultiplied: true },
    );
    const wake = addOwn(
      new ConeGeometry(1, 1, 40, 1, true).translate(0, 0.5, 0).rotateX(Math.PI / 2),
      wakeMat,
      3,
    );

    // The baked explosion plume.
    const fireMat = ultMaterial(
      shared,
      ramp,
      "ult.fire",
      { uAge: T.uAge, uRow: { value: FLIPBOOK_ROW } },
      FIREBALL.vertex,
      FIREBALL.fragment,
      { premultiplied: true },
    );
    const fire = addOwn(new PlaneGeometry(1, 1), fireMat, 4);
    // Daylight contrast: dark smoke, normally blended, under the fire.
    const smokeMat = ultMaterial(
      shared,
      ramp,
      "ult.smoke",
      { uAge: T.uAge, uRow: { value: SMOKE_ROW }, uActive: { value: def.timeline.activeS } },
      SMOKE.vertex,
      SMOKE.fragment,
      { additive: false },
    );
    const smoke = addOwn(new PlaneGeometry(1, 1), smokeMat, 2);

    // Flow shell: the pillar; core: the impact flash.
    const pillarMat = ultMaterial(
      shared,
      ramp,
      "ult.pillar",
      { uAge: T.uAge, uR: { value: 1 }, uH: { value: 1 } },
      PILLAR.vertex,
      PILLAR.fragment,
      { side: DoubleSide, premultiplied: true },
    );
    const pillar = addOwn(
      new CylinderGeometry(0.7, 1, 1, 36, 1, true).translate(0, 0.5, 0),
      pillarMat,
      3,
    );
    const flashMat = ultMaterial(
      shared,
      ramp,
      "ult.flash",
      { uAge: T.uAge, uR: { value: 1 }, uH: { value: 1 }, uGain: { value: 1 } },
      FLASH.vertex,
      FLASH.fragment,
      { premultiplied: true },
    );
    const flash = addOwn(new SphereGeometry(1, 32, 20), flashMat, 4);

    // Environment: ground SDF decals.
    const ground = (size: number, y: number): BufferGeometry =>
      new PlaneGeometry(size, size).rotateX(-Math.PI / 2).translate(0, y, 0);
    const runeMat = ultMaterial(
      shared,
      ramp,
      "ult.rune",
      { uT: T.uT, uImpactAt: { value: impactAt } },
      RUNE.vertex,
      RUNE.fragment,
      { side: DoubleSide, premultiplied: true },
    );
    const rune = addOwn(ground(16, 0.05), runeMat, 1);
    // The rune ring is authored at 5.5 m; scale it so the ring marks the damage radius.
    rune.scale.setScalar(def.radiusM / RUNE_RING_M);
    const shockMat = ultMaterial(
      shared,
      ramp,
      "ult.shock",
      { uAge: T.uAge },
      SHOCK.vertex,
      SHOCK.fragment,
      {
        side: DoubleSide,
        premultiplied: true,
      },
    );
    const shock = addOwn(ground(60, 0.06), shockMat, 1);
    const scorchMat = ultMaterial(
      shared,
      ramp,
      "ult.scorch",
      { uAge: T.uAge },
      SCORCH.vertex,
      SCORCH.fragment,
      {
        additive: false,
        side: DoubleSide,
      },
    );
    const scorch = addOwn(ground(22, 0.035), scorchMat, 1);

    // Particles: instanced debris and embers.
    const debrisCount = Math.max(1, Math.round(DEBRIS_COUNT * keep));
    const debrisMat = ultMaterial(
      shared,
      ramp,
      "ult.debris",
      { uAge: T.uAge, uSpeed: { value: 12 }, uSize: { value: 1.5 } },
      DEBRIS.vertex,
      DEBRIS.fragment,
      { additive: false, depthWrite: true, transparent: false },
    );
    const debris = addOwn(instanced(assets.chunk, debrisCount, 0x51ed), debrisMat, 2);
    const emberCount = Math.max(1, Math.round(EMBER_COUNT * keep));
    const activeS = def.timeline.activeS;
    const emberMat = ultMaterial(
      shared,
      ramp,
      "ult.ember",
      { uAge: T.uAge },
      EMBERS.vertex,
      EMBERS.fragment,
    );
    const embers = addOwn(instanced(new PlaneGeometry(1, 1), emberCount, 0xe3be2), emberMat, 5);

    // The one pre-pooled light: parked at intensity 0. The stage keeps it in the scene, outside the
    // group, so hiding the group never changes the scene's light count (a recompile of every lit program).
    const light = new PointLight(0xff6a1f, 0, 30, 2);

    const post: UltPost = {
      centre: new Vector3(),
      shockRadiusM: -1,
      shockWidthM: 3,
      shockAmt: 0,
      hazeRadiusM: 7,
      hazeAmt: 0,
      dim: 0,
    };

    const start = new Vector3();
    const dir = new Vector3();
    const rockPos = new Vector3();
    const landPos = new Vector3(0, ROCK_RADIUS_M, 0);
    const lightPos = new Vector3(0, 3, 0);
    const tail = new Vector3();
    const FORWARD = new Vector3(0, 0, 1);
    const back = new Quaternion();
    let drawCalls = 0;

    const fx: UltFx = {
      group,
      light,
      post,
      get drawCalls(): number {
        return drawCalls;
      },
      start(cast: UltCast): void {
        group.position.set(cast.x, cast.y, cast.z);
        start.set(cast.fromX * FALL_BACK_M, FALL_HEIGHT_M, cast.fromZ * FALL_BACK_M);
        dir.copy(start).negate().normalize();
        back.setFromUnitVectors(FORWARD, tail.copy(dir).negate());
        post.centre.set(cast.x, cast.y + 1.2, cast.z);
        group.visible = true;
      },
      update(t: number, reduced: boolean): void {
        if (t >= endS || t < 0) {
          fx.hide();
          return;
        }
        group.visible = true;
        const age = t - impactAt;
        T.uT.value = t;
        T.uAge.value = age;
        const inFlight = t >= fallStart && t < impactAt;
        const k = clamp01((t - fallStart) / fallS);
        const kk = Math.pow(k, 1.5);
        rockMat.uniforms.uHeat!.value = clamp01(kk * 1.1);
        rock.visible = inFlight;
        wake.visible = inFlight;
        rockPos.lerpVectors(start, landPos, kk);
        rock.position.copy(rockPos);
        rock.rotation.set(t * 1.7, t * 1.1, 0);
        wake.position.copy(rockPos);
        wake.quaternion.copy(back);
        const after = age >= 0;
        // Active: light, shockwave and the burst emitters. Cooling: only the ground cracks and embers.
        const active = after && age < activeS;
        pillar.visible = active;
        flash.visible = active && age < 0.5;
        fire.visible = active;
        smoke.visible = active;
        shock.visible = active;
        debris.visible = active;
        scorch.visible = after;
        embers.visible = after;
        rune.visible = t < impactAt;
        pillarMat.uniforms.uR!.value = 2.2 * outExpo(clamp01(age / 0.5)) + 0.5;
        pillarMat.uniforms.uH!.value = 11 * outCubic(clamp01(age / 0.35));
        flashMat.uniforms.uR!.value = 1 + 3.5 * outExpo(clamp01(age / 0.4));
        flashMat.uniforms.uGain!.value = reduced ? VFX_REDUCED_FLASH_MULT : 1;
        flash.position.set(0, 1.5, 0);
        // Light: warm on the approach, a bright decaying flash at the impact.
        light.position.copy(inFlight ? rockPos : lightPos).add(group.position);
        light.intensity =
          (inFlight ? 20 * kk : 0) +
          (active ? 120 * Math.exp(-age * 1.1) * (1 - clamp01((age - 0.7) / 0.3)) : 0);
        // The shared post pass: one shockwave, a haze column and the sky dim (none under reduced motion).
        post.shockRadiusM = active && !reduced ? age * 18 * (1 - 0.5 * age) : -1;
        post.shockAmt = active && !reduced ? 0.06 * Math.exp(-age * 1.6) : 0;
        post.hazeAmt =
          active && !reduced ? 0.012 * Math.exp(-age * 0.55) * (1 - clamp01((age - 0.6) / 0.4)) : 0;
        post.dim = reduced
          ? 0
          : 0.35 * clamp01((t - 0.15) / 0.4) * (1 - clamp01((t - impactAt - 0.25) / 0.75));
        let calls = 0;
        for (let i = 0; i < meshes.length; i += 1) if (meshes[i]!.visible) calls += 1;
        drawCalls = calls;
      },
      hide(): void {
        group.visible = false;
        for (let i = 0; i < meshes.length; i += 1) meshes[i]!.visible = false;
        light.intensity = 0;
        post.shockRadiusM = -1;
        post.shockAmt = 0;
        post.hazeAmt = 0;
        post.dim = 0;
        drawCalls = 0;
      },
      precompile(renderer: WebGLRenderer, camera: Camera, scene: Scene): void {
        group.visible = true;
        for (let i = 0; i < meshes.length; i += 1) meshes[i]!.visible = true;
        renderer.compile(group, camera, scene);
        // One real draw uploads the geometry buffers and the flipbook now, not on the first impact.
        T.uAge.value = 0.2;
        renderer.render(group, camera);
        fx.hide();
      },
      dispose(): void {
        for (const g of own) g.dispose();
        for (let i = 0; i < materials.length; i += 1) materials[i]!.dispose();
        group.removeFromParent();
        group.clear();
      },
    };
    return fx;
  },
};
