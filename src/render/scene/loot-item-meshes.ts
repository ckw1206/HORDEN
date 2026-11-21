/**
 * `render/scene/loot-item-meshes` — the loot-drop meshes of gear items in a run (`23` §8,
 * `R-24.7`). L4.
 *
 * A gear pickup row names its base item (`RenderSnapshot.lootItems`); when the item has a mesh
 * (`render/models` `lootItemKey`) the bridge routes the row into that mesh's pool and the run
 * draws the item instead of the rarity container. The rarity beam and ring stay the rarity's
 * (`loot-actors`). A mesh that has not loaded, or failed to, is never enabled, so the pickup
 * keeps its rarity container. No base item has a mesh (`R-24.7`), so no key is listed, no pool
 * is made and nothing is loaded.
 */

import { BASE_ITEMS } from "@/content/gear";
import { LOOT_ITEM_FILES, lootItemKey, loadGltfAsset } from "@/render/models";
import {
  BufferAttribute,
  DynamicDrawUsage,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedMesh,
  type BufferGeometry,
  type Group,
  type Object3D,
  type Material,
  type Mesh,
  type MeshStandardMaterial,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { COLOR_FLOATS, MATRIX_FLOATS, type InstancePool } from "./instance-pool";

/** The mesh keys, in a fixed order: an item's index here is its pool's index in the bridge. */
/** Only meshes some base item uses: the others are not loaded (`23` §8). */
export const LOOT_ITEM_KEYS: readonly string[] = [
  ...new Set(
    BASE_ITEMS.flatMap((base) => {
      const key = lootItemKey(base.id);
      return key === null ? [] : [key];
    }),
  ),
];

/**
 * The mesh index of each `lootItems` value (a base item's `BASE_ITEMS` index plus one), or
 * `-1` for none; index `0` (not a gear pickup) is `-1`. Built once from the registry.
 */
export const LOOT_ITEM_OF_ROW: Int8Array = (() => {
  const out = new Int8Array(BASE_ITEMS.length + 1).fill(-1);
  BASE_ITEMS.forEach((base, i) => {
    const key = lootItemKey(base.id);
    if (key !== null) out[i + 1] = LOOT_ITEM_KEYS.indexOf(key);
  });
  return out;
})();

/** The loot item meshes of a run. */
export interface LootItemMeshes {
  /** Mark each mesh's live prefix for upload and set its draw count. */
  sync(pools: readonly InstancePool[]): void;
  dispose(): void;
}

/**
 * A static glTF's meshes as one geometry with a linear vertex colour from each material: a mesh
 * with several materials (a prop's palette slots) colours each material group from its own.
 */
export function mergedGeometry(scene: Group | { traverse: Group["traverse"] }): BufferGeometry {
  const parts: BufferGeometry[] = [];
  scene.traverse((node) => {
    const mesh = node as Mesh;
    if (mesh.isMesh !== true) return;
    const materials = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as (
      MeshStandardMaterial | undefined
    )[];
    const source = mesh.geometry.clone();
    mesh.updateWorldMatrix(true, false);
    source.applyMatrix4(mesh.matrixWorld);
    for (const name of Object.keys(source.attributes)) {
      if (name !== "position" && name !== "normal") source.deleteAttribute(name);
    }
    const geometry = source.index === null ? source : source.toNonIndexed();
    const count = geometry.getAttribute("position").count;
    const colors = new Float32Array(count * 3);
    const groups =
      geometry.groups.length > 0 ? geometry.groups : [{ start: 0, count, materialIndex: 0 }];
    for (const group of groups) {
      const c = materials[group.materialIndex ?? 0]?.color;
      const end = Math.min(count, group.start + group.count);
      for (let i = group.start; i < end; i += 1) {
        colors[i * 3] = c?.r ?? 1;
        colors[i * 3 + 1] = c?.g ?? 1;
        colors[i * 3 + 2] = c?.b ?? 1;
      }
    }
    geometry.clearGroups();
    geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
    parts.push(geometry);
  });
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  if (merged === null) throw new Error("render/scene: a mesh could not be merged");
  return merged;
}

/**
 * Load every loot mesh in use and add one `InstancedMesh` each to `root`, reading `pools[k]`.
 * `baseUrl` is where the files are served from; `null` loads nothing (a headless host).
 * `enabled` is the bridge's flag per mesh index; it is set to `1` once the mesh has loaded, and
 * the bridge routes only to such meshes.
 */
export function createLootItemMeshes(
  baseUrl: string | null,
  root: Object3D,
  pools: readonly InstancePool[],
  material: Material,
  enabled: Uint8Array,
): LootItemMeshes {
  const meshes: (InstancedMesh | null)[] = LOOT_ITEM_KEYS.map(() => null);
  const ranges = LOOT_ITEM_KEYS.map(() => [
    { start: 0, count: 0 },
    { start: 0, count: 0 },
  ]);
  let disposed = false;

  if (baseUrl !== null) {
    LOOT_ITEM_KEYS.forEach((key, k) => {
      loadGltfAsset(`${baseUrl}assets/models/loot/${LOOT_ITEM_FILES[key]}.glb`)
        .then((gltf) => {
          if (disposed) return;
          const pool = pools[k]!;
          const mesh = new InstancedMesh(mergedGeometry(gltf.scene), material, pool.capacity);
          mesh.instanceMatrix = new InstancedBufferAttribute(pool.matrices, MATRIX_FLOATS);
          mesh.instanceMatrix.setUsage(DynamicDrawUsage);
          mesh.instanceColor = new InstancedBufferAttribute(pool.colors, COLOR_FLOATS);
          mesh.instanceColor.setUsage(DynamicDrawUsage);
          mesh.frustumCulled = false;
          mesh.count = 0;
          mesh.visible = false;
          root.add(mesh);
          meshes[k] = mesh;
          enabled[k] = 1;
        })
        .catch((error: unknown) => {
          console.warn(`render/scene: loot mesh "${key}" did not load`, error);
        });
    });
  }

  function mark(
    range: { start: number; count: number },
    attr: BufferAttribute,
    live: number,
    size: number,
  ): void {
    range.start = 0;
    range.count = live * size;
    if (attr.updateRanges.length === 0) attr.updateRanges.push(range);
    attr.needsUpdate = true;
  }

  return {
    sync(allPools): void {
      for (let k = 0; k < meshes.length; k += 1) {
        const mesh = meshes[k];
        if (mesh === null || mesh === undefined) continue;
        const live = allPools[k]!.live;
        mesh.count = live;
        mesh.visible = live > 0;
        if (live > 0) {
          mark(ranges[k]![0]!, mesh.instanceMatrix, live, MATRIX_FLOATS);
          mark(ranges[k]![1]!, mesh.instanceColor!, live, COLOR_FLOATS);
        }
      }
    },
    dispose(): void {
      disposed = true;
      for (const mesh of meshes) {
        if (mesh === null) continue;
        mesh.geometry.dispose();
        mesh.dispose();
      }
    },
  };
}
