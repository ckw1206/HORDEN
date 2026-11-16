/**
 * `render/effects/mesh` — draws the effect pool as one opaque instanced mesh per primitive
 * (R-25.5: five draw calls, far under `VFX_SKILL_DRAW_CALLS_MAX`). L4, browser (three.js).
 * Geometry is procedural; colour comes from R-25.2's tokens through the instance colour, and
 * a fade is a shrinking part.
 */

import {
  BufferGeometry,
  ConeGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  MeshBasicMaterial,
  RingGeometry,
  BoxGeometry,
} from "three";
import { ESSENCE_WISP_LIVE_MAX, WISP_TRAIL_ORBS, type WispPool } from "@/render/feedback";
import { layoutEffects, layoutWisps, PRIM_CAPACITY_FACTOR, RGB_FLOATS } from "./layout";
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
  ): void;
  /** Draw calls the effects cost this frame: primitives with at least one instance. */
  readonly drawCalls: number;
  dispose(): void;
}

function geometryFor(prim: (typeof VFX_PRIMS)[number]): BufferGeometry {
  switch (prim) {
    case "orb":
      return new IcosahedronGeometry(0.5, 0);
    case "bar":
      return new BoxGeometry(1, 1, 1);
    case "ring":
      return new RingGeometry(0.8, 1, 32).rotateX(-Math.PI / 2);
    case "crescent":
      // A 140° sweep of a thick arc, opening along +Z.
      return new RingGeometry(0.6, 1, 24, 1, Math.PI / 2 - 1.22, 2.44).rotateX(-Math.PI / 2);
    case "spike":
      return new ConeGeometry(0.5, 1, 6).translate(0, 0.5, 0);
  }
}

export function createEffectMesh(capacity: number): EffectMesh {
  const per = capacity * PRIM_CAPACITY_FACTOR + ESSENCE_WISP_LIVE_MAX * (1 + WISP_TRAIL_ORBS);
  const material = new MeshBasicMaterial({
    color: 0xffffff,
    side: DoubleSide,
    toneMapped: false,
  });
  const root = new Group();
  const geometries: BufferGeometry[] = [];
  const meshes: InstancedMesh[] = [];
  const mats: Float32Array[] = [];
  const cols: Float32Array[] = [];
  for (const prim of VFX_PRIMS) {
    const geometry = geometryFor(prim);
    const mesh = new InstancedMesh(geometry, material, per);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    const colour = new Float32Array(per * RGB_FLOATS);
    mesh.instanceColor = new InstancedBufferAttribute(colour, RGB_FLOATS).setUsage(
      DynamicDrawUsage,
    );
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.renderOrder = 9;
    mesh.visible = false;
    root.add(mesh);
    geometries.push(geometry);
    meshes.push(mesh);
    mats.push(mesh.instanceMatrix.array as Float32Array);
    cols.push(colour);
  }
  const counts = new Int32Array(VFX_PRIMS.length);
  const result: EffectMesh = {
    root,
    drawCalls: 0,
    update(pool, reducedMotion, wisps, player): void {
      layoutEffects(pool, mats, cols, counts, reducedMotion);
      layoutWisps(wisps, player.x, player.y, player.z, mats, cols, counts);
      let calls = 0;
      for (let p = 0; p < meshes.length; p += 1) {
        const mesh = meshes[p]!;
        const n = counts[p]!;
        mesh.count = n;
        mesh.visible = n > 0;
        if (n > 0) {
          mesh.instanceMatrix.needsUpdate = true;
          mesh.instanceColor!.needsUpdate = true;
          calls += 1;
        }
      }
      (result as { drawCalls: number }).drawCalls = calls;
    },
    dispose(): void {
      for (const g of geometries) g.dispose();
      material.dispose();
    },
  };
  return result;
}
