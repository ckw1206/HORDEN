/**
 * `render/scene/nature-props` — the imported decorative props of the map in play (`23` §11,
 * `R-27.8`). L4.
 *
 * Each map's set (`render/models` `NATURE_PROPS`) loads once, on the first run that is on that
 * map, and becomes one static `InstancedMesh` per prop kind (plus an outline hull for the kinds
 * that have one), placed from the position hash like the code-built props. Only the active map's
 * meshes are visible; a map change flips `visible` and allocates nothing. The code-built props
 * (`props.ts`) draw only while a map has no loaded set: a host that cannot fetch (a headless
 * test), a map without an entry, or a load that failed. A prop is decoration: no sim state, no
 * collider.
 */

import {
  InstancedMesh,
  StaticDrawUsage,
  type BufferGeometry,
  type Material,
  type MeshBasicMaterial,
  type MeshToonMaterial,
  type Object3D,
} from "three";
import {
  NATURE_KIND_BASE,
  NATURE_PROPS,
  buildOutlineGeometry,
  loadGltfAsset,
  outlineWidthM,
  type LoadedGltf,
} from "@/render/models";
import { MATRIX_FLOATS } from "./instance-pool";
import { mergedGeometry } from "./loot-item-meshes";
import { placeProps } from "./props";
import { PROP_CONFIG } from "./scene-config";

/** The loaded meshes of one map's set. */
interface MapSet {
  state: "idle" | "loading" | "ready" | "failed";
  readonly meshes: InstancedMesh[];
  readonly geometries: BufferGeometry[];
}

/** The imported props of a run. */
export interface NatureProps {
  /** Show the set of `mapId` (loading it on first use) and hide the others. */
  setMap(mapId: string): void;
  dispose(): void;
}

/**
 * Build the controller. `baseUrl` is where the files are served from; `null` loads nothing.
 * `fallback` are the code-built prop meshes, visible whenever the active map has no loaded set.
 */
export function createNatureProps(
  baseUrl: string | null,
  root: Object3D,
  body: MeshToonMaterial,
  outline: MeshBasicMaterial,
  fallback: readonly Object3D[],
  loader: (url: string) => Promise<LoadedGltf> = loadGltfAsset,
): NatureProps {
  const sets = new Map<string, MapSet>();
  let active = "";
  let disposed = false;

  const refresh = (): void => {
    const ready = sets.get(active)?.state === "ready";
    for (const [mapId, set] of sets) {
      const show = ready && mapId === active;
      for (const mesh of set.meshes) mesh.visible = show;
    }
    for (const mesh of fallback) mesh.visible = !ready && sets.get(active)?.state !== "loading";
  };

  const load = (mapId: string, set: MapSet): void => {
    const props = NATURE_PROPS[mapId]!;
    const base = NATURE_KIND_BASE[mapId]!;
    set.state = "loading";
    Promise.all(props.map((prop) => loader(`${baseUrl}assets/models/props/${prop.id}.glb`)))
      .then((gltfs) => {
        if (disposed) return;
        props.forEach((prop, i) => {
          const matrices = new Float32Array(prop.count * MATRIX_FLOATS);
          placeProps(
            matrices,
            base + i,
            prop.count,
            prop.minScale,
            prop.maxScale,
            PROP_CONFIG.spreadM,
            PROP_CONFIG.clearRadiusM,
          );
          const geometry = mergedGeometry(gltfs[i]!.scene);
          set.geometries.push(geometry);
          const bodyMesh = staticMesh(geometry, body, matrices, prop.count);
          set.meshes.push(bodyMesh);
          root.add(bodyMesh);
          if (prop.outline) {
            const hull = buildOutlineGeometry(geometry, hullWidthM(geometry));
            set.geometries.push(hull);
            const hullMesh = staticMesh(hull, outline, matrices, prop.count);
            hullMesh.instanceMatrix = bodyMesh.instanceMatrix;
            set.meshes.push(hullMesh);
            root.add(hullMesh);
          }
        });
        set.state = "ready";
        refresh();
      })
      .catch((error: unknown) => {
        console.warn(`render/scene: the props of "${mapId}" did not load`, error);
        set.state = "failed";
        refresh();
      });
  };

  return {
    setMap(mapId): void {
      active = mapId;
      if (baseUrl !== null && NATURE_PROPS[mapId] !== undefined && !sets.has(mapId)) {
        const set: MapSet = { state: "idle", meshes: [], geometries: [] };
        sets.set(mapId, set);
        load(mapId, set);
      }
      refresh();
    },
    dispose(): void {
      disposed = true;
      for (const set of sets.values()) {
        for (const mesh of set.meshes) mesh.dispose();
        for (const geometry of set.geometries) geometry.dispose();
      }
    },
  };
}

/** Share of a prop's longest side added to its outline width, so a tree reads like a rock. */
const HULL_SIZE_FRAC = 0.5;

/** The unit outline width, grown with the prop's size (the code-built props grew it with their scale). */
function hullWidthM(geometry: BufferGeometry): number {
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const longest = Math.max(box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z);
  return outlineWidthM("unit") * Math.max(1, longest * HULL_SIZE_FRAC);
}

/** A static instanced mesh over `matrices`. */
function staticMesh(
  geometry: BufferGeometry,
  material: Material,
  matrices: Float32Array,
  count: number,
): InstancedMesh {
  const mesh = new InstancedMesh(geometry, material, count);
  mesh.instanceMatrix.array.set(matrices);
  mesh.instanceMatrix.setUsage(StaticDrawUsage);
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  mesh.visible = false;
  return mesh;
}
