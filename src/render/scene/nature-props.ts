/**
 * `render/scene/nature-props` — the modelled props of the map in play (`23` §11, `R-27.8`). L4.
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
 * drawn tree blocks and every blocking tree is drawn. Ground cover and small kinds draw exactly
 * the decoration `content/maps` keeps (`decorPropInstances`) and have no collider. The region's authored tree and rock obstacles are drawn by
 * the same meshes, in spare slots after the scatter: each is a model stretched to its collider's
 * box (`obstacleModelsOf`), and `obstaclesDrawn` tells the world to hide the stone box it
 * replaces.
 */

import {
  Float32BufferAttribute,
  InstancedMesh,
  StaticDrawUsage,
  type BufferGeometry,
  type Group,
  type Material,
  type Mesh,
  type MeshBasicMaterial,
  type MeshStandardMaterial,
  type MeshToonMaterial,
  type Object3D,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { hash01, obstacleModelsOf } from "@/render/models";
import {
  NATURE_DECOR_CULL_MARGIN_M,
  NATURE_PROPS,
  buildOutlineGeometry,
  loadGltfAsset,
  outlineWidthM,
  type LoadedGltf,
} from "@/render/models";
import {
  decorPropInstances,
  inClearing,
  requireMap,
  solidPropInstances,
  type RegionDef,
} from "@/content/maps";
import { decodeTerrain, sampleTerrain, type TerrainGrid } from "@/core/math";
import { MATRIX_FLOATS } from "./instance-pool";
import { composeInstanceMatrix } from "./snapshot-bridge";

/**
 * Draw order of low ground cover among the opaque meshes (`R-30.5`): after every actor and big prop.
 * Ground cover (grass, flowers, stones: decoration with no outline) writes no depth, so a telegraph
 * decal, drawn after the opaque pass, lies over it. Volumetric decoration (bushes, logs, stumps)
 * keeps the shared materials and their depth writes, resolves its own faces by depth and hides a
 * decal behind it like a rock or a tree. Ground cover layers by draw order, not by depth.
 */
const GROUND_ORDER = 1;

/** The heightfield a region stands on (its own, or `null` on flat ground). */
export function regionGround(region: RegionDef): TerrainGrid | null {
  return region.terrain === undefined ? null : decodeTerrain(region.terrain);
}

/** A copy of `source` that tests depth but writes none, with the shader patches of the original. */
function withoutDepthWrite<T extends Material>(source: T): T {
  const copy = source.clone() as T;
  copy.onBeforeCompile = source.onBeforeCompile;
  copy.customProgramCacheKey = source.customProgramCacheKey;
  copy.depthWrite = false;
  return copy;
}

/** The loaded meshes of one map's set. */
interface MapSet {
  state: "idle" | "loading" | "ready" | "failed";
  readonly meshes: InstancedMesh[];
  readonly geometries: BufferGeometry[];
  /** Per prop id: the meshes, the matrices and the slots used by the scatter. */
  readonly kinds: Map<string, KindMeshes>;
  /** The decoration kinds, in a preallocated list the re-cull walks. */
  readonly decor: KindMeshes[];
}

/** The instanced meshes of one prop kind and how its slots are used. */
interface KindMeshes {
  readonly body: InstancedMesh;
  readonly hull: InstancedMesh | null;
  readonly matrices: Float32Array;
  /** Slots the scatter fills; the authored-obstacle instances follow them. */
  readonly kept: number;
  /** A decoration kind's instance positions, for distance culling; `null` for a big prop. */
  readonly spots: { readonly xs: Float32Array; readonly zs: Float32Array } | null;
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

/** The modelled props of a run. */
export interface NatureProps {
  /** Show the set of `mapId` (loading it on first use) and hide the others. */
  setMap(mapId: string): void;
  /** Start loading `mapId`'s set if it has not started; settles once it has loaded or failed, never rejects. */
  loaded(mapId: string): Promise<void>;
  /** Draw the region's authored tree and rock obstacles as models (once the set has loaded). */
  setRegion(region: RegionDef): void;
  /** Whether the models of the current region's authored obstacles are on screen. */
  readonly obstaclesDrawn: boolean;
  /**
   * Draw decoration only within `distanceM` of the player (`13` §7.5), as the tier's render
   * distance: every decoration within it of the player is drawn, and none beyond it plus
   * `NATURE_DECOR_CULL_MARGIN_M`. Big props (colliders) are always drawn. Infinity draws all.
   */
  setRenderDistance(distanceM: number): void;
  /** Re-cull the decoration round the player at `(x, z)`; cheap unless the player has moved on. */
  update(x: number, z: number): void;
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
  const groundBody = withoutDepthWrite(body);
  let active = "";
  let disposed = false;
  let renderDistanceM = Infinity;
  let anchorX = 0;
  let anchorZ = 0;
  let cullDirty = true;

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

  const load = (mapId: string, set: MapSet): Promise<void> => {
    const props = NATURE_PROPS[mapId]!;
    set.state = "loading";
    return Promise.all(props.map((prop) => loader(`${baseUrl}assets/models/props/${prop.id}.glb`)))
      .then((gltfs) => {
        if (disposed) return;
        const solids = solidPropInstances(requireMap(mapId));
        const decor = decorPropInstances(requireMap(mapId));
        const spare = obstacleSlots(mapId);
        // Props are placed once per map; `applyRegion` stands them on the active region's ground.
        props.forEach((prop, i) => {
          // A big kind draws the instances the sim also has as colliders; the rest draw the
          // decoration `content/maps` keeps.
          const kept =
            prop.solid === undefined
              ? decor.filter((d) => d.kindIndex === i)
              : solids.filter((s) => s.kindIndex === i);
          const keptCount = kept.length;
          const capacity = keptCount + (spare.get(prop.id) ?? 0);
          if (capacity < 1) return;
          const matrices = new Float32Array(capacity * MATRIX_FLOATS);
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
          const geometry = facetIfRock(prop.id, mergedGeometry(gltfs[i]!.scene));
          set.geometries.push(geometry);
          geometry.computeBoundingBox();
          const bb = geometry.boundingBox!;
          const decorative = prop.solid === undefined;
          const ground = decorative && !prop.outline;
          const bodyMesh = staticMesh(geometry, ground ? groundBody : body, matrices, capacity);
          if (ground) bodyMesh.renderOrder = GROUND_ORDER;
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
          const kindMeshes: KindMeshes = {
            body: bodyMesh,
            hull: hullMesh,
            matrices,
            kept: keptCount,
            spots:
              prop.solid === undefined
                ? {
                    xs: Float32Array.from(kept, (d) => d.x),
                    zs: Float32Array.from(kept, (d) => d.z),
                  }
                : null,
            bounds: {
              minX: bb.min.x,
              maxX: bb.max.x,
              minY: bb.min.y,
              maxY: bb.max.y,
              minZ: bb.min.z,
              maxZ: bb.max.z,
            },
          };
          set.kinds.set(prop.id, kindMeshes);
          if (decorative) set.decor.push(kindMeshes);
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
    // The scatter is shared by a map's regions; each region stands it on its own ground.
    const ground = regionGround(authored);
    for (const kind of set.kinds.values()) {
      for (let i = 0; i < kind.kept; i += 1) {
        const at = i * MATRIX_FLOATS;
        kind.matrices[at + 13] =
          ground === null
            ? 0
            : sampleTerrain(ground, kind.matrices[at + 12]!, kind.matrices[at + 14]!);
      }
    }
    const slots = new Map<string, number>();
    // D-713: a cleared copy keeps only the obstacles its clearings left standing.
    const standing = new Set(region.obstacles.map((o) => o.id));
    const obstacles = authored.obstacles.filter((o) => standing.has(o.id));
    const boxes = new Map(obstacles.map((o) => [o.id, o.aabb]));
    for (const m of obstacleModelsOf(
      active,
      obstacles.map((o) => o.id),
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
      // The scatter instances inside a clearing are left out (D-713); the rest pack to the front.
      const dst = kind.body.instanceMatrix.array as Float32Array;
      let used = 0;
      const total = kind.kept + (slots.get(idOf(set, kind)) ?? 0);
      for (let i = 0; i < total; i += 1) {
        const at = i * MATRIX_FLOATS;
        if (
          i < kind.kept &&
          inClearing(region.clearings, kind.matrices[at + 12]!, kind.matrices[at + 14]!)
        ) {
          continue;
        }
        dst.set(kind.matrices.subarray(at, at + MATRIX_FLOATS), used * MATRIX_FLOATS);
        used += 1;
      }
      kind.body.instanceMatrix.needsUpdate = true;
      kind.body.count = used;
      if (kind.hull !== null) kind.hull.count = used;
      kind.body.computeBoundingSphere();
      kind.hull?.computeBoundingSphere();
    }
    cullDirty = true;
    drawn = true;
  };

  /**
   * Pack the decoration within the render distance of the anchor into the front of each decoration
   * kind's instance buffer. Allocation-free; the full set stays in `kind.matrices`.
   */
  const cullDecor = (set: MapSet): void => {
    const reach = renderDistanceM + NATURE_DECOR_CULL_MARGIN_M;
    const reach2 = reach * reach;
    for (let k = 0; k < set.decor.length; k += 1) {
      const kind = set.decor[k]!;
      const spots = kind.spots!;
      const src = kind.matrices;
      const dst = kind.body.instanceMatrix.array as Float32Array;
      let n = 0;
      for (let i = 0; i < kind.kept; i += 1) {
        const dx = spots.xs[i]! - anchorX;
        const dz = spots.zs[i]! - anchorZ;
        if (dx * dx + dz * dz > reach2) continue;
        if (inClearing(region?.clearings, spots.xs[i]!, spots.zs[i]!)) continue;
        if (n !== i) {
          const from = i * MATRIX_FLOATS;
          const to = n * MATRIX_FLOATS;
          for (let k = 0; k < MATRIX_FLOATS; k += 1) dst[to + k] = src[from + k]!;
        }
        n += 1;
      }
      kind.body.instanceMatrix.needsUpdate = true;
      kind.body.count = n;
      if (kind.hull !== null) kind.hull.count = n;
      kind.body.computeBoundingSphere();
      kind.hull?.computeBoundingSphere();
    }
  };

  const loads = new Map<string, Promise<void>>();
  /** Start loading `mapId`'s set once; the promise settles when it has loaded or failed. */
  const start = (mapId: string): Promise<void> => {
    let done = loads.get(mapId);
    if (done === undefined) {
      done = Promise.resolve();
      if (baseUrl !== null && NATURE_PROPS[mapId] !== undefined) {
        const set: MapSet = {
          state: "idle",
          meshes: [],
          geometries: [],
          kinds: new Map(),
          decor: [],
        };
        sets.set(mapId, set);
        done = load(mapId, set);
      }
      loads.set(mapId, done);
    }
    return done;
  };

  const idOf = (set: MapSet, kind: KindMeshes): string => {
    for (const [id, k] of set.kinds) if (k === kind) return id;
    return "";
  };

  return {
    setMap(mapId): void {
      active = mapId;
      void start(mapId);
      refresh();
      applyRegion();
    },
    loaded: start,
    setRegion(next): void {
      region = next;
      applyRegion();
    },
    get obstaclesDrawn(): boolean {
      return drawn;
    },
    setRenderDistance(distanceM): void {
      renderDistanceM = distanceM;
      cullDirty = true;
    },
    update(x, z): void {
      const set = sets.get(active);
      if (set === undefined || set.state !== "ready") return;
      if (!cullDirty && Math.hypot(x - anchorX, z - anchorZ) <= NATURE_DECOR_CULL_MARGIN_M) return;
      anchorX = x;
      anchorZ = z;
      cullDirty = false;
      cullDecor(set);
    },
    dispose(): void {
      disposed = true;
      groundBody.dispose();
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

/** The most a rock facet's value moves from its slot colour, either way. */
const FACET_VALUE_JITTER = 0.12;

/**
 * A rock or stone prop's facets each get their own value: the colour of every triangle is the
 * slot colour scaled by a hash of the facet's position, so the stone reads as cut planes. Other
 * props are returned unchanged. Pure function of the geometry: no random draw.
 */
export function facetIfRock(id: string, geometry: BufferGeometry): BufferGeometry {
  if (!id.includes("rock") && !id.includes("stone") && !id.includes("obsidian")) return geometry;
  const position = geometry.getAttribute("position");
  const color = geometry.getAttribute("color");
  for (let t = 0; t + 2 < position.count; t += 3) {
    const seed =
      Math.imul(
        Math.round((position.getX(t) + position.getX(t + 1) + position.getX(t + 2)) * 997),
        73856093,
      ) ^
      Math.imul(
        Math.round((position.getY(t) + position.getY(t + 1) + position.getY(t + 2)) * 991),
        19349663,
      ) ^
      Math.imul(
        Math.round((position.getZ(t) + position.getZ(t + 1) + position.getZ(t + 2)) * 983),
        83492791,
      );
    const k = 1 + (hash01(seed) * 2 - 1) * FACET_VALUE_JITTER;
    for (let v = t; v < t + 3; v += 1) {
      color.setXYZ(v, color.getX(v) * k, color.getY(v) * k, color.getZ(v) * k);
    }
  }
  color.needsUpdate = true;
  return geometry;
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
    // The prop files carry no normals: on unshared vertices this gives each facet its own.
    if (geometry.getAttribute("normal") === undefined) geometry.computeVertexNormals();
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
