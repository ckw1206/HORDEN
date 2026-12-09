/**
 * `render/effects/ult-glsl` — the shader chunks every staged ultimate shares (`23` §3): noise, the
 * 3-stop Rim / Body / Hot-core ramp and the soft-depth fade. L4, headless (strings only).
 *
 * Every `pow()` base is clamped at 0 and no `normalize()` takes a vector that can be zero, as in
 * R-29.13; `tests/unit/render/effects/ult-shaders.test.ts` holds both.
 */

import { SOFT_FADE_M } from "./constants";

/** Hash, value noise, fbm and the voronoi edge distance. */
export const GLSL_NOISE = /* glsl */ `
float hash11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float hash31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
vec3 hash13(float n){return vec3(hash11(n),hash11(n+17.13),hash11(n+41.71));}
float vnoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(hash31(i),hash31(i+vec3(1,0,0)),f.x),mix(hash31(i+vec3(0,1,0)),hash31(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(hash31(i+vec3(0,0,1)),hash31(i+vec3(1,0,1)),f.x),mix(hash31(i+vec3(0,1,1)),hash31(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vnoise(p);p=p*2.03+7.1;a*=.5;}return s;}
vec2 voronoiEdge(vec2 p){vec2 g=floor(p),f=fract(p);float d1=8.,d2=8.;
 for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 o=vec2(float(i),float(j));
  vec2 h=fract(sin(vec2(dot(g+o,vec2(127.1,311.7)),dot(g+o,vec2(269.5,183.3))))*43758.5453);
  float d=length(o+h-f);if(d<d1){d2=d1;d1=d;}else if(d<d2)d2=d;}
 return vec2(d1,d2-d1);}
`;

/**
 * The 3-stop ramp: Rim at 0, Body at the middle, Hot core at 1. The three colours are material
 * uniforms (HDR, so Hot core exceeds 1 and feeds the bloom).
 */
export const GLSL_RAMP3 = /* glsl */ `
uniform vec3 uRim;uniform vec3 uBody;uniform vec3 uHot;
vec3 ramp3(float x){x=clamp(x,0.,1.);vec3 c=mix(uRim,uBody,smoothstep(0.,.5,x));return mix(c,uHot,smoothstep(.45,1.,x));}
`;

/**
 * The soft-depth fade (R-32.4's `SOFT_FADE_M` is the narrowest fade): a fragment fades over `soft`
 * metres as it nears the opaque surface behind it, read from the shared depth pre-pass. With the
 * pre-pass off (`uSoftOn` 0, the LOW tier) the fade is constant.
 */
export const GLSL_SOFT_DEPTH = /* glsl */ `
#include <packing>
uniform sampler2D uDepth;uniform vec2 uRes;uniform float uNear;uniform float uFar;uniform float uSoftOn;
float softDepth(float fragViewZ,float soft){
  if(uSoftOn<.5)return 1.;
  vec2 uv=gl_FragCoord.xy/uRes;
  float sceneZ=perspectiveDepthToViewZ(texture2D(uDepth,uv).x,uNear,uFar);
  return smoothstep(0.,max(soft,${SOFT_FADE_M.toFixed(2)}),fragViewZ-sceneZ);
}
`;

/** The flipbook frame lookup: 8 x 8 cells, a row per flipbook, greyscale in R (`layer`'s `FLIP`). */
export const GLSL_FLIPBOOK = /* glsl */ `
uniform sampler2D uFlip;
float flipCover(vec2 uv,float row,float frame){
  float f=clamp(frame,0.,.999)*8.;float i0=floor(f),i1=min(i0+1.,7.);
  vec2 a=(vec2(i0,7.-row)+uv)*.125,b=(vec2(i1,7.-row)+uv)*.125;
  return mix(texture2D(uFlip,a).r,texture2D(uFlip,b).r,fract(f));
}
`;
