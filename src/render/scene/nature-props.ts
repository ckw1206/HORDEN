/**
 * `render/scene/nature-props` — the imported props of the map in play (`23` §11, `R-27.8`). L4.
 *
 * Each map's set (`render/models` `NATURE_PROPS`) loads once, on the first run that is on that
 * map, and becomes one static `InstancedMesh` per prop kind (plus an outline hull for the kinds
 * that have one), placed from the position hash like the code-built props. Only the active map's
 * meshes are visible; a map change flips `visible` and allocates nothing. The code-built props
 * (`props.ts`) draw only while a map has no loaded set: a host that cannot fetch (a headless
 * test), a map without an entry, or a load that failed.
 *
 * **Drawn equals solid.** A big kind (a tree, a large rock) draws exactly the instances
 * `content/maps` keeps as colliders (`solidPropInstances`), at the same transform, so every
 * drawn tree blocks and every blocking tree is drawn. Ground cover and small kinds draw every
 * hash instance and have no collider. The region's authored tree and rock obstacles are drawn by
 * the same meshes, in spare slots after the scatter: each is a model stretched to its collider's
 * box (`obstacleModelsOf`), and `obstaclesDrawn` tells the world to hide the stone box it
 * replaces.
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
import { obstacleModelsOf } from "@/render/models";
import {
  NATURE_KIND_BASE,
  NATURE_PROPS,
  buildOutlineGeometry,
  loadGltfAsset,
  outlineWidthM,
  type LoadedGltf,
} from "@/render/models";
import { requireMap, solidPropInstances, type RegionDef } from "@/content/maps";
import { MATRIX_FLOATS } from "./instance-pool";
import { mergedGeometry } from "./loot-item-meshes";
import { placeProps } from "./props";
import { PROP_CONFIG } from "./scene-config";
import { composeInstanceMatrix } from "./snapshot-bridge";

/** The loaded meshes of one map's set. */
interface MapSet {
  state: "idle" | "loading" | "ready" | "failed";
  readonly meshes: InstancedMesh[];
  readonly geometries: BufferGeometry[];
  /** Per prop id: the meshes, the matrices and the slots used by the scatter. */
  readonly kinds: Map<string, KindMeshes>;
}

/** The instanced meshes of one prop kind and how its slots are used. */
interface KindMeshes {
  readonly body: InstancedMesh;
  readonly hull: InstancedMesh | null;
  readonly matrices: Float32Array;
  /** Slots the scatter fills; the authored-obstacle instances follow them. */
  readonly kept: number;
  /** The model's own bounds, for stretching it to a box. */
  readonly bounds: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    minZ: number;
    maxZ: number;
  };
}

/** The imported props of a run. */
export interface NatureProps {
  /** Show the set of `mapId` (loading it on first use) and hide the others. */
  setMap(mapId: string): void;
  /** Draw the region's authored tree and rock obstacles as models (once the set has loaded). */
  setRegion(region: RegionDef): void;
  /** Whether the models of the current region's authored obstacles are on screen. */
  readonly obstaclesDrawn: boolean;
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

  /** The authored obstacle slots a kind needs, the most any region of the map draws with it. */
  const obstacleSlots = (mapId: string): Map<string, number> => {
    const most = new Map<string, number>();
    const map = requireMap(mapId);
    for (const regionId of map.regionOrder) {
      const authored = map.regions.get(regionId);
      if (authored === undefined) continue;
      const used = new Map<string, number>();
      for (const m of obstacleModelsOf(
        mapId,
        authored.obstacles.map((o) => o.id),
      )) {
        used.set(m.modelId, (used.get(m.modelId) ?? 0) + 1);
      }
      for (const [id, n] of used) most.set(id, Math.max(most.get(id) ?? 0, n));
    }
    return most;
  };

  const load = (mapId: string, set: MapSet): void => {
    const props = NATURE_PROPS[mapId]!;
    const base = NATURE_KIND_BASE[mapId]!;
    set.state = "loading";
    Promise.all(props.map((prop) => loader(`${baseUrl}assets/models/props/${prop.id}.glb`)))
      .then((gltfs) => {
        if (disposed) return;
        const solids = solidPropInstances(requireMap(mapId));
        const spare = obstacleSlots(mapId);
        props.forEach((prop, i) => {
          // A big kind draws the instances the sim also has as colliders; the rest draw them all.
          const kept =
            prop.solid === undefined ? prop.count : solids.filter((s) => s.kindIndex === i);
          const keptCount = typeof kept === "number" ? kept : kept.length;
          const capacity = keptCount + (spare.get(prop.id) ?? 0);
          if (capacity < 1) return;
          const matrices = new Float32Array(capacity * MATRIX_FLOATS);
          if (typeof kept === "number") {
            placeProps(
              matrices,
              base + i,
              prop.count,
              prop.minScale,
              prop.maxScale,
              PROP_CONFIG.spreadM,
              PROP_CONFIG.clearRadiusM,
            );
          } else {
            kept.forEach((s, j) => {
              composeInstanceMatrix(
                matrices,
                j * MATRIX_FLOATS,
                s.x,
                0,
                s.z,
                s.yaw,
                s.scale,
                s.scale,
                s.scale,
              );
            });
          }
          const geometry = mergedGeometry(gltfs[i]!.scene);
          set.geometries.push(geometry);
          geometry.computeBoundingBox();
          const bb = geometry.boundingBox!;
          const bodyMesh = staticMesh(geometry, body, matrices, capacity);
          bodyMesh.count = keptCount;
          set.meshes.push(bodyMesh);
          root.add(bodyMesh);
          let hullMesh: InstancedMesh | null = null;
          if (prop.outline) {
            const hull = buildOutlineGeometry(geometry, hullWidthM(geometry));
            set.geometries.push(hull);
            hullMesh = staticMesh(hull, outline, matrices, capacity);
            hullMesh.instanceMatrix = bodyMesh.instanceMatrix;
            hullMesh.count = keptCount;
            set.meshes.push(hullMesh);
            root.add(hullMesh);
          }
          set.kinds.set(prop.id, {
            body: bodyMesh,
            hull: hullMesh,
            matrices,
            kept: keptCount,
            bounds: {
              minX: bb.min.x,
              maxX: bb.max.x,
              minY: bb.min.y,
              maxY: bb.max.y,
              minZ: bb.min.z,
              maxZ: bb.max.z,
            },
          });
        });
        set.state = "ready";
        refresh();
        applyRegion();
      })
      .catch((error: unknown) => {
        console.warn(`render/scene: the props of "${mapId}" did not load`, error);
        set.state = "failed";
        refresh();
      });
  };

  let region: RegionDef | null = null;
  let drawn = false;

  /** Put the region's authored tree and rock obstacles into the spare slots after the scatter. */
  const applyRegion = (): void => {
    drawn = false;
    const set = sets.get(active);
    if (set === undefined || set.state !== "ready" || region === null || region.mapId !== active) {
      return;
    }
    const authored = requireMap(active).regions.get(region.id) ?? region;
    const slots = new Map<string, number>();
    const boxes = new Map(authored.obstacles.map((o) => [o.id, o.aabb]));
    for (const m of obstacleModelsOf(
      active,
      authored.obstacles.map((o) => o.id),
    )) {
      const kind = set.kinds.get(m.modelId);
      const box = boxes.get(m.obstacleId);
      if (kind === undefined || box === undefined) continue;
      const slot = kind.kept + (slots.get(m.modelId) ?? 0);
      if (slot >= kind.matrices.length / MATRIX_FLOATS) continue;
      slots.set(m.modelId, (slots.get(m.modelId) ?? 0) + 1);
      const b = kind.bounds;
      const sx = (box.maxX - box.minX) / (b.maxX - b.minX);
      const sy = (box.maxY - box.minY) / (b.maxY - b.minY);
      const sz = (box.maxZ - box.minZ) / (b.maxZ - b.minZ);
      // The model's bounds centre on the box in X and Z, and its base stands on the box's base.
      const x = (box.minX + box.maxX) / 2 - ((b.minX + b.maxX) / 2) * sx;
      const z = (box.minZ + box.maxZ) / 2 - ((b.minZ + b.maxZ) / 2) * sz;
      composeInstanceMatrix(
        kind.matrices,
        slot * MATRIX_FLOATS,
        x,
        box.minY - b.minY * sy,
        z,
        0,
        sx,
        sy,
        sz,
      );
    }
    for (const kind of set.kinds.values()) {
      const used = kind.kept + (slots.get(idOf(set, kind)) ?? 0);
      kind.body.instanceMatrix.array.set(kind.matrices);
      kind.body.instanceMatrix.needsUpdate = true;
      kind.body.count = used;
      if (kind.hull !== null) kind.hull.count = used;
      kind.body.computeBoundingSphere();
      kind.hull?.computeBoundingSphere();
    }
    drawn = true;
  };

  const idOf = (set: MapSet, kind: KindMeshes): string => {
    for (const [id, k] of set.kinds) if (k === kind) return id;
    return "";
  };

  return {
    setMap(mapId): void {
      active = mapId;
      if (baseUrl !== null && NATURE_PROPS[mapId] !== undefined && !sets.has(mapId)) {
        const set: MapSet = { state: "idle", meshes: [], geometries: [], kinds: new Map() };
        sets.set(mapId, set);
        load(mapId, set);
      }
      refresh();
      applyRegion();
    },
    setRegion(next): void {
      region = next;
      applyRegion();
    },
    get obstaclesDrawn(): boolean {
      return drawn;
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
