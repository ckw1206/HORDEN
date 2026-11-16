import { describe, expect, it } from "vitest";
import {
  BackSide,
  Color,
  MeshBasicMaterial,
  MeshToonMaterial,
  NearestFilter,
  NoColorSpace,
  ShaderLib,
} from "three";
import {
  PALETTE_LINEAR,
  PRES_RIM_STRENGTH,
  PRES_TOON_BANDS,
  PRES_TOON_RAMP,
} from "@/render/models";
import {
  createGradientMap,
  createOutlineMaterial,
  createToonMaterial,
  patchRimShader,
  tokenColor,
} from "@/render/scene";

const TOON_FRAGMENT = ShaderLib.toon!.fragmentShader;

/** 09 §10.9 (toon shading, rim, outline material), 09 §10.10 (PRES_TOON_BANDS, PRES_RIM_STRENGTH). */
describe("toon gradient map — 09 §10.9", () => {
  it("has PRES_TOON_BANDS texels with the ramp's values, dark to light", () => {
    const map = createGradientMap();
    expect(PRES_TOON_BANDS).toBe(3);
    expect(map.image.width).toBe(PRES_TOON_BANDS);
    expect(map.image.height).toBe(1);
    const texels = Array.from(map.image.data as Uint8Array);
    expect(texels).toHaveLength(PRES_TOON_BANDS);
    expect(texels).toEqual(PRES_TOON_RAMP.map((v) => Math.round(v * 255)));
    for (let i = 1; i < texels.length; i += 1) expect(texels[i]!).toBeGreaterThan(texels[i - 1]!);
  });

  it("is nearest-filtered, without mipmaps and in no colour space, as gradientMap requires", () => {
    const map = createGradientMap();
    expect(map.minFilter).toBe(NearestFilter);
    expect(map.magFilter).toBe(NearestFilter);
    expect(map.generateMipmaps).toBe(false);
    expect(map.colorSpace).toBe(NoColorSpace);
  });
});

describe("toon body material — 09 §10.9", () => {
  it("is a MeshToonMaterial reading vertex colours through the ramp", () => {
    const map = createGradientMap();
    const material = createToonMaterial(map);
    expect(material).toBeInstanceOf(MeshToonMaterial);
    expect(material.vertexColors).toBe(true);
    expect(material.gradientMap).toBe(map);
  });

  it("adds a rim term in sun_warm at PRES_RIM_STRENGTH to the toon fragment stage", () => {
    const material = createToonMaterial(createGradientMap());
    const shader = {
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: ShaderLib.toon!.vertexShader,
      fragmentShader: TOON_FRAGMENT,
    };
    const stock = shader.fragmentShader;
    expect(stock).toContain("#include <opaque_fragment>");
    // `onBeforeCompile` receives the program parameters; only these two fields are read.
    (material.onBeforeCompile as unknown as (s: typeof shader) => void)(shader);
    expect(shader.fragmentShader).not.toBe(stock);
    expect(shader.fragmentShader).toContain("uniform float uRimStrength;");
    expect(shader.fragmentShader).toContain("outgoingLight += uRimColor");
    // The rim lands before the output stage, after the lighting sums outgoingLight.
    expect(shader.fragmentShader.indexOf("outgoingLight += uRimColor")).toBeGreaterThan(
      shader.fragmentShader.indexOf("vec3 outgoingLight ="),
    );
    expect(shader.fragmentShader.indexOf("outgoingLight += uRimColor")).toBeLessThan(
      shader.fragmentShader.indexOf("#include <opaque_fragment>"),
    );
    expect(shader.uniforms.uRimStrength!.value).toBe(PRES_RIM_STRENGTH);
    const rim = shader.uniforms.uRimColor!.value as Color;
    expect(rim.r).toBeCloseTo(PALETTE_LINEAR.sun_warm[0], 6);
    expect(rim.g).toBeCloseTo(PALETTE_LINEAR.sun_warm[1], 6);
  });

  it("takes the strength it is given and leaves three's own shader library untouched", () => {
    const shader = {
      uniforms: {} as Record<string, { value: unknown }>,
      fragmentShader: TOON_FRAGMENT,
    };
    patchRimShader(shader, new Color(1, 1, 1), 0.5);
    expect(shader.uniforms.uRimStrength!.value).toBe(0.5);
    expect(shader.fragmentShader).toContain("uRimStrength");
    expect(ShaderLib.toon!.fragmentShader).not.toContain("uRimStrength");
  });
});

describe("outline material — 09 §10.9", () => {
  it("draws back faces in ink", () => {
    const material = createOutlineMaterial();
    expect(material).toBeInstanceOf(MeshBasicMaterial);
    expect(material.side).toBe(BackSide);
    const ink = tokenColor("ink");
    expect(material.color.r).toBeCloseTo(ink.r, 6);
    expect(material.color.g).toBeCloseTo(PALETTE_LINEAR.ink[1], 6);
    expect(material.vertexColors).toBe(false);
  });
});
