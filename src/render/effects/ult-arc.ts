/**
 * `render/effects/ult-arc` — Sundering Arc, the Warrior's ultimate (`23` §5.3, R-25.14): five
 * crescents tear across the 140 degree cone and split the ground. L4, three.js.
 *
 * Layers, each one draw call: the cone warning (ground SDF), the crescents (the built mesh,
 * instanced), the fissure network (ground SDF), the dust plume (baked flipbook, instanced) and
 * the thrown rock slabs (the built mesh, instanced). One forward shock pulse feeds the shared
 * post pass and one short light flashes at the strike. The group sits on the caster, turned to
 * the aim, so every layer is posed along local +z.
 */

import { DoubleSide, PlaneGeometry, Vector3 } from "three";
import { VFX_LOW_PARTICLE_FRAC } from "./constants";
import { FLIP } from "./layer";
import { ARC_REACH_M, CRESCENT, FISSURE, PLUME, SLABS, WARN } from "./ult-arc-glsl";
import { createUltLayers, ground, instanced } from "./ult-build";
import { ultEndS, ultImpactAtS } from "./ult-data";
import type { UltBuilder, UltCast, UltFx, UltFxEnv, UltPost } from "./ult-fx";
import { ultMaterial } from "./ult-material";

const CRESCENTS = 5;
const PUFFS = 10;
const SLAB_COUNT = 12;

export const arcBuilder: UltBuilder = {
  skillId: "sundering_arc",
  build(env: UltFxEnv): UltFx {
    const { def, shared, ramp, assets, light } = env;
    const impactAt = ultImpactAtS(def);
    const endS = ultEndS(def);
    const { castS, travelS, lingerS } = def.timeline;
    const keep = env.lowTier ? VFX_LOW_PARTICLE_FRAC : 1;
    const layers = createUltLayers();
    const T = { uT: { value: 0 }, uAge: { value: -1 } };

    const warnMat = ultMaterial(
      shared,
      ramp,
      "ult.arc_warn",
      { uT: T.uT, uImpactAt: { value: impactAt } },
      WARN.vertex,
      WARN.fragment,
      { premultiplied: true, side: DoubleSide },
    );
    const warn = layers.add(ground(20, 0.05), warnMat, 1, true);

    const fissureMat = ultMaterial(
      shared,
      ramp,
      "ult.arc_fissure",
      { uAge: T.uAge, uLinger: { value: lingerS } },
      FISSURE.vertex,
      FISSURE.fragment,
      { additive: false, side: DoubleSide },
    );
    const fissure = layers.add(ground(22, 0.04), fissureMat, 1, true);

    const crescentMat = ultMaterial(
      shared,
      ramp,
      "ult.arc_crescent",
      { uT: T.uT, uAge: T.uAge, uCast: { value: castS }, uSweep: { value: travelS } },
      CRESCENT.vertex,
      CRESCENT.fragment,
      { additive: false, side: DoubleSide },
    );
    const crescents = layers.add(
      instanced(assets.models.sundering_crescent!, CRESCENTS, 0xa7c5),
      crescentMat,
      4,
      true,
    );

    const plumeMat = ultMaterial(
      shared,
      ramp,
      "ult.arc_plume",
      { uAge: T.uAge, uLinger: { value: lingerS }, uRow: { value: FLIP.smoke / 8 } },
      PLUME.vertex,
      PLUME.fragment,
      { additive: false },
    );
    const plume = layers.add(instanced(new PlaneGeometry(1, 1), PUFFS, 0xd057), plumeMat, 3, true);

    const slabMat = ultMaterial(
      shared,
      ramp,
      "ult.arc_slabs",
      { uAge: T.uAge },
      SLABS.vertex,
      SLABS.fragment,
      { additive: false, depthWrite: true, transparent: false },
    );
    const slabs = layers.add(
      instanced(assets.models.rock_slab!, Math.max(1, Math.round(SLAB_COUNT * keep)), 0x51ab),
      slabMat,
      2,
      true,
    );

    const post: UltPost = {
      centre: new Vector3(),
      shockRadiusM: -1,
      shockWidthM: 2,
      shockAmt: 0,
      hazeRadiusM: 4,
      hazeAmt: 0,
      dim: 0,
    };
    const ahead = new Vector3();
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
        layers.group.rotation.y = Math.atan2(cast.aimX, cast.aimZ);
        ahead.set(cast.aimX * ARC_REACH_M * 0.4, 1, cast.aimZ * ARC_REACH_M * 0.4);
        post.centre.set(cast.x + ahead.x, cast.y + 1, cast.z + ahead.z);
        light.color.setHex(0xdfe8ff);
        light.position.set(cast.x + ahead.x, cast.y + 2.5, cast.z + ahead.z);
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
        warn.visible = t < impactAt;
        crescents.visible = t >= castS && age < 0.4;
        fissure.visible = after;
        plume.visible = after && age < 1.4;
        slabs.visible = after && age < 1.4;
        // The forward pulse and the strike flash: both over inside the first half second.
        post.shockRadiusM = after && !reduced && age < 0.6 ? age * 22 : -1;
        post.shockAmt = after && !reduced ? 0.05 * Math.exp(-age * 4) : 0;
        light.intensity = after ? 70 * Math.exp(-age * 9) : 0;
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
