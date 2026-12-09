/**
 * `render/effects/ult-material` — the shared material pieces of the staged ultimates (`23` §3):
 * the per-element 3-stop ramps, the uniforms every ultimate shares (depth pre-pass, flipbook) and
 * the one material factory. L4, three.js.
 */

import {
  AdditiveBlending,
  Color,
  CustomBlending,
  LinearSRGBColorSpace,
  NormalBlending,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  Texture,
  Vector2,
  type IUniform,
  type Side,
} from "three";
import type { VfxColourToken } from "./constants";
import { GLSL_FLIPBOOK, GLSL_NOISE, GLSL_RAMP3, GLSL_SOFT_DEPTH } from "./ult-glsl";

/** A 3-stop ramp: sRGB hex for Rim, Body and Hot core, and the HDR gain the last two carry. */
export interface UltRamp {
  readonly rim: number;
  readonly body: number;
  readonly hot: number;
  readonly bodyGain: number;
  readonly hotGain: number;
}

/** The ramps of the staged ultimates, by `VFX_COLOURS` token (`23` §4). */
export const ULT_RAMPS: Readonly<Partial<Record<VfxColourToken, UltRamp>>> = {
  fire: { rim: 0x1a0603, body: 0xff4a0a, hot: 0xfff0a0, bodyGain: 1.5, hotGain: 2.6 },
  wind: { rim: 0x2d5a52, body: 0x8fe3d0, hot: 0xf2fffb, bodyGain: 1.2, hotGain: 2.2 },
  physical: { rim: 0x2a2f3a, body: 0xcfd6e2, hot: 0xffffff, bodyGain: 1.1, hotGain: 2.4 },
  poison: { rim: 0x1f592c, body: 0x6fcf3a, hot: 0xeaffd6, bodyGain: 1.3, hotGain: 2 },
  earth: { rim: 0x543d22, body: 0x8a6a3c, hot: 0xe6c88a, bodyGain: 1.2, hotGain: 1.8 },
};

/** The ramp of `token`; throws for a token with no staged ultimate. */
export function rampOf(token: VfxColourToken): UltRamp {
  const ramp = ULT_RAMPS[token];
  if (ramp === undefined) throw new Error(`render/effects/ult-material: no ramp for "${token}"`);
  return ramp;
}

/** The uniforms every staged ultimate's materials share, by reference: one set for the renderer. */
export interface UltShared {
  uDepth: IUniform<Texture | null>;
  uRes: IUniform<Vector2>;
  uNear: IUniform<number>;
  uFar: IUniform<number>;
  /** 1 with the depth pre-pass (HIGH), 0 for a constant fade (LOW). */
  uSoftOn: IUniform<number>;
  uFlip: IUniform<Texture | null>;
}

export function createUltShared(near: number, far: number): UltShared {
  return {
    uDepth: { value: null },
    uRes: { value: new Vector2(1, 1) },
    uNear: { value: near },
    uFar: { value: far },
    uSoftOn: { value: 0 },
    uFlip: { value: null },
  };
}

/** What a material needs beyond its shaders. */
export interface UltMaterialOptions {
  /** Add the colour (default), or with `false` blend it by alpha. */
  additive?: boolean;
  /**
   * Premultiplied over: the colour is added and the alpha also occludes what is behind, so HDR fire
   * reads on a bright ground where a plain additive blend washes out. Overrides `additive`.
   */
  premultiplied?: boolean;
  depthWrite?: boolean;
  side?: Side;
  transparent?: boolean;
  vertexColors?: boolean;
}

/**
 * A staged ultimate's material: the shared uniforms, the ramp as three HDR colours, the noise,
 * ramp, soft-depth and flipbook chunks ahead of `fragment`, and the noise ahead of `vertex`.
 */
export function ultMaterial(
  shared: UltShared,
  ramp: UltRamp,
  name: string,
  uniforms: Record<string, IUniform>,
  vertex: string,
  fragment: string,
  options: UltMaterialOptions = {},
): ShaderMaterial {
  const {
    additive = true,
    premultiplied = false,
    depthWrite = false,
    side,
    transparent = true,
    vertexColors,
  } = options;
  // The ramp hexes are the displayed colours, written to the HDR target as they are (no sRGB decode).
  const raw = (hex: number): Color => new Color().setHex(hex, LinearSRGBColorSpace);
  const hdr = (hex: number, gain: number): Color => raw(hex).multiplyScalar(gain);
  const material = new ShaderMaterial({
    name,
    uniforms: {
      ...shared,
      uRim: { value: raw(ramp.rim) },
      uBody: { value: hdr(ramp.body, ramp.bodyGain) },
      uHot: { value: hdr(ramp.hot, ramp.hotGain) },
      ...uniforms,
    },
    vertexShader: `${GLSL_NOISE}\n${vertex}`,
    fragmentShader: `${GLSL_NOISE}\n${GLSL_RAMP3}\n${GLSL_SOFT_DEPTH}\n${GLSL_FLIPBOOK}\n${fragment}`,
    transparent,
    depthWrite,
    ...(side === undefined ? {} : { side }),
    ...(vertexColors === undefined ? {} : { vertexColors }),
    ...(premultiplied
      ? { blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor }
      : { blending: additive ? AdditiveBlending : NormalBlending }),
  });
  return material;
}
