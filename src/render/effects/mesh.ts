/**
 * `render/effects/mesh` — draws the effect pool as one instanced mesh per primitive
 * (R-25.5, R-25.9: fourteen draw calls, far under `VFX_SKILL_DRAW_CALLS_MAX`). L4, browser
 * (three.js). Geometry is procedural; colour comes from R-25.2's tokens through the instance
 * colour, and opacity, age and flicker through the instance's effect parameters.
 */

import {
  BufferGeometry,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  type ShaderMaterial,
  DataTexture,
  NoColorSpace,
  RedFormat,
  type Texture,
  TextureLoader,
  UnsignedByteType,
} from "three";
import { ESSENCE_WISP_LIVE_MAX, WISP_TRAIL_ORBS, type WispPool } from "@/render/feedback";
import { geometryFor } from "./geometry";
import { VFX_PRIM_INSTANCES_PER_EFFECT_MAX } from "./constants";
import type { AttachedBodies } from "./attached";
import { FX_FLOATS, layoutAttached, layoutEffects, layoutWisps, RGB_FLOATS } from "./layout";
import { materialFor, PRIM_RENDER_ORDER } from "./material";
import type { EffectPool } from "./pool";
import { VFX_PRIMS } from "./shapes";

/** The mounted effect meshes. */
export interface EffectMesh {
  readonly root: Group;
  /** Lay the pool out and upload it. Allocation-free. */
  update(
    pool: EffectPool,
    reducedMotion: boolean,
    wisps: WispPool,
    player: { x: number; y: number; z: number },
    attached?: AttachedBodies,
    clock?: number,
    marks?: EffectPool,
  ): void;
  /** Draw calls the effects cost this frame: primitives with at least one instance. */
  readonly drawCalls: number;
  dispose(): void;
}

/** Mark only the first `n` instances of an attribute for upload. */
function upload(attr: InstancedBufferAttribute, n: number): void {
  // The range is created once and then edited in place: no allocation per frame.
  if (attr.updateRanges.length === 0) attr.addUpdateRange(0, n * attr.itemSize);
  else attr.updateRanges[0]!.count = n * attr.itemSize;
  attr.needsUpdate = true;
}

const ATLAS_URL = new URL("./assets/kenney/atlas.png", import.meta.url).href;
const FLIPBOOK_URL = new URL("./assets/flipbook/flipbook.png", import.meta.url).href;

/** The sprite atlas: empty until the browser has loaded it, so a sprite draws nothing meanwhile. */
function loadAtlas(): Texture {
  const blank = new DataTexture(new Uint8Array([0]), 1, 1, RedFormat, UnsignedByteType);
  blank.needsUpdate = true;
  if (typeof document === "undefined") return blank;
  const loaded = new TextureLoader().load(ATLAS_URL, (tex) => {
    tex.needsUpdate = true;
  });
  blank.dispose();
  return loaded;
}

/** The flipbook atlas (R-32.1): linear coverage, empty until loaded. */
function loadFlipbook(): Texture {
  const blank = new DataTexture(new Uint8Array([0]), 1, 1, RedFormat, UnsignedByteType);
  blank.needsUpdate = true;
  if (typeof document === "undefined") return blank;
  const loaded = new TextureLoader().load(FLIPBOOK_URL, (tex) => {
    tex.needsUpdate = true;
  });
  loaded.colorSpace = NoColorSpace;
  blank.dispose();
  return loaded;
}

export function createEffectMesh(capacity: number): EffectMesh {
  const per =
    capacity * VFX_PRIM_INSTANCES_PER_EFFECT_MAX + ESSENCE_WISP_LIVE_MAX * (1 + WISP_TRAIL_ORBS);
  const root = new Group();
  const atlas = loadAtlas();
  const flipbook = loadFlipbook();
  const geometries: BufferGeometry[] = [];
  const materials: ShaderMaterial[] = [];
  const meshes: InstancedMesh[] = [];
  const mats: Float32Array[] = [];
  const cols: Float32Array[] = [];
  const fxs: Float32Array[] = [];
  for (const prim of VFX_PRIMS) {
    const geometry = geometryFor(prim);
    const material = materialFor(prim, atlas, flipbook);
    const mesh = new InstancedMesh(geometry, material, per);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    const colour = new Float32Array(per * RGB_FLOATS);
    mesh.instanceColor = new InstancedBufferAttribute(colour, RGB_FLOATS).setUsage(
      DynamicDrawUsage,
    );
    const fx = new Float32Array(per * FX_FLOATS);
    geometry.setAttribute(
      "aFx",
      new InstancedBufferAttribute(fx, FX_FLOATS).setUsage(DynamicDrawUsage),
    );
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.renderOrder = PRIM_RENDER_ORDER[prim];
    mesh.visible = false;
    root.add(mesh);
    geometries.push(geometry);
    materials.push(material);
    meshes.push(mesh);
    mats.push(mesh.instanceMatrix.array as Float32Array);
    cols.push(colour);
    fxs.push(fx);
  }
  const counts = new Int32Array(VFX_PRIMS.length);
  const result: EffectMesh = {
    root,
    drawCalls: 0,
    update(pool, reducedMotion, wisps, player, attached, clock = 0, marks): void {
      layoutEffects(pool, mats, cols, fxs, counts, reducedMotion);
      if (marks !== undefined) layoutEffects(marks, mats, cols, fxs, counts, reducedMotion, true);
      // R-32.4: glows and sprites fade in over the ground, taken as the player's height.
      for (let m = 0; m < materials.length; m += 1) {
        materials[m]!.uniforms.uGroundY!.value = player.y;
      }
      if (attached !== undefined) {
        layoutAttached(attached, mats, cols, fxs, counts, reducedMotion, clock);
      }
      layoutWisps(wisps, player.x, player.y, player.z, mats, cols, fxs, counts, reducedMotion);
      let calls = 0;
      for (let p = 0; p < meshes.length; p += 1) {
        const mesh = meshes[p]!;
        const n = counts[p]!;
        mesh.count = n;
        mesh.visible = n > 0;
        if (n > 0) {
          upload(mesh.instanceMatrix, n);
          upload(mesh.instanceColor!, n);
          upload(geometries[p]!.getAttribute("aFx") as InstancedBufferAttribute, n);
          calls += 1;
        }
      }
      (result as { drawCalls: number }).drawCalls = calls;
    },
    dispose(): void {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      atlas.dispose();
      flipbook.dispose();
    },
  };
  return result;
}
