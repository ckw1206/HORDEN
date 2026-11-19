/**
 * `render/scene/post` — the output pipeline of `R-29.1` to `R-29.3` and its quality switch
 * (`R-29.7`). L4. The scene is drawn into a multisampled half-float target, bloom is added to it,
 * and one output pass applies the vignette, the renderer's tone mapping and the sRGB transfer to
 * the canvas. The chain owns its targets and allocates nothing per frame.
 */

import {
  HalfFloatType,
  NoBlending,
  ShaderMaterial,
  UniformsUtils,
  Vector2,
  WebGLRenderTarget,
  type Camera,
  type Scene,
  type WebGLRenderer,
} from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass.js";
import { CopyShader } from "three/examples/jsm/shaders/CopyShader.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import {
  BLOOM_RADIUS,
  BLOOM_STRENGTH,
  BLOOM_THRESHOLD,
  POST_MSAA_SAMPLES,
  VIGNETTE_INNER,
  VIGNETTE_STRENGTH,
} from "./scene-config";

/** What `R-29.7` reads to choose the plan. */
export interface PostPlanInput {
  /** The context is WebGL2 (multisampled render targets need it). */
  readonly webgl2: boolean;
  /** The context is a CPU rasteriser (`gpu-probe`). */
  readonly software: boolean;
  /** The `post` query value (`on`, `off`) or `null`. */
  readonly override: string | null;
}

/** `R-29.7`: whether the post chain runs. */
export function selectPostPlan(input: PostPlanInput): boolean {
  if (!input.webgl2) return false;
  if (input.override === "on") return true;
  if (input.override === "off") return false;
  return !input.software;
}

/**
 * `R-29.3`: patch the stock output shader to multiply the linear colour by the vignette before
 * the tone mapping. Throws when the shader text is not the one this was written against, so a
 * three.js upgrade cannot silently lose the vignette.
 */
export function patchOutputShader(fragment: string): string {
  const declared = fragment.replace(
    "uniform sampler2D tDiffuse;",
    "uniform sampler2D tDiffuse;\nuniform vec2 uVignette;",
  );
  const patched = declared.replace(
    "gl_FragColor = texture2D( tDiffuse, vUv );",
    "gl_FragColor = texture2D( tDiffuse, vUv );\n\t\t\tgl_FragColor.rgb *= 1.0 - uVignette.x * smoothstep( uVignette.y, 1.0, length( vUv - 0.5 ) * 1.41421356 );",
  );
  if (declared === fragment || patched === declared) {
    throw new Error("render/scene/post: the output shader no longer matches the vignette patch.");
  }
  return patched;
}

/**
 * Draw the scene into the multisampled target, then copy that target's resolved texture into the
 * composer's write buffer. The copy is why the composer's own buffers are not multisampled: a
 * later pass that draws into a multisampled target (the bloom's additive blend) would draw over
 * contents three.js has already invalidated after the resolve.
 */
class ScenePass extends Pass {
  private readonly quad: FullScreenQuad;
  private readonly material: ShaderMaterial;

  constructor(
    private readonly scene: Scene,
    private readonly camera: Camera,
    private readonly target: WebGLRenderTarget,
  ) {
    super();
    this.needsSwap = true;
    this.material = new ShaderMaterial({
      uniforms: UniformsUtils.clone(CopyShader.uniforms),
      vertexShader: CopyShader.vertexShader,
      fragmentShader: CopyShader.fragmentShader,
      blending: NoBlending,
      depthTest: false,
      depthWrite: false,
    });
    this.material.uniforms.tDiffuse!.value = target.texture;
    this.quad = new FullScreenQuad(this.material);
  }

  override render(renderer: WebGLRenderer, writeBuffer: WebGLRenderTarget | null): void {
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }

  override setSize(): void {
    // The scene target is sized by its owner.
  }

  override dispose(): void {
    this.material.dispose();
    this.quad.dispose();
  }
}

/**
 * `R-29.2`: make the bloom's bright pass key on the brightest channel instead of luminance. A
 * saturated glow (fire, lightning) has a low luminance for the same peak, and the grass has a high
 * one for a harmless value; the brightest channel is what clips. `R-29.13`, a backstop: a texel
 * that is NaN or infinite enters the bloom as black, because the blur would spread one such pixel
 * over the whole frame. The fix belongs in the shader that wrote it; this only bounds the damage
 * to that pixel. The test reads the exponent bits, all ones only for NaN and infinity, because
 * GLSL ES 3.00 lets `isnan` and `isinf` fold to false under fast math. Throws when the stock
 * shader text has changed.
 */
/** The bright-pass line that zeroes a texel with any NaN or infinite channel (R-29.13). */
const NON_FINITE_GUARD =
  "if ( any( equal( floatBitsToUint( texel ) & 0x7f800000u, uvec4( 0x7f800000u ) ) ) ) texel = vec4( 0.0 );";

export function patchBrightPass(fragment: string): string {
  const keyed = fragment.replace(
    "luminance( texel.xyz )",
    "max( texel.r, max( texel.g, texel.b ) )",
  );
  const patched = keyed.replace(
    "vec4 texel = texture2D( tDiffuse, vUv );",
    `vec4 texel = texture2D( tDiffuse, vUv );\n\t\t\t${NON_FINITE_GUARD}`,
  );
  if (keyed === fragment || patched === keyed) {
    throw new Error("render/scene/post: the bright-pass shader no longer matches its patch.");
  }
  return patched;
}

/** The post chain and what a test can read of it. */
export interface PostChain {
  readonly composer: EffectComposer;
  readonly bloom: UnrealBloomPass;
  readonly output: OutputPass;
  /** The multisampled HDR target the scene is drawn into. */
  readonly target: WebGLRenderTarget;
  /** Draw `scene` through the chain onto the canvas. */
  render(): void;
  setSize(width: number, height: number): void;
  dispose(): void;
}

/** Build the chain for `renderer`, drawing `scene` from `camera`. The caller disposes it. */
export function createPostChain(renderer: WebGLRenderer, scene: Scene, camera: Camera): PostChain {
  const size = renderer.getSize(new Vector2());
  const target = new WebGLRenderTarget(size.x, size.y, {
    type: HalfFloatType,
    samples: POST_MSAA_SAMPLES,
  });
  // The composer's own buffers are plain half-float; the multisampled target is the scene's alone.
  const composer = new EffectComposer(
    renderer,
    new WebGLRenderTarget(size.x, size.y, { type: HalfFloatType }),
  );
  const scenePass = new ScenePass(scene, camera, target);
  const bloom = new UnrealBloomPass(size, BLOOM_STRENGTH, BLOOM_RADIUS, BLOOM_THRESHOLD);
  bloom.materialHighPassFilter.fragmentShader = patchBrightPass(
    bloom.materialHighPassFilter.fragmentShader,
  );
  const output = new OutputPass();
  output.material.fragmentShader = patchOutputShader(output.material.fragmentShader);
  output.uniforms.uVignette = { value: new Vector2(VIGNETTE_STRENGTH, VIGNETTE_INNER) };
  composer.addPass(scenePass);
  composer.addPass(bloom);
  composer.addPass(output);
  return {
    composer,
    bloom,
    output,
    target,
    render(): void {
      // A fixed step: no pass here reads it, and it skips the composer's clock.
      composer.render(0);
    },
    setSize(width: number, height: number): void {
      composer.setSize(width, height);
      target.setSize(width, height);
    },
    dispose(): void {
      composer.dispose();
      target.dispose();
      scenePass.dispose();
      bloom.dispose();
      output.dispose();
    },
  };
}
