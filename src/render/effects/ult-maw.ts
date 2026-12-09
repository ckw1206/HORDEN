/**
 * `render/effects/ult-maw` — Verdant Maw, the summon ultimate (`23` §5.4, R-25.14): a plant
 * maw bursting out of cracked ground. L4, three.js.
 *
 * Layers, each one draw call: the seed crack and the creeping vines (ground SDF), the maw (the
 * built jaw mesh, bite in the vertex shader), the thorns (the built mesh, instanced), the pollen
 * ring (ground SDF), the mist puff (baked flipbook) and the spores (instanced billboards). The
 * jaw and thorns read the Earth ramp, everything else the Poison ramp. The group sits where the
 * guardian appears; one short green light flashes as the maw bursts out.
 */

import { DoubleSide, PlaneGeometry, Vector3 } from "three";
import { VFX_LOW_PARTICLE_FRAC } from "./constants";
import { FLIP } from "./layer";
import { createUltLayers, ground, instanced } from "./ult-build";
import { ultEndS, ultImpactAtS } from "./ult-data";
import type { UltBuilder, UltCast, UltFx, UltFxEnv, UltPost } from "./ult-fx";
import { rampOf, ultMaterial } from "./ult-material";
import { EMBERS } from "./ult-meteor-glsl";
import { JAW, MIST, POLLEN, SEED, SOIL, THORNS, VINES } from "./ult-maw-glsl";

const THORN_COUNT = 14;
const SPORE_COUNT = 90;
const SOIL_COUNT = 30;
/** The jaw dome is authored 6 m across; this scales it to the guardian's footprint. */
const JAW_SCALE = 0.62;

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

    const seedMat = ultMaterial(
      shared,
      ramp,
      "ult.maw_seed",
      { uT: T.uT, uAge: T.uAge, ...phase },
      SEED.vertex,
      SEED.fragment,
      { additive: false, side: DoubleSide },
    );
    const seed = layers.add(ground(14, 0.04), seedMat, 1, true);
    const vineMat = ultMaterial(
      shared,
      ramp,
      "ult.maw_vines",
      { uT: T.uT, uAge: T.uAge, uImpactAt: { value: impactAt }, ...phase },
      VINES.vertex,
      VINES.fragment,
      { additive: false, side: DoubleSide },
    );
    const vines = layers.add(ground(14, 0.05), vineMat, 1, true);

    // The jaw file is a dome bulging toward -z with its rim ring (and teeth) at z = 0: stood as a bowl
    // (bulge down, rim up) it is the lower jaw; the shader mirrors it for the upper one. Both are
    // hinged at the back and open toward the aim (+z).
    const jawGeo = assets.models.maw_jaw!.clone().rotateX(-Math.PI / 2);
    const jawMaterial = (name: string, upper: number) =>
      ultMaterial(
        shared,
        rampOf("earth"),
        name,
        { uAge: T.uAge, ...phase, uUpper: { value: upper }, uScale: { value: JAW_SCALE } },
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
    const jawLower = layers.add(jawGeo, jawMaterial("ult.maw_jaw_lower", 0), 3, true);
    const jawUpper = layers.add(jawGeo, jawMaterial("ult.maw_jaw_upper", 1), 3, false);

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
        // The mouth opens toward the viewer: against the cast-to-camera direction.
        layers.group.rotation.y = Math.atan2(-cast.fromX, -cast.fromZ);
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
        seed.visible = true;
        vines.visible = true;
        const standing = age > -0.12 && alive;
        jawLower.visible = standing;
        jawUpper.visible = standing;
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
