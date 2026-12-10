/**
 * `render/effects/ult-maw` — Verdant Maw, the summon ultimate (`23` §5.4, R-25.14): a plant
 * maw bursting out of cracked ground. L4, three.js.
 *
 * Layers, each one draw call: the seed crack and the creeping vines (one ground quad), the maw (the
 * two built jaw halves merged, bite in the vertex shader), the thorns (the built mesh, instanced), the pollen
 * ring (ground SDF), the mist puff (baked flipbook) and the spores (instanced billboards). The
 * jaw and thorns read the Earth ramp, everything else the Poison ramp. The group sits where the
 * guardian appears; one short green light flashes as the maw bursts out.
 */

import {
  DoubleSide,
  Float32BufferAttribute,
  PlaneGeometry,
  Vector3,
  type BufferGeometry,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { VFX_LOW_PARTICLE_FRAC } from "./constants";
import { FLIP } from "./layer";
import { createUltLayers, ground, instanced } from "./ult-build";
import { ultEndS, ultImpactAtS } from "./ult-data";
import type { UltBuilder, UltCast, UltFx, UltFxEnv, UltPost } from "./ult-fx";
import { rampOf, ultMaterial } from "./ult-material";
import { EMBERS } from "./ult-meteor-glsl";
import { GROUND, JAW, MIST, POLLEN, SOIL, THORNS } from "./ult-maw-glsl";

const THORN_COUNT = 14;
const SPORE_COUNT = 90;
const SOIL_COUNT = 30;
/** The jaw halves are authored about 3 m across; this scales them to the guardian's footprint. */
const JAW_SCALE = 1;
/** The whole maw rears up toward the sky by this much so the gameplay camera sees into the open mouth. */
const JAW_TILT_RAD = 0.5;
/** The most the maw turns from facing the camera toward the cast heading, radians. */
const JAW_AIM_BIAS_RAD = 0.3;
/** Metres the rested maw sits below its authored height, so the tilted lower jaw stays planted. */
const JAW_RISE_M = -0.5;

/** The spores are the ember billboards, slower and tighter: pollen drifting up, not sparks flung out. */
const SPORES_VERTEX = EMBERS.vertex
  .replace("spd=3.+r.y*13.", "spd=.8+r.y*3.2")
  .replace(".22*", ".16*");

export const mawBuilder: UltBuilder = {
  skillId: "verdant_maw",
  build(env: UltFxEnv): UltFx {
    const { def, shared, ramp, assets, light } = env;
    const impactAt = ultImpactAtS(def);
    const endS = ultEndS(def);
    const { activeS, lingerS } = def.timeline;
    const keep = env.lowTier ? VFX_LOW_PARTICLE_FRAC : 1;
    const layers = createUltLayers();
    const T = { uT: { value: 0 }, uAge: { value: -1 } };
    // uRadius is the sim hitbox (UltDef.radiusM, R-5.13): the seed, vines, thorns and pollen ring stop there.
    const phase = {
      uActive: { value: activeS },
      uLinger: { value: lingerS },
      uRadius: { value: def.radiusM },
    };

    const groundMat = ultMaterial(
      shared,
      ramp,
      "ult.maw_ground",
      { uT: T.uT, uAge: T.uAge, uImpactAt: { value: impactAt }, ...phase },
      GROUND.vertex,
      GROUND.fragment,
      { additive: false, side: DoubleSide },
    );
    const groundLayer = layers.add(ground(14, 0.04), groundMat, 1, true);

    // The two jaw files (closed pose, hinged at the back, +z the mouth's direction) merge into one mesh,
    // one draw call; `aHalf` tells the shader which half it moves.
    const half = (src: BufferGeometry, which: number): BufferGeometry => {
      const g = src.clone();
      const count = g.getAttribute("position").count;
      g.setAttribute("aHalf", new Float32BufferAttribute(new Float32Array(count).fill(which), 1));
      return g;
    };
    const halves = [half(assets.models.maw_jaw_lower!, 0), half(assets.models.maw_jaw_upper!, 1)];
    const jawGeo = mergeGeometries(halves, false);
    for (const g of halves) g.dispose();
    if (jawGeo === null) throw new Error("render/effects/ult-maw: the jaw halves do not merge");
    const jawMat = ultMaterial(
      shared,
      rampOf("earth"),
      "ult.maw_jaw",
      {
        uAge: T.uAge,
        ...phase,
        uScale: { value: JAW_SCALE },
        uTilt: { value: JAW_TILT_RAD },
        uRise: { value: JAW_RISE_M },
      },
      JAW.vertex,
      JAW.fragment,
      {
        additive: false,
        depthWrite: true,
        transparent: false,
        vertexColors: true,
        side: DoubleSide,
      },
    );
    const jaws = layers.add(jawGeo, jawMat, 3, true);

    const thornGeo = assets.models.maw_thorn!.clone().rotateX(Math.PI / 2);
    const thornMat = ultMaterial(
      shared,
      ramp,
      "ult.maw_thorns",
      { uAge: T.uAge, ...phase },
      THORNS.vertex,
      THORNS.fragment,
      { additive: false, depthWrite: true, transparent: false, side: DoubleSide },
    );
    const thorns = layers.add(instanced(thornGeo, THORN_COUNT, 0x7a0b), thornMat, 3, true);
    thornGeo.dispose();

    const pollenMat = ultMaterial(
      shared,
      ramp,
      "ult.maw_pollen",
      { uAge: T.uAge, uActive: phase.uActive, uRadius: phase.uRadius },
      POLLEN.vertex,
      POLLEN.fragment,
      { premultiplied: true, side: DoubleSide },
    );
    const pollen = layers.add(ground(14, 0.06), pollenMat, 2, true);

    const mistMat = ultMaterial(
      shared,
      ramp,
      "ult.maw_mist",
      { uAge: T.uAge, uActive: phase.uActive, uRow: { value: FLIP.smoke / 8 } },
      MIST.vertex,
      MIST.fragment,
      { additive: false },
    );
    const mist = layers.add(new PlaneGeometry(1, 1), mistMat, 4, true);

    const sporeMat = ultMaterial(
      shared,
      ramp,
      "ult.maw_spores",
      { uAge: T.uAge },
      SPORES_VERTEX,
      EMBERS.fragment,
    );
    const spores = layers.add(
      instanced(new PlaneGeometry(1, 1), Math.max(1, Math.round(SPORE_COUNT * keep)), 0x5b07),
      sporeMat,
      5,
      true,
    );

    const soilMat = ultMaterial(
      shared,
      ramp,
      "ult.maw_soil",
      { uAge: T.uAge },
      SOIL.vertex,
      SOIL.fragment,
      { additive: false, depthWrite: true, transparent: false },
    );
    const soil = layers.add(
      instanced(assets.chunk, Math.max(1, Math.round(SOIL_COUNT * keep)), 0x50d1),
      soilMat,
      2,
      false,
    );

    const post: UltPost = {
      centre: new Vector3(),
      shockRadiusM: -1,
      shockWidthM: 2,
      shockAmt: 0,
      hazeRadiusM: 3,
      hazeAmt: 0,
      dim: 0,
    };
    let drawCalls = 0;

    const fx: UltFx = {
      group: layers.group,
      light,
      post,
      get drawCalls(): number {
        return drawCalls;
      },
      start(cast: UltCast): void {
        layers.group.position.set(cast.x, cast.y, cast.z);
        // The mouth looks toward the camera (the high gameplay view must see into it; from the back it is
        // two bark domes), turned up to JAW_AIM_BIAS_RAD toward the cast heading.
        const toCamera = Math.atan2(-cast.fromX, -cast.fromZ);
        const toAim = Math.atan2(cast.aimX, cast.aimZ) - toCamera;
        const wrapped = Math.atan2(Math.sin(toAim), Math.cos(toAim));
        layers.group.rotation.y =
          toCamera + Math.max(-JAW_AIM_BIAS_RAD, Math.min(JAW_AIM_BIAS_RAD, wrapped));
        post.centre.set(cast.x, cast.y + 0.5, cast.z);
        light.color.setHex(0x8aff4a);
        light.position.set(cast.x, cast.y + 2.5, cast.z);
        layers.group.visible = true;
      },
      update(t: number, reduced: boolean): void {
        if (t >= endS || t < 0) {
          fx.hide();
          return;
        }
        layers.group.visible = true;
        const age = t - impactAt;
        T.uT.value = t;
        T.uAge.value = age;
        const after = age >= 0;
        const alive = age < lingerS;
        groundLayer.visible = true;
        const standing = age > -0.12 && alive;
        jaws.visible = standing;
        soil.visible = after && age < 1.5;
        thorns.visible = after && alive;
        pollen.visible = after && age < activeS;
        mist.visible = after && age < activeS;
        spores.visible = after;
        light.intensity = after ? 35 * Math.exp(-age * 5) : 0;
        post.shockRadiusM = after && !reduced && age < 0.5 ? age * 12 : -1;
        post.shockAmt = after && !reduced ? 0.03 * Math.exp(-age * 5) : 0;
        drawCalls = layers.count();
      },
      hide(): void {
        layers.hide();
        light.intensity = 0;
        post.shockRadiusM = -1;
        post.shockAmt = 0;
        post.hazeAmt = 0;
        post.dim = 0;
        drawCalls = 0;
      },
      precompile(renderer, camera, scene): void {
        layers.precompile(renderer, camera, scene, 0.2, T.uAge);
      },
      dispose(): void {
        layers.dispose();
      },
    };
    return fx;
  },
};
