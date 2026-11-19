/**
 * The material library (`09` §10.13): the procedural detail textures, the registry, the
 * shader patch and the shared-material contract. Headless: textures and materials need no GL.
 *
 * Rules protected: `09` §10.13 (one shared material per id, one texture per pattern, the
 * detail factor averages 1 so the §10.8 palette colour is kept, seamless tiling, disposal),
 * `09` §10.10 (`PRES_DETAIL_TEX_PX`), `13` §7.6 (texture memory and per-texture resolution).
 */
import { describe, expect, it } from "vitest";
import {
  LinearMipmapLinearFilter,
  Material,
  MeshToonMaterial,
  NoColorSpace,
  RepeatWrapping,
  ShaderLib,
  Texture,
} from "three";
import {
  EMISSIVE_GAIN,
  DETAIL_PATTERNS,
  MATERIAL_DEFS,
  MATERIAL_IDS,
  PRES_DETAIL_TEX_PX,
  buildPatternTexels,
  createDetailTexture,
  createMaterialLibrary,
  patchDetailShader,
  samplePattern,
  type MaterialId,
} from "@/render/materials";
import {
  createGradientMap,
  createToonMaterial,
  LANE_MATERIAL,
  REGION_TERRAIN,
} from "@/render/scene";
import { VISUALS } from "@/render/scene";
import { VERDANT_REGION_ORDER } from "@/content/maps/verdant_wilds";

/** `13` §7.6: the Low tier's decoded texture ceiling and the per-texture edge limit. */
const LOW_TEXTURE_BUDGET_BYTES = 64 * 1024 * 1024;
const MAX_TEXTURE_EDGE = 2048;

type Shader = Parameters<typeof patchDetailShader>[0];

function stockToonShader(): Shader {
  return {
    uniforms: {},
    defines: {},
    vertexShader: ShaderLib.toon!.vertexShader,
    fragmentShader: ShaderLib.toon!.fragmentShader,
  } as unknown as Shader;
}

function mean(bytes: Uint8Array): number {
  let sum = 0;
  for (const b of bytes) sum += b;
  return sum / bytes.length;
}

describe("detail textures — 09 §10.13", () => {
  it.each(DETAIL_PATTERNS)("%s: PRES_DETAIL_TEX_PX square, mean one half, full range", (p) => {
    const texels = buildPatternTexels(p);
    expect(texels).toHaveLength(PRES_DETAIL_TEX_PX * PRES_DETAIL_TEX_PX);
    expect(PRES_DETAIL_TEX_PX).toBeLessThanOrEqual(MAX_TEXTURE_EDGE);
    // Normalised about the mean: the factor 1 + s(2t − 1) averages 1, keeping the palette colour.
    expect(Math.abs(mean(texels) - 127.5)).toBeLessThan(1);
    expect(Math.min(...texels) === 0 || Math.max(...texels) === 255).toBe(true);
    // Not flat: a real pattern has spread.
    expect(Math.max(...texels) - Math.min(...texels)).toBeGreaterThan(100);
  });

  it.each(DETAIL_PATTERNS)("%s: is a pure function of the pattern", (p) => {
    expect(buildPatternTexels(p)).toEqual(buildPatternTexels(p));
  });

  it.each(DETAIL_PATTERNS)("%s: tiles seamlessly (period 1 on both axes)", (p) => {
    for (const [x, y] of [
      [0.1, 0.3],
      [0.77, 0.05],
      [0.5, 0.91],
    ] as const) {
      expect(samplePattern(p, x + 1, y)).toBeCloseTo(samplePattern(p, x, y), 9);
      expect(samplePattern(p, x, y + 1)).toBeCloseTo(samplePattern(p, x, y), 9);
    }
    // The texel seam is no harsher than the interior: compare the wrap column with neighbours.
    const n = PRES_DETAIL_TEX_PX;
    const t = buildPatternTexels(p);
    let seam = 0;
    let inner = 0;
    for (let y = 0; y < n; y += 1) {
      seam += Math.abs(t[y * n + n - 1]! - t[y * n]!);
      inner += Math.abs(t[y * n + n / 2]! - t[y * n + n / 2 - 1]!);
    }
    expect(seam).toBeLessThan(inner * 2 + n * 4);
  });

  it("gives each pattern its own texels", () => {
    const all = DETAIL_PATTERNS.map((p) => buildPatternTexels(p).join(","));
    expect(new Set(all).size).toBe(DETAIL_PATTERNS.length);
  });

  it("is a repeat-wrapped, mipmapped factor texture in no colour space", () => {
    const texture = createDetailTexture("grain");
    expect(texture.wrapS).toBe(RepeatWrapping);
    expect(texture.wrapT).toBe(RepeatWrapping);
    expect(texture.minFilter).toBe(LinearMipmapLinearFilter);
    expect(texture.generateMipmaps).toBe(true);
    expect(texture.colorSpace).toBe(NoColorSpace);
    texture.dispose();
  });
});

describe("material registry — 09 §10.13", () => {
  it.each(MATERIAL_IDS)("%s: a valid row", (id) => {
    const def = MATERIAL_DEFS[id];
    expect(def.tileM).toBeGreaterThan(0);
    expect(def.strength).toBeGreaterThanOrEqual(0);
    expect(def.strength).toBeLessThan(1);
    expect(def.glow).toBeGreaterThanOrEqual(0);
    expect(def.glow).toBeLessThanOrEqual(1);
    if (def.pattern !== null) expect(DETAIL_PATTERNS).toContain(def.pattern);
    else expect(def.strength).toBe(0);
  });

  it("binds every lane class and every region to a registry id", () => {
    for (const visual of VISUALS) expect(MATERIAL_IDS).toContain(LANE_MATERIAL[visual.cls]);
    for (const region of VERDANT_REGION_ORDER)
      expect(MATERIAL_IDS).toContain(REGION_TERRAIN[region]);
    // Each region has its own ground look.
    const terrains = VERDANT_REGION_ORDER.map((r) => REGION_TERRAIN[r]);
    expect(new Set(terrains).size).toBe(terrains.length);
  });
});

describe("patchDetailShader — 09 §10.13", () => {
  it("projects the detail map from object space after the vertex and instance colours", () => {
    const shader = stockToonShader();
    const map = createDetailTexture("cells");
    patchDetailShader(shader, MATERIAL_DEFS["terrain.sanctum"], map);
    expect(shader.defines).toHaveProperty("HZ_DETAIL_MAP");
    expect(shader.uniforms.uDetailMap!.value).toBe(map);
    expect(shader.uniforms.uDetailScale!.value).toBeCloseTo(
      1 / MATERIAL_DEFS["terrain.sanctum"].tileM,
    );
    expect(shader.uniforms.uDetailStrength!.value).toBe(MATERIAL_DEFS["terrain.sanctum"].strength);
    expect(shader.vertexShader).toContain("vDetailPos = position;");
    expect(shader.vertexShader.indexOf("varying vec3 vDetailPos;")).toBeLessThan(
      shader.vertexShader.indexOf("void main() {"),
    );
    const f = shader.fragmentShader;
    expect(f.indexOf("diffuseColor.rgb *= 1.0 + uDetailStrength")).toBeGreaterThan(
      f.indexOf("#include <color_fragment>"),
    );
    expect(f.indexOf("diffuseColor.rgb *= 1.0 + uDetailStrength")).toBeLessThan(
      f.indexOf("#include <emissivemap_fragment>"),
    );
    expect(f).toContain(
      `totalEmissiveRadiance += diffuseColor.rgb * uDetailGlow * ${EMISSIVE_GAIN.toFixed(1)};`,
    );
    map.dispose();
  });

  it("leaves a flat row unsampled but still glowing", () => {
    const shader = stockToonShader();
    const vertex = shader.vertexShader;
    patchDetailShader(shader, MATERIAL_DEFS["vfx.projectile"], null);
    expect(shader.defines).not.toHaveProperty("HZ_DETAIL_MAP");
    expect(shader.uniforms.uDetailMap).toBeUndefined();
    expect(shader.vertexShader).toBe(vertex);
    expect(shader.uniforms.uDetailGlow!.value).toBe(MATERIAL_DEFS["vfx.projectile"].glow);
    expect(shader.fragmentShader).toContain(
      `totalEmissiveRadiance += diffuseColor.rgb * uDetailGlow * ${EMISSIVE_GAIN.toFixed(1)};`,
    );
  });
});

describe("createMaterialLibrary — 09 §10.13", () => {
  function build() {
    const ramp = createGradientMap();
    let made = 0;
    const library = createMaterialLibrary(() => {
      made += 1;
      return createToonMaterial(ramp);
    });
    return { ramp, library, made: () => made };
  }

  it("builds each registry row once and hands out that one material, never a clone", () => {
    const { library, made } = build();
    expect(made()).toBe(MATERIAL_IDS.length);
    const seen = new Set<Material>();
    for (const id of MATERIAL_IDS) {
      const material = library.get(id);
      expect(material).toBeInstanceOf(MeshToonMaterial);
      expect(material.name).toBe(id);
      expect(library.get(id)).toBe(material);
      seen.add(material);
    }
    expect(seen.size).toBe(MATERIAL_IDS.length);
    expect(made()).toBe(MATERIAL_IDS.length);
    library.dispose();
  });

  it("shares one texture per pattern across rows", () => {
    const { library } = build();
    expect(library.textures).toHaveLength(DETAIL_PATTERNS.length);
    const byPattern = new Map<string, unknown>();
    for (const id of MATERIAL_IDS) {
      const pattern = MATERIAL_DEFS[id].pattern;
      const map = library.get(id).userData.detailMap as Texture | null;
      if (pattern === null) {
        expect(map).toBeNull();
        continue;
      }
      expect(library.textures).toContain(map);
      const first = byPattern.get(pattern) ?? map;
      byPattern.set(pattern, first);
      expect(map).toBe(first);
    }
    library.dispose();
  });

  it("stays far inside the 13 §7.6 Low-tier texture ceiling", () => {
    const { library } = build();
    // Measured from the texel data: each base level's bytes, plus its mip chain, where each
    // level halves both edges (a 2×2 block of the level above becomes one texel).
    let measured = 0;
    for (const texture of library.textures) {
      let level = (texture.image.data as Uint8Array).byteLength;
      expect(level).toBe(texture.image.width * texture.image.height);
      for (;;) {
        measured += level;
        if (level <= 1) break;
        level = Math.max(1, level / 4);
      }
    }
    expect(measured).toBeGreaterThan(0);
    expect(library.textureBytes).toBe(measured);
    expect(measured).toBeLessThan(LOW_TEXTURE_BUDGET_BYTES / 1000);
    library.dispose();
  });

  it("keeps the caller's rim patch and adds its own detail and glow", () => {
    const { library } = build();
    const id: MaterialId = "creature.enemy";
    const shader = stockToonShader();
    (library.get(id).onBeforeCompile as unknown as (s: Shader) => void)(shader);
    expect(shader.fragmentShader).toContain("outgoingLight += uRimColor");
    expect(shader.fragmentShader).toContain("uDetailStrength");
    expect(shader.uniforms.uDetailGlow!.value).toBe(MATERIAL_DEFS[id].glow);
    // Rows with the same features share a program; rows without a map do not share with them.
    expect(library.get("creature.enemy").customProgramCacheKey()).toBe(
      library.get("terrain.meadow").customProgramCacheKey(),
    );
    expect(library.get("vfx.projectile").customProgramCacheKey()).not.toBe(
      library.get("terrain.meadow").customProgramCacheKey(),
    );
    library.dispose();
  });

  it("disposes every material and texture it built, and not the caller's ramp", () => {
    const { ramp, library } = build();
    const disposed = new Set<object>();
    const listen = (resource: Material | Texture): void => {
      resource.addEventListener("dispose", () => disposed.add(resource));
    };
    for (const id of MATERIAL_IDS) listen(library.get(id));
    for (const texture of library.textures) listen(texture);
    listen(ramp);
    library.dispose();
    for (const id of MATERIAL_IDS) expect(disposed.has(library.get(id)), id).toBe(true);
    for (const texture of library.textures) expect(disposed.has(texture), texture.name).toBe(true);
    expect(disposed.has(ramp)).toBe(false);
    ramp.dispose();
  });
});
