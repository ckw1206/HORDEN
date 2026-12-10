// Shared GLSL and helpers for the VFX prototypes (not game code).
import * as THREE from "three";

export const GLSL_COMMON = /* glsl */ `
float hash11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float hash31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
vec3 hash13(float n){return vec3(hash11(n),hash11(n+17.13),hash11(n+41.71));}
float vnoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(hash31(i),hash31(i+vec3(1,0,0)),f.x),mix(hash31(i+vec3(0,1,0)),hash31(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(hash31(i+vec3(0,0,1)),hash31(i+vec3(1,0,1)),f.x),mix(hash31(i+vec3(0,1,1)),hash31(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vnoise(p);p=p*2.03+7.1;a*=.5;}return s;}
vec3 ramp4(float x,vec3 a,vec3 b,vec3 c,vec3 d){
 vec3 r=mix(a,b,smoothstep(0.,.35,x));r=mix(r,c,smoothstep(.3,.7,x));return mix(r,d,smoothstep(.65,1.,x));}
vec2 voronoiEdge(vec2 p){vec2 g=floor(p),f=fract(p);float d1=8.,d2=8.;
 for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 o=vec2(float(i),float(j));
  vec2 h=fract(sin(vec2(dot(g+o,vec2(127.1,311.7)),dot(g+o,vec2(269.5,183.3))))*43758.5453);
  float d=length(o+h-f);if(d<d1){d2=d1;d1=d;}else if(d<d2)d2=d;}
 return vec2(d1,d2-d1);}
`;

export const GLSL_DEPTH = /* glsl */ `
#include <packing>
uniform sampler2D uDepth; uniform vec2 uRes; uniform float uNear; uniform float uFar;
// Fade where this fragment gets within \`soft\` metres of the opaque surface behind it.
float softDepth(float fragViewZ,float soft){
  vec2 uv=gl_FragCoord.xy/uRes;
  float sceneZ=perspectiveDepthToViewZ(texture2D(uDepth,uv).x,uNear,uFar);
  return smoothstep(0.,soft,fragViewZ-sceneZ);
}
`;

/** Uniforms shared by every material in a scene (one object, by reference). */
export function makeShared() {
  return {
    uDepth: { value: null },
    uRes: { value: new THREE.Vector2(1, 1) },
    uNear: { value: 0.1 },
    uFar: { value: 200 },
  };
}

export function mat(shared, uniforms, vert, frag, { additive = true, depthWrite = false, side = THREE.FrontSide, transparent = true } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, ...uniforms },
    vertexShader: vert,
    fragmentShader: frag,
    transparent,
    depthWrite,
    side,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}

export const clamp01 = (x) => Math.max(0, Math.min(1, x));
export const ease = {
  inQuad: (t) => t * t,
  outExpo: (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
};

/** Dispose every geometry and material under `root` (explicit resource disposal). */
export function disposeTree(root) {
  root.traverse((o) => {
    o.geometry?.dispose?.();
    const m = o.material;
    if (Array.isArray(m)) m.forEach((x) => x.dispose());
    else m?.dispose?.();
  });
}
