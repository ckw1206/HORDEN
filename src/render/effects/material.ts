/**
 * `render/effects/material` — one small shader per primitive family (`22` §4, R-25.9). L4,
 * browser (three.js). Every material blends the same way: the fragment writes colour already
 * multiplied by its opacity, and the blend keeps `dst × (1 − opacity)`, so a part can be solid
 * (opacity 1), a glow (opacity small, colour large: it adds light) or anything between, with no
 * sort. Colour, opacity, age, seed and flicker arrive per instance (`instanceColor`, `aFx`).
 */

import {
  AddEquation,
  CustomBlending,
  DoubleSide,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  type Texture,
} from "three";
import { FX_CORE_GAIN, FX_CORE_WHITE } from "./constants";
import { CRESCENT_HALF_SWEEP, CRESCENT_INNER, RING_INNER } from "./geometry";
import type { VfxPrim } from "./shapes";

/** Shader family of each primitive. */
const MODE = {
  solid: 0,
  glow: 1,
  ribbon: 2,
  flame: 3,
  ring: 4,
  crescent: 5,
  sprite: 6,
} as const;

const FAMILY: Readonly<Record<VfxPrim, { mode: number; defines?: Record<string, string> }>> = {
  orb: { mode: MODE.solid },
  bar: { mode: MODE.solid },
  spike: { mode: MODE.solid, defines: { FACETED: "1" } },
  arrow: { mode: MODE.solid },
  crystal: { mode: MODE.solid, defines: { CRYSTAL: "1" } },
  saw: { mode: MODE.solid, defines: { SAW: "1" } },
  glow: { mode: MODE.glow },
  streak: { mode: MODE.ribbon },
  bolt: { mode: MODE.ribbon, defines: { BOLT: "1" } },
  flame: { mode: MODE.flame },
  comet: { mode: MODE.flame, defines: { COMET: "1" } },
  ring: { mode: MODE.ring },
  crescent: { mode: MODE.crescent },
  sprite: { mode: MODE.sprite },
};

/** Draw order: light first, then ribbons and flames, solid parts last so they sit over their glow. */
export const PRIM_RENDER_ORDER: Readonly<Record<VfxPrim, number>> = {
  glow: 8,
  sprite: 8,
  ring: 8,
  crescent: 8,
  streak: 9,
  bolt: 9,
  flame: 10,
  comet: 10,
  orb: 11,
  bar: 11,
  spike: 11,
  arrow: 11,
  crystal: 11,
  saw: 11,
};

const VERTEX = /* glsl */ `
attribute vec4 aFx;
attribute float aTone;
varying vec3 vCol;
varying vec4 vFx;
varying vec2 vUv;
varying float vTone;
varying vec3 vViewPos;
varying vec3 vN;

// The instance colour is an sRGB token; the frame is linear HDR (R-29.1, R-29.4).
vec3 srgbToLinear(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
}

void main() {
  vCol = srgbToLinear(instanceColor);
  vFx = aFx;
  vUv = uv;
  vTone = aTone;
  vN = vec3(0.0, 0.0, 1.0);
  vec4 mv;
#if MODE == 1
  vec3 c = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  float sc = length(instanceMatrix[0].xyz);
  mv = viewMatrix * vec4(c + (right * position.x + up * position.y) * sc, 1.0);
#elif MODE == 6
  vec3 c = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  float rc = cos(aFx.z);
  float rs = sin(aFx.z);
  vec2 q = vec2(position.x * rc - position.y * rs, position.x * rs + position.y * rc);
  q *= vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
  mv = viewMatrix * vec4(c + right * q.x + up * q.y, 1.0);
#elif MODE == 2
  vec3 c = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
  vec3 axis = (modelMatrix * vec4(instanceMatrix[2].xyz, 0.0)).xyz;
  vec3 side = cross(axis, normalize(cameraPosition - c));
  float sl = length(side);
  side = sl > 1.0e-4 ? side / sl : vec3(1.0, 0.0, 0.0);
  float w = length(instanceMatrix[0].xyz);
  mv = viewMatrix * vec4(c + axis * position.z + side * position.x * w, 1.0);
#else
  vec3 p = position;
#if MODE == 0 || MODE == 3
  vec3 s2 = max(vec3(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz)), vec3(1.0e-6));
  vN = normalize(mat3(modelViewMatrix * instanceMatrix) * (normal / s2));
#endif
#if MODE == 3
  float amt = 0.09 * aFx.w;
  #ifdef COMET
    float lag = 0.5 - p.z;
    p.xy += vec2(sin(aFx.y * 14.0 + p.z * 7.0 + aFx.z), cos(aFx.y * 11.0 + p.z * 6.0 + aFx.z * 1.3)) * amt * lag;
  #else
    p.xz += vec2(sin(aFx.y * 14.0 + p.y * 7.0 + aFx.z), cos(aFx.y * 11.0 + p.y * 6.0 + aFx.z * 1.3)) * amt * p.y;
  #endif
#endif
  mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
#endif
  vViewPos = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

const FRAGMENT = /* glsl */ `
varying vec3 vCol;
varying vec4 vFx;
varying vec2 vUv;
varying float vTone;
varying vec3 vViewPos;
varying vec3 vN;
uniform sampler2D uAtlas;
uniform float uCore;

const float PI = 3.14159265;

void main() {
  float a = vFx.x;
  vec4 outc;
#if MODE == 1
  float d = length(vUv - 0.5) * 2.0;
  float g = pow(clamp(1.0 - d, 0.0, 1.0), 1.8);
  float k = g * a * (1.0 + vFx.w * 0.25 * sin(vFx.y * 41.0 + vFx.z));
  // R-29.4: only the centre of the glow passes 1.
  float hotCore = pow(clamp(1.0 - d, 0.0, 1.0), 4.0);
  outc = vec4(vCol * k * 1.15 * (1.0 + (uCore - 1.0) * hotCore), k * 0.45);
#elif MODE == 6
  float cell = floor(vFx.w + 0.5);
  vec2 origin = vec2(mod(cell, 4.0), 3.0 - floor(cell / 4.0));
  float cov = texture2D(uAtlas, (origin + vUv) * 0.25).r;
  float k = cov * a;
  outc = vec4(vCol * k * 1.25, k * 0.8);
#elif MODE == 2
  float across = abs(vUv.x * 2.0 - 1.0);
  float edge = 1.0 - across * across;
  #ifdef BOLT
    float along = pow(sin(PI * vUv.y), 0.6);
    float flick = mix(1.0, step(0.35, fract(vFx.y * 23.0 + vFx.z * 0.37)), vFx.w);
  #else
    float along = pow(vUv.y, 1.6);
    float flick = 1.0;
  #endif
  float k = edge * along * a * flick;
  outc = vec4(vCol * (1.0 + 0.5 * uCore * pow(edge, 3.0)) * k, k * 0.9);
#elif MODE == 3
  #ifdef COMET
    float tip = 1.0 - vUv.y;
  #else
    float tip = vUv.y;
  #endif
  float ndv = clamp(abs(vN.z), 0.0, 1.0);
  float core = pow(ndv, 1.5) * (1.0 - 0.6 * tip);
  vec3 hot = mix(vCol, vec3(1.0), ${FX_CORE_WHITE.toFixed(2)});
  vec3 col = mix(vCol * 0.92, hot, core);
  // R-29.4: only the very centre of the flame passes 1.
  col *= 1.0 + (uCore - 1.0) * pow(core, 6.0);
  float flick = 1.0 - vFx.w * 0.18 * (0.5 + 0.5 * sin(vFx.y * 30.0 + vFx.z + tip * 6.0));
  float al = a * flick * (1.0 - smoothstep(0.5, 1.0, tip) * 0.75) * (0.5 + 0.5 * ndv);
  outc = vec4(col * al * 1.15, al * 0.92);
#elif MODE == 4
  float d = length(vUv - 0.5) * 2.0;
  float t = clamp((d - ${RING_INNER.toFixed(2)}) / ${(1 - RING_INNER).toFixed(2)}, 0.0, 1.0);
  float k = pow(sin(PI * t), 0.8) * a;
  outc = vec4(vCol * k * 1.2, k * 0.8);
#elif MODE == 5
  vec2 q = vUv - 0.5;
  float d = length(q) * 2.0;
  float da = clamp(abs(atan(q.y, q.x) - 1.5708) / ${CRESCENT_HALF_SWEEP.toFixed(2)}, 0.0, 1.0);
  float tap = 1.0 - da * da * da;
  float inner = ${CRESCENT_INNER.toFixed(2)} + da * da * 0.4;
  float t = clamp((d - inner) / (1.0 - inner), 0.0, 1.0);
  float k = pow(sin(PI * t), 0.7) * tap * a;
  vec3 col = vCol * (0.8 + 0.7 * smoothstep(0.5, 1.0, t));
  outc = vec4(col * k, k * 0.92);
#else
  vec3 ns = normalize(vN);
  #if defined(CRYSTAL) || defined(SAW) || defined(FACETED)
    vec3 n = normalize(cross(dFdx(vViewPos), dFdy(vViewPos)));
  #else
    vec3 n = ns;
  #endif
  float diff = 0.5 + 0.5 * max(dot(n, normalize(vec3(0.35, 0.75, 0.55))), 0.0);
  vec3 col = vCol * diff * 1.15;
  col = mix(col, col + vec3(0.3), vTone);
  // A dark rim, like the characters' outline, keeps a pale part readable on bright ground.
  col = mix(col * 0.22, col, smoothstep(0.08, 0.45, abs(ns.z)));
  #ifdef SAW
    col *= 0.7 + 0.5 * smoothstep(0.2, 1.0, length(vUv));
  #endif
  #ifdef CRYSTAL
    col += vec3(0.25) * pow(max(dot(n, normalize(vec3(-0.5, 0.9, 0.6))), 0.0), 6.0);
  #endif
  outc = vec4(col * a, a);
#endif
  gl_FragColor = outc;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * The material of a primitive. Opaque to the depth buffer, premultiplied over the scene. It
 * writes linear HDR (`R-29.4`): rendered to the post chain's target it is tone mapped by the
 * output pass, and drawn straight to the canvas the includes tone map and encode it (`R-29.1`).
 */
export function materialFor(prim: VfxPrim, atlas: Texture): ShaderMaterial {
  const fam = FAMILY[prim];
  return new ShaderMaterial({
    defines: { MODE: String(fam.mode), ...fam.defines },
    uniforms: {
      uAtlas: { value: atlas },
      uCore: { value: FX_CORE_GAIN },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  });
}
