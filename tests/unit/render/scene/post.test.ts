/**
 * The output pipeline and lighting grade (`R-29.1` to `R-29.8`), with the three.js
 * `WebGLRenderer` replaced by a recording stub (the headless suite has no GPU). The scene, the
 * passes, the targets, the lights and the materials are real.
 *
 * Rules protected: R-29.1 (pass order, HDR multisampled target, numbers drawn last and past the
 * output pass, nothing allocated per frame, targets freed), R-29.2 and R-29.3 (bloom and vignette
 * constants reach the passes; the bright pass keys on the brightest channel), R-29.4 (effects and
 * emissive slots exceed 1), R-29.5 (the grade), R-29.6 (a map's sun, fog and exposure), R-29.7
 * (the quality switch), R-29.13 (the bright pass drops a non-finite texel). R-29.8 (the number
 * atlas) is in `number-atlas.test.ts`.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  Color,
  DirectionalLight,
  Fog,
  HalfFloatType,
  NeutralToneMapping,
  type Camera,
  type Object3D,
  type Scene,
  type ShaderMaterial,
} from "three";
import { OutputShader } from "three/examples/jsm/shaders/OutputShader.js";
import { LuminosityHighPassShader } from "three/examples/jsm/shaders/LuminosityHighPassShader.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { FX_CORE_GAIN } from "@/render/effects";
import { materialFor } from "@/render/effects/material";
import { EMISSIVE_GAIN } from "@/render/materials";
import { PRES_RIM_STRENGTH, PRES_TOON_RAMP } from "@/render/models";
import {
  BLOOM_RADIUS,
  BLOOM_STRENGTH,
  BLOOM_THRESHOLD,
  LIGHT_CONFIG,
  LOOT_LIGHT_GAIN,
  POST_MSAA_SAMPLES,
  RENDER_DISTANCE_M,
  VIGNETTE_INNER,
  VIGNETTE_STRENGTH,
  FOG_CONFIG,
  createPostChain,
  createRunRenderer,
  liftAmbient,
  SHADOW_BLEND_EXP,
  patchBrightPass,
  patchOutputShader,
  selectPostPlan,
  type RunRenderer,
} from "@/render/scene";
import { requireMap } from "@/content/maps";
import { createShadowMesh } from "@/render/scene/shadow-mesh";
import { createInstancePool } from "@/render/scene/instance-pool";
import { minAllocatedBytesPerCall } from "../alloc-guard";
import { fake2dContext } from "./fake-2d-context";
import { makeSnapshot } from "./snapshot-fixture";

interface Call {
  readonly target: Object3D;
  readonly mask: number;
  readonly autoClear: boolean;
  readonly material: string;
  readonly uniforms: string;
}

const rec = vi.hoisted(() => ({
  calls: [] as Call[],
  instance: null as null | Record<string, unknown>,
  camera: null as null | Camera,
  record: true,
}));

vi.mock("three", async (importOriginal) => {
  const actual = await importOriginal<typeof import("three")>();
  /** Known members are real; every other method a pass calls is one shared no-op. */
  const noop = (): undefined => undefined;
  class StubWebGLRenderer {
    toneMapping = 0;
    outputColorSpace = "srgb";
    toneMappingExposure = 1;
    autoClear = true;
    readonly capabilities = { getMaxAnisotropy: (): number => 1 };
    readonly info = { autoReset: true, reset: (): void => undefined };
    readonly state = { buffers: { stencil: { setTest: (): void => undefined } } };
    constructor() {
      rec.instance = this as unknown as Record<string, unknown>;
      return new Proxy(this, {
        get: (t, key, receiver) => (key in t ? Reflect.get(t, key, receiver) : noop),
      });
    }
    getPixelRatio(): number {
      return 1;
    }
    getSize<T extends { x: number; y: number }>(out: T): T {
      out.x = 800;
      out.y = 600;
      return out;
    }
    getClearAlpha(): number {
      return 1;
    }
    render(object: Object3D, camera: Camera): void {
      rec.camera = camera;
      if (!rec.record) return;
      const material = (
        object as unknown as { material?: { name?: string; uniforms?: Record<string, unknown> } }
      ).material;
      rec.calls.push({
        uniforms: Object.keys(material?.uniforms ?? {}).join(","),
        target: object,
        mask: camera.layers.mask,
        autoClear: this.autoClear,
        material: material?.name ?? "",
      });
    }
  }
  return { ...actual, WebGLRenderer: StubWebGLRenderer };
});

class StubResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

/** A host whose document hands out a fake WebGL2 context (`software` picks the renderer string). */
function mount(opts: { gl: boolean; software?: boolean; search?: string }): RunRenderer {
  const gl = {
    getExtension: (name: string): unknown =>
      name === "WEBGL_debug_renderer_info" ? { UNMASKED_RENDERER_WEBGL: 1 } : null,
    getParameter: (): string => (opts.software === true ? "SwiftShader" : "Apple M3"),
  };
  const canvas = {
    style: {} as Record<string, string>,
    getContext: (kind: string): unknown =>
      kind === "webgl2" ? (opts.gl ? gl : null) : fake2dContext(),
    remove: () => undefined,
  };
  const view = {
    devicePixelRatio: 1,
    ResizeObserver: StubResizeObserver,
    matchMedia: () => ({ addEventListener: () => undefined, removeEventListener: () => undefined }),
    location: { search: opts.search ?? "" },
  };
  const host = {
    ownerDocument: { defaultView: view, createElement: () => canvas },
    clientWidth: 800,
    clientHeight: 600,
    appendChild: () => undefined,
  } as unknown as HTMLElement;
  return createRunRenderer(host);
}

const snap = (mapId?: string) => ({
  ...makeSnapshot([], { tick: 1, alpha: 1 }),
  ...(mapId === undefined ? {} : { mapId }),
});

const sceneOf = (): Scene =>
  rec.calls.find((c) => (c.target as Scene).isScene === true)!.target as Scene;

beforeEach(() => {
  rec.calls.length = 0;
  rec.record = true;
});

describe("selectPostPlan — R-29.7", () => {
  it("R-29.7: is on for a GPU with WebGL2 and off for software or no WebGL2", () => {
    expect(selectPostPlan({ webgl2: true, software: false, override: null })).toBe(true);
    expect(selectPostPlan({ webgl2: true, software: true, override: null })).toBe(false);
    expect(selectPostPlan({ webgl2: false, software: false, override: null })).toBe(false);
  });
  it("R-29.7: lets ?post=on and ?post=off override, but never without WebGL2", () => {
    expect(selectPostPlan({ webgl2: true, software: true, override: "on" })).toBe(true);
    expect(selectPostPlan({ webgl2: true, software: false, override: "off" })).toBe(false);
    expect(selectPostPlan({ webgl2: false, software: false, override: "on" })).toBe(false);
  });
  it("R-29.7: the renderer follows it: GPU on, software off, forced on, forced off", () => {
    expect(mount({ gl: true }).post!.active).toBe(true);
    expect(mount({ gl: true }).post!.msaaSamples).toBe(POST_MSAA_SAMPLES);
    expect(mount({ gl: true, software: true }).post!.active).toBe(false);
    expect(mount({ gl: true, software: true }).post!.msaaSamples).toBe(0);
    expect(mount({ gl: true, software: true, search: "?post=on" }).post!.active).toBe(true);
    expect(mount({ gl: true, search: "?post=off" }).post!.active).toBe(false);
    expect(mount({ gl: false }).post!.active).toBe(false);
  });
  it("R-29.14: the bloom setting enables and disables the bloom pass itself; with post off it reads false", () => {
    // Record the pass's real `enabled` flag, which the readout and the drawn frame follow.
    const flags = new WeakMap<object, boolean>();
    const bloomPasses: UnrealBloomPass[] = [];
    Object.defineProperty(UnrealBloomPass.prototype, "enabled", {
      configurable: true,
      get(this: UnrealBloomPass) {
        return flags.get(this);
      },
      set(this: UnrealBloomPass, value: boolean) {
        if (!flags.has(this)) bloomPasses.push(this);
        flags.set(this, value);
      },
    });
    try {
      const look = { shakeIntensity: 1, bloom: false, damageNumbers: true, cameraDistance: 1 };
      const on = mount({ gl: true });
      const pass = bloomPasses[bloomPasses.length - 1]!;
      expect(pass.enabled).toBe(true);
      expect(on.post!.bloomOn).toBe(true);
      on.setLook!(look);
      expect(pass.enabled).toBe(false);
      expect(on.post!.bloomOn).toBe(false);
      on.setLook!({ ...look, bloom: true });
      expect(pass.enabled).toBe(true);
      expect(on.post!.bloomOn).toBe(true);
      const off = mount({ gl: true, search: "?post=off" });
      off.setLook!({ ...look, bloom: true });
      expect(off.post!.bloomOn).toBe(false);
    } finally {
      delete (UnrealBloomPass.prototype as unknown as Record<string, unknown>)["enabled"];
    }
  });
  it("R-29.1: the renderer is tone mapped with Neutral whether or not post is on", () => {
    mount({ gl: true });
    expect(rec.instance!.toneMapping).toBe(NeutralToneMapping);
    mount({ gl: false });
    expect(rec.instance!.toneMapping).toBe(NeutralToneMapping);
  });
});

describe("the post chain — R-29.1, R-29.2, R-29.3", () => {
  const renderer = (): Parameters<typeof createPostChain>[0] =>
    new (class {
      getSize = <T extends { x: number; y: number }>(o: T): T => {
        o.x = 640;
        o.y = 360;
        return o;
      };
      getPixelRatio = (): number => 1;
    })() as never;

  it("R-29.1: orders scene, bloom, output, into a multisampled half-float target", () => {
    const chain = createPostChain(renderer(), {} as Scene, {} as Camera);
    const passes = chain.composer.passes;
    expect(passes).toHaveLength(3);
    expect(passes[0]!.constructor.name).toBe("ScenePass");
    expect(passes[1]).toBeInstanceOf(UnrealBloomPass);
    expect(passes[2]).toBeInstanceOf(OutputPass);
    expect(chain.target.samples).toBe(POST_MSAA_SAMPLES);
    expect(chain.target.texture.type).toBe(HalfFloatType);
    // Only the scene's target is multisampled: the bloom blends into the composer's own buffer.
    expect(chain.composer.renderTarget1.samples).toBe(0);
    expect(chain.composer.renderTarget2.samples).toBe(0);
    chain.dispose();
  });
  it("R-29.2, R-29.3: carries the bloom and vignette constants", () => {
    const chain = createPostChain(renderer(), {} as Scene, {} as Camera);
    expect(chain.bloom.threshold).toBe(BLOOM_THRESHOLD);
    expect(chain.bloom.strength).toBe(BLOOM_STRENGTH);
    expect(chain.bloom.radius).toBe(BLOOM_RADIUS);
    const v = chain.output.uniforms.uVignette!.value as { x: number; y: number };
    expect([v.x, v.y]).toEqual([VIGNETTE_STRENGTH, VIGNETTE_INNER]);
    expect(chain.output.material.fragmentShader).toContain("uVignette");
    chain.dispose();
  });
  it("R-29.1: resizes every target and frees them on dispose", () => {
    const chain = createPostChain(renderer(), {} as Scene, {} as Camera);
    chain.setSize(1000, 500);
    expect([chain.target.width, chain.target.height]).toEqual([1000, 500]);
    expect([chain.composer.renderTarget2.width, chain.composer.renderTarget2.height]).toEqual([
      1000, 500,
    ]);
    expect(chain.bloom.renderTargetBright.width).toBe(500);
    let disposed = 0;
    for (const t of [
      chain.composer.renderTarget1,
      chain.composer.renderTarget2,
      chain.bloom.renderTargetBright,
      chain.target,
    ]) {
      t.addEventListener("dispose", () => {
        disposed += 1;
      });
    }
    chain.dispose();
    expect(disposed).toBe(4);
  });
  it("R-29.3: patches the stock output shader before tone mapping, and refuses a shader it does not know", () => {
    const patched = patchOutputShader(OutputShader.fragmentShader);
    expect(patched.indexOf("uVignette.x")).toBeGreaterThan(patched.indexOf("texture2D( tDiffuse"));
    expect(patched.indexOf("uVignette.x")).toBeLessThan(patched.indexOf("NEUTRAL_TONE_MAPPING"));
    expect(() => patchOutputShader("void main() {}")).toThrow(/no longer matches/);
  });
});

describe("the bright pass — R-29.2", () => {
  it("R-29.2: keys on the brightest channel, and refuses a shader it does not know", () => {
    const chain = createPostChain(
      new (class {
        getSize = <T extends { x: number; y: number }>(o: T): T => o;
        getPixelRatio = (): number => 1;
      })() as never,
      {} as Scene,
      {} as Camera,
    );
    const shader = chain.bloom.materialHighPassFilter.fragmentShader;
    expect(shader).toContain("max( texel.r, max( texel.g, texel.b ) )");
    expect(shader).not.toContain("luminance( texel.xyz )");
    expect(() => patchBrightPass("void main() {}")).toThrow(/no longer matches/);
    chain.dispose();
  });

  it("R-29.13: a non-finite texel enters the bloom as black, before anything reads it", () => {
    const shader = patchBrightPass(LuminosityHighPassShader.fragmentShader);
    const read = shader.indexOf("vec4 texel = texture2D( tDiffuse, vUv );");
    // Exponent bits all ones = NaN or infinity; isnan/isinf may fold to false under fast math.
    const guard = shader.indexOf(
      "if ( any( equal( floatBitsToUint( texel ) & 0x7f800000u, uvec4( 0x7f800000u ) ) ) ) texel = vec4( 0.0 );",
    );
    expect(shader).not.toMatch(/isnan|isinf/);
    expect(read).toBeGreaterThanOrEqual(0);
    expect(guard).toBeGreaterThan(read);
    expect(shader.indexOf("max( texel.r", guard)).toBeGreaterThan(guard);
    expect(() => patchBrightPass("float v = luminance( texel.xyz );")).toThrow(/no longer matches/);
  });
});

describe("a frame with post on — R-29.1", () => {
  it("R-29.1: draws the scene, then bloom, then the output pass, then the numbers alone past it", () => {
    const r = mount({ gl: true });
    r.draw(snap(), 0.016, null);
    const calls = rec.calls;
    expect((calls[0]!.target as Scene).isScene).toBe(true);
    expect(calls[0]!.mask).toBe(1);
    const last = calls[calls.length - 1]!;
    expect((last.target as Scene).isScene).toBe(true);
    expect(last.mask).toBe(2);
    expect(last.autoClear).toBe(false);
    const quads = calls.slice(1, -1);
    const bloomFirst = quads.findIndex((c) => c.uniforms.includes("luminosityThreshold"));
    const outputAt = quads.findIndex((c) => c.material === "OutputShader");
    expect(bloomFirst).toBeGreaterThanOrEqual(0);
    expect(outputAt).toBe(quads.length - 1);
    expect(outputAt).toBeGreaterThan(bloomFirst);
    // The camera ends with both layers on, as it began.
    expect(rec.camera!.layers.mask).toBe(3);
    r.dispose();
  });
  it("R-29.1: draws everything in one pass with post off, numbers included", () => {
    const r = mount({ gl: true, software: true });
    r.draw(snap(), 0.016, null);
    expect(rec.calls).toHaveLength(1);
    expect(rec.calls[0]!.mask).toBe(3);
    r.dispose();
  });
  it("R-29.1: allocates next to nothing per frame through the whole chain", () => {
    const r = mount({ gl: true });
    const s = snap();
    rec.record = false;
    expect(minAllocatedBytesPerCall(() => r.draw(s, 0.016, null), 200)).toBeLessThan(2048);
    rec.record = true;
    r.dispose();
  });
});

describe("the map look — R-29.6", () => {
  const sunOf = (scene: Scene): DirectionalLight =>
    scene.children[0]!.children.find(
      (o) => (o as DirectionalLight).isDirectionalLight,
    ) as DirectionalLight;

  it("R-29.6: Verdant Wilds uses the defaults", () => {
    const r = mount({ gl: false });
    r.draw(snap(), 0.016, null);
    const scene = sceneOf();
    const fog = scene.fog as Fog;
    expect(fog.near).toBeCloseTo(RENDER_DISTANCE_M * FOG_CONFIG.nearFraction);
    expect(fog.far).toBeCloseTo(RENDER_DISTANCE_M * FOG_CONFIG.farFraction);
    expect(rec.instance!.toneMappingExposure).toBe(LIGHT_CONFIG.exposureDefault);
    const d = sunOf(scene).position.clone().normalize();
    expect(d.y).toBeGreaterThan(0.8);
    r.dispose();
  });
  it("R-29.6: Ashen Highlands applies its sun direction, fog range and exposure, and Verdant restores its own", () => {
    const ashen = requireMap("map_ashen_highlands").worldLighting!;
    const r = mount({ gl: false });
    r.draw(snap("map_ashen_highlands"), 0.016, null);
    const scene = sceneOf();
    const fog = scene.fog as Fog;
    expect([fog.near, fog.far]).toEqual([ashen.fogNearM, ashen.fogFarM]);
    expect(rec.instance!.toneMappingExposure).toBe(ashen.exposure);
    const sun = sunOf(scene).position.clone().normalize();
    const travel = { x: ashen.sunDir.x, y: ashen.sunDir.y, z: ashen.sunDir.z };
    const len = Math.hypot(travel.x, travel.y, travel.z);
    expect(sun.x).toBeCloseTo(-travel.x / len);
    expect(sun.y).toBeCloseTo(-travel.y / len);
    expect(sun.z).toBeCloseTo(-travel.z / len);
    expect(sunOf(scene).color.getHex()).toBe(new Color(ashen.sunColorHex).getHex());
    r.draw(snap("map_verdant_wilds"), 0.016, null);
    expect(rec.instance!.toneMappingExposure).toBe(LIGHT_CONFIG.exposureDefault);
    expect((scene.fog as Fog).far).toBeCloseTo(RENDER_DISTANCE_M * FOG_CONFIG.farFraction);
    r.dispose();
  });
});

describe("HDR and the grade — R-29.4, R-29.5", () => {
  it("R-29.4: effect cores output above 1, bodies are not scaled", () => {
    const glow = materialFor("glow", {} as never) as ShaderMaterial;
    const solid = materialFor("orb", {} as never) as ShaderMaterial;
    expect(glow.uniforms.uCore!.value).toBe(FX_CORE_GAIN);
    expect(solid.uniforms.uCore!.value).toBe(FX_CORE_GAIN);
    expect(FX_CORE_GAIN).toBeGreaterThan(1);
    // Only the cores pass 1: no blanket gain on the effect's colour.
    expect(glow.fragmentShader).not.toContain("outc.rgb *= uGain");
    expect(glow.fragmentShader).toContain("(uCore - 1.0) * hotCore");
    expect(glow.vertexShader).toContain("srgbToLinear(instanceColor)");
    expect(glow.toneMapped).toBe(true);
  });
  it("R-29.4: emissive and loot light scale above 1, so they pass the bloom threshold", () => {
    expect(EMISSIVE_GAIN).toBeGreaterThan(1);
    expect(LOOT_LIGHT_GAIN).toBeGreaterThan(1);
  });
  it("R-29.5: a fully lit mid-tone albedo stays under the bloom threshold; shadow is clearly darker", () => {
    const pi = Math.PI;
    const lit =
      (LIGHT_CONFIG.keyIntensity * PRES_TOON_RAMP[2]! + LIGHT_CONFIG.hemisphereIntensity) / pi;
    const shadow =
      (LIGHT_CONFIG.keyIntensity * PRES_TOON_RAMP[0]! + LIGHT_CONFIG.hemisphereIntensity) / pi;
    const midAlbedo = 0.7;
    expect(midAlbedo * lit).toBeLessThan(BLOOM_THRESHOLD);
    expect(shadow / lit).toBeLessThan(0.6);
    expect(PRES_TOON_RAMP).toEqual([0.3, 0.65, 1.0]);
    expect(PRES_RIM_STRENGTH).toBe(0.35);
    // A cooler ambient: blue leads red.
    const sky = new Color(LIGHT_CONFIG.hemisphereSkyHex);
    expect(sky.b).toBeGreaterThan(sky.r);
  });
});

describe("the shadow blend and the ambient floor — R-29.10, R-29.11", () => {
  const patched = (linear: boolean): string => {
    const mesh = createShadowMesh(createInstancePool(4), linear);
    const shader = { fragmentShader: "#include <color_fragment>\n" } as never as {
      fragmentShader: string;
    };
    (mesh.mesh.material as unknown as { onBeforeCompile: (s: unknown) => void }).onBeforeCompile(
      shader,
    );
    mesh.dispose();
    return shader.fragmentShader;
  };
  it("R-29.10: re-weights the shadow alpha with post on and leaves it alone with post off", () => {
    expect(patched(true)).toContain(`pow( 1.0 - diffuseColor.a, ${SHADOW_BLEND_EXP.toFixed(1)} )`);
    expect(patched(false)).not.toContain("pow(");
    // The re-weighted disc is darker where the old one was: 0.45 → 0.74.
    expect(1 - (1 - 0.45) ** SHADOW_BLEND_EXP).toBeGreaterThan(0.7);
  });
  it("R-29.11: lifts a dark ambient to the floor with its hue, and leaves a bright one", () => {
    const rust = new Color(requireMap("map_ashen_highlands").worldLighting!.ambientColorHex);
    const hue = rust.r / rust.g;
    const lifted = liftAmbient(rust.clone());
    const luma = (c: Color): number => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    expect(luma(rust)).toBeLessThan(LIGHT_CONFIG.ambientLumaFloor);
    expect(luma(lifted)).toBeCloseTo(LIGHT_CONFIG.ambientLumaFloor, 5);
    expect(lifted.r / lifted.g).toBeCloseTo(hue, 5);
    const sky = new Color(LIGHT_CONFIG.hemisphereSkyHex);
    expect(liftAmbient(sky.clone()).getHex()).toBe(sky.getHex());
  });
  it("R-29.11: Ashen's hemisphere in the scene is at the floor", () => {
    const r = mount({ gl: false });
    r.draw(snap("map_ashen_highlands"), 0.016, null);
    const hemi = sceneOf().children[0]!.children.find(
      (o) => (o as { isHemisphereLight?: boolean }).isHemisphereLight === true,
    ) as unknown as { color: Color };
    const luma = 0.2126 * hemi.color.r + 0.7152 * hemi.color.g + 0.0722 * hemi.color.b;
    expect(luma).toBeCloseTo(LIGHT_CONFIG.ambientLumaFloor, 5);
    r.dispose();
  });
});
