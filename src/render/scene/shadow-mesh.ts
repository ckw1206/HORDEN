/**
 * `render/scene/shadow-mesh` — the blob shadow mesh of `R-28.1`. L4: the three.js half of
 * the shadow lane; the discs themselves are written by the snapshot bridge.
 *
 * One `InstancedMesh` of one unit disc lying on the ground, drawn in one call. Its material is
 * flat black with a soft radial alpha texture, depth writes off and a small polygon offset, so
 * a disc neither writes depth over a decal nor fights the ground. The instance colour's red
 * channel is the disc's opacity (the shader multiplies it into the alpha), which lets the
 * bridge fade each disc with its height without a second attribute.
 */

import {
  DataTexture,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  LinearFilter,
  MeshBasicMaterial,
  PlaneGeometry,
  RGBAFormat,
  UnsignedByteType,
} from "three";
import { SHADOW_BLEND_EXP } from "./scene-config";
import { COLOR_FLOATS, MATRIX_FLOATS, type InstancePool } from "./instance-pool";

/** Edge of the radial alpha texture, texels. */
const TEXTURE_PX = 64;

/**
 * `R-29.10`: a disc blended in linear light (the post chain's target) reads lighter than the same
 * alpha blended in the sRGB framebuffer, because black over a mid grey loses less of its
 * brightness once encoded. The exponent re-weights the alpha so the disc reads as dark as before:
 * `1 - (1 - a)^SHADOW_BLEND_EXP`.
 */
const LINEAR_BLEND_FRAGMENT = `\n\tdiffuseColor.a = 1.0 - pow( 1.0 - diffuseColor.a, ${SHADOW_BLEND_EXP.toFixed(1)} );`;

/** The shadow mesh and what it owns. */
export interface ShadowMesh {
  readonly mesh: InstancedMesh;
  /** Show the first `live` discs of the pool; marks the attributes for upload. */
  sync(live: number): void;
  dispose(): void;
}

/** The radial alpha texture: opaque in the middle, soft to nothing at the rim. */
function createDiscTexture(): DataTexture {
  const data = new Uint8Array(TEXTURE_PX * TEXTURE_PX * 4);
  const half = (TEXTURE_PX - 1) / 2;
  for (let y = 0; y < TEXTURE_PX; y += 1) {
    for (let x = 0; x < TEXTURE_PX; x += 1) {
      const d = Math.hypot(x - half, y - half) / half;
      // A flat core out to 40% of the radius, easing to nothing at the rim: the disc reads
      // as a pool of shade, not a smudge, and the edge stays soft.
      const t = d >= 1 ? 0 : d <= 0.4 ? 1 : (1 - d) / 0.6;
      const a = t * t * (3 - 2 * t);
      data[(y * TEXTURE_PX + x) * 4 + 3] = Math.round(255 * a);
    }
  }
  const texture = new DataTexture(data, TEXTURE_PX, TEXTURE_PX, RGBAFormat, UnsignedByteType);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Build the mesh over `pool`'s matrices and colours. */
export function createShadowMesh(pool: InstancePool, linearBlend: boolean): ShadowMesh {
  const geometry = new PlaneGeometry(2, 2);
  geometry.rotateX(-Math.PI / 2);
  const texture = createDiscTexture();
  const material = new MeshBasicMaterial({
    color: 0x000000,
    map: texture,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  material.onBeforeCompile = (shader): void => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <color_fragment>",
      `#include <color_fragment>\n\tdiffuseColor.a *= vColor.r;\n\tdiffuseColor.rgb = vec3( 0.0 );${linearBlend ? LINEAR_BLEND_FRAGMENT : ""}`,
    );
  };
  material.customProgramCacheKey = (): string =>
    linearBlend ? "horden-blob-shadow-linear" : "horden-blob-shadow";
  const mesh = new InstancedMesh(geometry, material, pool.capacity);
  mesh.instanceMatrix = new InstancedBufferAttribute(pool.matrices, MATRIX_FLOATS);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.instanceColor = new InstancedBufferAttribute(pool.colors, COLOR_FLOATS);
  mesh.instanceColor.setUsage(DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.visible = false;
  // Before every other transparent object, so a decal or an effect over a disc blends on top.
  mesh.renderOrder = -1;
  // One retained upload range per attribute, re-pushed after `three` clears it (no allocation).
  const matrixRange = { start: 0, count: 0 };
  const colorRange = { start: 0, count: 0 };
  return {
    mesh,
    sync(live: number): void {
      mesh.count = live;
      mesh.visible = live > 0;
      if (live === 0) return;
      matrixRange.count = live * MATRIX_FLOATS;
      colorRange.count = live * COLOR_FLOATS;
      const mr = mesh.instanceMatrix.updateRanges;
      if (mr.length === 0) mr.push(matrixRange);
      mesh.instanceMatrix.needsUpdate = true;
      const cr = mesh.instanceColor!.updateRanges;
      if (cr.length === 0) cr.push(colorRange);
      mesh.instanceColor!.needsUpdate = true;
    },
    dispose(): void {
      mesh.dispose();
      geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}
