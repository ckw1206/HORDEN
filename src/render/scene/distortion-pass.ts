/**
 * `render/scene/distortion-pass` — the one shared screen-space distortion pass of the staged
 * ultimates (`23` §2, R-25.14). L4. HIGH tier only.
 *
 * It sits in the post chain between the scene copy and the bloom. Each frame it draws a
 * displacement field (a shock ring and a heat-haze column) into a half-resolution target, then
 * resamples the scene through that field at full resolution and darkens it by the sky dim. It is
 * dormant (`enabled` false, no cost) unless an ultimate sets a distortion or a dim, and it owns
 * its target and allocates nothing per frame.
 */

import {
  Camera,
  HalfFloatType,
  Mesh,
  NoBlending,
  ShaderMaterial,
  Vector2,
  Vector4,
  WebGLRenderTarget,
  type WebGLRenderer,
} from "three";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass.js";
import { VFX_DISTORT_SCALE } from "@/render/effects";

const VERTEX = /* glsl */ `varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`;

/** The displacement field: `rg` is the uv offset of each texel of the half-resolution target. */
const FIELD = /* glsl */ `
varying vec2 vUv;
uniform vec4 uShock;uniform vec4 uHaze;uniform float uAmt;uniform float uTime;uniform float uAspect;
float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
void main(){
 vec2 d=vUv-uShock.xy;d.x*=uAspect;float r=length(d);
 float q=(r-uShock.z)/max(uShock.w,.001);float ring=exp(-q*q)*step(0.,uShock.z);
 vec2 off=d/max(r,1e-4)*vec2(1./uAspect,1.)*ring*uAmt;
 vec2 hd=vUv-uHaze.xy;hd.x*=uAspect;
 float hm=smoothstep(uHaze.z,0.,length(hd))*step(.0001,uHaze.w);
 vec2 n=vec2(n2(vUv*9.+uTime),n2(vUv*9.+4.+uTime))-.5;
 off+=n*hm*uHaze.w*3.;
 gl_FragColor=vec4(off,0.,1.);}`;

/** Resamples the scene through the field and applies the sky dim. */
const APPLY = /* glsl */ `
varying vec2 vUv;uniform sampler2D tDiffuse;uniform sampler2D tField;uniform float uDim;
void main(){vec2 off=texture2D(tField,vUv).rg;vec4 c=texture2D(tDiffuse,vUv+off);
 gl_FragColor=vec4(c.rgb*(1.-uDim),c.a);}`;

/** What the pass is driven by; the owner sets these each frame. */
export interface DistortionState {
  /** Shock centre in uv (0..1). */
  shockX: number;
  shockY: number;
  /** Shock radius and band half-width, in uv heights; negative radius: no shock. */
  shockR: number;
  shockW: number;
  shockAmt: number;
  hazeX: number;
  hazeY: number;
  hazeR: number;
  hazeAmt: number;
  dim: number;
}

export class DistortionPass extends Pass {
  readonly state: DistortionState = {
    shockX: 0.5,
    shockY: 0.5,
    shockR: -1,
    shockW: 0.05,
    shockAmt: 0,
    hazeX: 0.5,
    hazeY: 0.5,
    hazeR: 0.2,
    hazeAmt: 0,
    dim: 0,
  };
  private readonly field: WebGLRenderTarget;
  private readonly fieldMat: ShaderMaterial;
  private readonly applyMat: ShaderMaterial;
  private readonly fieldQuad: FullScreenQuad;
  private readonly applyQuad: FullScreenQuad;
  private readonly shock = new Vector4();
  private readonly haze = new Vector4();
  private timeS = 0;

  constructor(width: number, height: number) {
    super();
    this.needsSwap = true;
    this.enabled = false;
    this.field = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
    this.fieldMat = new ShaderMaterial({
      uniforms: {
        uShock: { value: this.shock },
        uHaze: { value: this.haze },
        uAmt: { value: 0 },
        uTime: { value: 0 },
        uAspect: { value: 1 },
      },
      vertexShader: VERTEX,
      fragmentShader: FIELD,
      blending: NoBlending,
      depthTest: false,
      depthWrite: false,
    });
    this.applyMat = new ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        tField: { value: this.field.texture },
        uDim: { value: 0 },
      },
      vertexShader: VERTEX,
      fragmentShader: APPLY,
      blending: NoBlending,
      depthTest: false,
      depthWrite: false,
    });
    this.fieldQuad = new FullScreenQuad(this.fieldMat);
    this.applyQuad = new FullScreenQuad(this.applyMat);
    this.setSize(width, height);
  }

  /** Whether the state asks for any distortion or dim; the owner sets `enabled` from it. */
  wanted(): boolean {
    const s = this.state;
    return s.shockAmt > 0 || s.hazeAmt > 0 || s.dim > 0;
  }

  override render(
    renderer: WebGLRenderer,
    writeBuffer: WebGLRenderTarget,
    readBuffer: WebGLRenderTarget,
  ): void {
    const s = this.state;
    this.timeS += 0.016;
    this.shock.set(s.shockX, s.shockY, s.shockR, s.shockW);
    this.haze.set(s.hazeX, s.hazeY, s.hazeR, s.hazeAmt);
    this.fieldMat.uniforms.uAmt!.value = s.shockAmt;
    this.fieldMat.uniforms.uTime!.value = this.timeS;
    renderer.setRenderTarget(this.field);
    this.fieldQuad.render(renderer);
    this.applyMat.uniforms.tDiffuse!.value = readBuffer.texture;
    this.applyMat.uniforms.uDim!.value = s.dim;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.applyQuad.render(renderer);
  }

  override setSize(width: number, height: number): void {
    const w = Math.max(1, Math.floor(width * VFX_DISTORT_SCALE));
    const h = Math.max(1, Math.floor(height * VFX_DISTORT_SCALE));
    this.field.setSize(w, h);
    this.fieldMat.uniforms.uAspect!.value = width / Math.max(1, height);
  }

  /** Compile both programs now, against the linear target they draw into. */
  precompile(renderer: WebGLRenderer): void {
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(this.field);
    const camera = new Camera();
    const meshes = [this.fieldQuad, this.applyQuad].map(
      (quad) => (quad as unknown as { _mesh: Mesh })._mesh,
    );
    for (const mesh of meshes) renderer.compile(mesh, camera);
    renderer.setRenderTarget(previous);
  }

  /** The field target's size, for the half-resolution check. */
  fieldSize(out: Vector2): Vector2 {
    return out.set(this.field.width, this.field.height);
  }

  override dispose(): void {
    this.field.dispose();
    this.fieldMat.dispose();
    this.applyMat.dispose();
    this.fieldQuad.dispose();
    this.applyQuad.dispose();
  }
}
