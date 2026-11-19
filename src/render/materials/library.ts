/**
 * `render/materials/library` — the shared material set built from the registry (`09` §10.13). L4.
 * Building a material or a texture needs no GL context, so the library is built headless.
 *
 * - One `MeshToonMaterial` per registry row, built once and shared by every mesh that binds
 *   the id: a horde lane draws thousands of instances through one material, never a clone.
 * - One detail texture per pattern, shared by every row that names it.
 * - The geometry carries no UVs (`09` §11.11), so the detail texture is projected from the
 *   object-space position on the three axes and blended by the object-space normal. On an
 *   instanced model the pattern therefore travels with the model; on the floor and the box
 *   set, whose object space is the world, it stays put.
 * - The detail factor `1 + strength × (2t − 1)` multiplies the diffuse colour after the
 *   vertex and instance colours, so the tint lane and the hit flash still apply; the glow
 *   adds `glow × diffuse` to the emission, so a glowing surface keeps its own hue.
 * - The body material comes from the caller (`render/scene/toon`: ramp and rim), and the
 *   detail patch runs after the caller's own `onBeforeCompile`.
 */

import type { DataTexture, MeshToonMaterial, WebGLProgramParametersWithUniforms } from "three";
import { MATERIAL_DEFS, MATERIAL_IDS, type MaterialDef, type MaterialId } from "./registry";
import { DETAIL_PATTERNS, createDetailTexture, type DetailPattern } from "./textures";

const DETAIL_VERTEX_DECL = "varying vec3 vDetailPos;\nvarying vec3 vDetailNormal;\nvoid main() {";
const DETAIL_VERTEX = `#include <begin_vertex>
	vDetailPos = position;
	vDetailNormal = normal;`;

const DETAIL_FRAGMENT_DECL = `#ifdef HZ_DETAIL_MAP
uniform sampler2D uDetailMap;
uniform float uDetailScale;
uniform float uDetailStrength;
varying vec3 vDetailPos;
varying vec3 vDetailNormal;
#endif
uniform float uDetailGlow;
void main() {`;

const DETAIL_FRAGMENT = `#include <color_fragment>
	#ifdef HZ_DETAIL_MAP
	{
		vec3 detailW = abs( normalize( vDetailNormal ) );
		detailW = detailW * detailW * detailW * detailW;
		detailW /= ( detailW.x + detailW.y + detailW.z + 1e-5 );
		vec3 detailP = vDetailPos * uDetailScale;
		float detailT = texture2D( uDetailMap, detailP.zy ).r * detailW.x
			+ texture2D( uDetailMap, detailP.xz ).r * detailW.y
			+ texture2D( uDetailMap, detailP.xy ).r * detailW.z;
		diffuseColor.rgb *= 1.0 + uDetailStrength * ( detailT * 2.0 - 1.0 );
	}
	#endif`;

/** `R-29.4` `EMISSIVE_GAIN`: how far a glow or emissive slot's light is scaled, so it can pass 1 and bloom. */
export const EMISSIVE_GAIN = 2.0;

const GLOW_FRAGMENT = `#include <emissivemap_fragment>
	totalEmissiveRadiance += diffuseColor.rgb * uDetailGlow * ${EMISSIVE_GAIN.toFixed(1)};`;

/**
 * Patch a toon shader with `def`'s detail projection and glow. Exported so a headless test
 * can run it on the stock shader text.
 */
export function patchDetailShader(
  shader: Pick<
    WebGLProgramParametersWithUniforms,
    "uniforms" | "vertexShader" | "fragmentShader" | "defines"
  >,
  def: MaterialDef,
  map: DataTexture | null,
): void {
  shader.uniforms.uDetailGlow = { value: def.glow };
  let fragment = shader.fragmentShader
    .replace("void main() {", DETAIL_FRAGMENT_DECL)
    .replace("#include <emissivemap_fragment>", GLOW_FRAGMENT);
  if (map !== null) {
    shader.defines = { ...shader.defines, HZ_DETAIL_MAP: "" };
    shader.uniforms.uDetailMap = { value: map };
    shader.uniforms.uDetailScale = { value: 1 / def.tileM };
    shader.uniforms.uDetailStrength = { value: def.strength };
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", DETAIL_VERTEX_DECL)
      .replace("#include <begin_vertex>", DETAIL_VERTEX);
    fragment = fragment.replace("#include <color_fragment>", DETAIL_FRAGMENT);
  }
  shader.fragmentShader = fragment;
}

/** The shared materials and textures. */
export interface MaterialLibrary {
  /** The one shared material of `id`. */
  get(id: MaterialId): MeshToonMaterial;
  /** The detail textures, one per pattern. */
  readonly textures: readonly DataTexture[];
  /** Decoded bytes of every detail texture, mip chain included (`13` §7.6 accounting). */
  readonly textureBytes: number;
  /** Free every material and texture the library built. The caller's ramp is not freed. */
  dispose(): void;
}

/**
 * Build every registry row once. `makeBody` returns a fresh body material (vertex colours,
 * ramp, rim); the library adds the row's detail and glow to it.
 */
export function createMaterialLibrary(makeBody: () => MeshToonMaterial): MaterialLibrary {
  const textureByPattern = {} as Record<DetailPattern, DataTexture>;
  const textures: DataTexture[] = [];
  let textureBytes = 0;
  for (const pattern of DETAIL_PATTERNS) {
    const texture = createDetailTexture(pattern);
    textureByPattern[pattern] = texture;
    textures.push(texture);
    // One byte per texel (`RedFormat`), summed over the full mip chain down to 1×1.
    for (let w = texture.image.width, h = texture.image.height; ; w >>= 1, h >>= 1) {
      textureBytes += Math.max(1, w) * Math.max(1, h);
      if (w <= 1 && h <= 1) break;
    }
  }

  const materials = {} as Record<MaterialId, MeshToonMaterial>;
  for (const id of MATERIAL_IDS) {
    const def = MATERIAL_DEFS[id];
    const map = def.pattern === null ? null : textureByPattern[def.pattern];
    const material = makeBody();
    material.name = id;
    material.userData.detailMap = map;
    const baseCompile = material.onBeforeCompile;
    const baseKey = material.customProgramCacheKey();
    material.onBeforeCompile = (shader, renderer): void => {
      baseCompile.call(material, shader, renderer);
      patchDetailShader(shader, def, map);
    };
    // Rows with the same feature set share one program; uniforms carry the per-row values.
    const key = `${baseKey}|detail:${map === null ? 0 : 1}`;
    material.customProgramCacheKey = (): string => key;
    materials[id] = material;
  }

  return {
    get: (id) => materials[id],
    textures,
    textureBytes,
    dispose(): void {
      for (const id of MATERIAL_IDS) materials[id].dispose();
      for (const texture of textures) texture.dispose();
    },
  };
}
