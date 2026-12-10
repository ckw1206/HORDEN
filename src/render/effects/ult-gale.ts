/**
 * `render/effects/ult-gale` — Quickening Gale, the Archer's ultimate (`23` §5.2, R-25.14): a
 * tornado that rises from the caster to the sky. L4, three.js.
 *
 * Layers, each one draw call: two counter-rotating funnel shells and a bright core column (flow
 * shells), the baked dust skirt, the ground rune / swirl / gust (SDF), and the orbiting leaves
 * (instanced). It carries no damage of its own: the ability is a buff, so the funnel is purely
 * presentation. The group sits on the caster; the funnel thins from the top in the aftermath.
 */

import { CylinderGeometry, DoubleSide, PlaneGeometry, Vector3 } from "three";
import { VFX_LOW_PARTICLE_FRAC } from "./constants";
import { FLIP } from "./layer";
import { clamp01, createUltLayers, ground, instanced, outCubic } from "./ult-build";
import { ultEndS, ultImpactAtS } from "./ult-data";
import type { UltBuilder, UltCast, UltFx, UltFxEnv, UltPost } from "./ult-fx";
import { CORE, FUNNEL, GALE_GROUND, LEAVES, SKIRT } from "./ult-gale-glsl";
import { ultMaterial } from "./ult-material";

const LEAF_COUNT = 36;
/** The funnel mesh's authored height (`tornado_funnel.glb`, metres) and how tall the cast raises it. */
const FUNNEL_MODEL_M = 12;
const FUNNEL_HEIGHT_M = 15;

export const galeBuilder: UltBuilder = {
  skillId: "quickening_gale",
  build(env: UltFxEnv): UltFx {
    const { def, shared, ramp, assets, light } = env;
    const impactAt = ultImpactAtS(def);
    const endS = ultEndS(def);
    const { activeS, lingerS, castS } = def.timeline;
    const layers = createUltLayers();
    const T = { uT: { value: 0 }, uAge: { value: -1 } };

    // The funnel: the model's axis runs along -z, wide end last; stand it on its narrow end.
    const funnelGeo = assets.models.tornado_funnel!.clone().rotateX(Math.PI / 2);
    const shell = (name: string, dir: number, bands: number, gain: number) =>
      ultMaterial(
        shared,
        ramp,
        name,
        {
          uT: T.uT,
          uKeep: { value: 1 },
          uHeight: { value: FUNNEL_HEIGHT_M },
          uDir: { value: dir },
          uBands: { value: bands },
          uGain: { value: gain },
        },
        FUNNEL.vertex,
        FUNNEL.fragment,
        { additive: false, side: DoubleSide },
      );
    const outerMat = shell("ult.funnel_a", 1, 3, 0.95);
    const innerMat = shell("ult.funnel_b", -1, 4, 0.8);
    const outer = layers.add(funnelGeo, outerMat, 3, true);
    const inner = layers.add(funnelGeo, innerMat, 3, false);

    const coreMat = ultMaterial(
      shared,
      ramp,
      "ult.gale_core",
      { uT: T.uT, uKeep: { value: 1 }, uHeight: { value: FUNNEL_HEIGHT_M }, uGain: { value: 1 } },
      CORE.vertex,
      CORE.fragment,
      { premultiplied: true, side: DoubleSide },
    );
    const core = layers.add(
      new CylinderGeometry(0.3, 0.6, 1, 24, 1, true).translate(0, 0.5, 0),
      coreMat,
      4,
      true,
    );

    const skirtMat = ultMaterial(
      shared,
      ramp,
      "ult.gale_skirt",
      { uT: T.uT, uRow: { value: FLIP.smoke / 8 }, uGain: { value: 1 }, uSize: { value: 7 } },
      SKIRT.vertex,
      SKIRT.fragment,
      { additive: false },
    );
    const skirt = layers.add(new PlaneGeometry(1, 1), skirtMat, 2, true);

    const groundMat = ultMaterial(
      shared,
      ramp,
      "ult.gale_ground",
      {
        uT: T.uT,
        uAge: T.uAge,
        uImpactAt: { value: impactAt },
        uActive: { value: activeS },
        uLinger: { value: lingerS },
      },
      GALE_GROUND.vertex,
      GALE_GROUND.fragment,
      { premultiplied: true, side: DoubleSide },
    );
    const floor = layers.add(ground(24, 0.05), groundMat, 1, true);

    const keepLeaves = env.lowTier ? VFX_LOW_PARTICLE_FRAC : 1;
    const leafMat = ultMaterial(
      shared,
      ramp,
      "ult.gale_leaves",
      {
        uT: T.uT,
        uHeight: { value: FUNNEL_HEIGHT_M },
        uRise: { value: 0 },
        uKeep: { value: 1 },
      },
      LEAVES.vertex,
      LEAVES.fragment,
      { additive: false, depthWrite: true, transparent: false, side: DoubleSide },
    );
    const leaves = layers.add(
      instanced(
        assets.models.tornado_leaf!,
        Math.max(1, Math.round(LEAF_COUNT * keepLeaves)),
        0x1ea5,
      ),
      leafMat,
      5,
      true,
    );

    const post: UltPost = {
      centre: new Vector3(),
      shockRadiusM: -1,
      shockWidthM: 3,
      shockAmt: 0,
      hazeRadiusM: 5,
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
        post.centre.set(cast.x, cast.y + 5, cast.z);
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
        // The funnel climbs from the caster to the sky over the cast and the rise.
        const rise = outCubic(clamp01((t - castS * 0.5) / (impactAt - castS * 0.5)));
        const keep = 1 - clamp01((age - activeS) / (lingerS - activeS));
        const fade = clamp01(rise * 3) * clamp01(keep * 4);
        const up = Math.max(0.001, rise * (FUNNEL_HEIGHT_M / FUNNEL_MODEL_M));
        outer.scale.set(1, up, 1);
        inner.scale.set(0.72, up, 0.72);
        core.scale.set(1, Math.max(0.001, rise * FUNNEL_HEIGHT_M), 1);
        outerMat.uniforms.uKeep!.value = keep;
        innerMat.uniforms.uKeep!.value = keep;
        coreMat.uniforms.uKeep!.value = keep;
        outerMat.uniforms.uGain!.value = 0.95 * fade;
        innerMat.uniforms.uGain!.value = 0.8 * fade;
        coreMat.uniforms.uGain!.value = fade * 0.4;
        skirtMat.uniforms.uGain!.value = clamp01(rise * 2) * clamp01(keep * 3);
        skirtMat.uniforms.uSize!.value = 5 + 3 * rise;
        leafMat.uniforms.uRise!.value = rise;
        leafMat.uniforms.uKeep!.value = keep;
        const standing = rise > 0.02 && keep > 0.02;
        outer.visible = standing;
        inner.visible = standing;
        core.visible = standing;
        skirt.visible = standing;
        leaves.visible = standing;
        floor.visible = true;
        light.intensity = 0;
        // A gentle shear around the funnel while it stands (none under reduced motion).
        post.hazeAmt = reduced ? 0 : 0.008 * rise * keep;
        post.shockRadiusM = -1;
        drawCalls = layers.count();
      },
      hide(): void {
        layers.hide();
        light.intensity = 0;
        post.hazeAmt = 0;
        post.shockAmt = 0;
        post.shockRadiusM = -1;
        post.dim = 0;
        drawCalls = 0;
      },
      precompile(renderer, camera, scene): void {
        layers.precompile(renderer, camera, scene, 0.2, T.uAge);
      },
      dispose(): void {
        funnelGeo.dispose();
        layers.dispose();
      },
    };
    return fx;
  },
};
