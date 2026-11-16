/**
 * `render/world/create-world` — the static world of the current region (`09` §10.9, `07` §3). L4.
 *
 * It draws one region's floor, platforms, ramps, obstacles and walls (the entries of
 * `buildColliderSet`, one box each, with an ink outline hull), the hazard patches, the portal
 * and its charge ring, and the boss telegraph circles. The region follows the snapshot's
 * `regionIndex`: a change tears the region's meshes down and builds the next region's, once,
 * never per frame. `update` allocates nothing. The shared body and outline materials belong to
 * the caller; everything else the world creates, it disposes.
 *
 * The world reads the snapshot and never writes it. It imports no scene module (the scene
 * imports the world), so the floor's size and noise come in through {@link FloorStyle}.
 */

import {
  Group,
  Mesh,
  type BufferGeometry,
  type MeshBasicMaterial,
  type MeshToonMaterial,
  type PlaneGeometry,
} from "three";
import { DEFAULT_MAP_ID, requireMap, requireRegion } from "@/content/maps";
import type { ColliderEntry, RegionDef } from "@/content/maps/verdant_wilds";
import {
  PORTAL_MODEL,
  buildModelGeometry,
  buildOutlineGeometry,
  outlineWidthM,
} from "@/render/models";
import { buildBoxSet } from "./boxes";
import { DECAL_CONFIG, PORTAL_SPIN_RAD_PER_TICK } from "./config";
import {
  createHazardDecals,
  createPortalDecals,
  createTelegraphDecals,
  type HazardDecals,
} from "./decals";
import { buildFloorGeometry, paintFloor, type FloorStyle } from "./floor";
import type { WorldFrame } from "./types";

/** What {@link createWorld} needs from the scene. */
export interface WorldOptions {
  /** The shared toon body material (vertex colours). Not disposed by the world. */
  readonly body: MeshToonMaterial;
  /** The shared outline material. Not disposed by the world. */
  readonly outline: MeshBasicMaterial;
  readonly floor: FloorStyle;
}

/** The static world. */
export interface World {
  /** Add this to the scene. */
  readonly root: Group;
  /** The region currently drawn. */
  readonly region: RegionDef;
  /** The drawn collider entries, in `buildColliderSet` order. */
  readonly entries: readonly ColliderEntry[];
  /** The drawn boxes, `BOX_FLOATS` (see `./boxes`) per entry, in entry order: the camera's static set (`R-4.3`). */
  readonly boxes: Float64Array;
  /** The ground plane. */
  readonly floor: Mesh;
  /** The mesh that draws every box. */
  readonly boxMesh: Mesh;
  /** The hazard decals of the current region. */
  readonly hazards: HazardDecals;
  /**
   * Draw `frame`: switch region when its `regionIndex` differs, then update hazards,
   * telegraphs and the portal. Returns `true` when the region changed this call, so the
   * caller can hand the camera the new static set. Allocates nothing unless the region changes.
   */
  update(frame: WorldFrame): boolean;
  /** Remove the world from its parent and free every geometry and material it created. */
  dispose(): void;
}

/** The boxes' outline hull and body, built for one region. */
interface RegionMeshes {
  readonly boxMesh: Mesh;
  readonly hullMesh: Mesh;
  readonly geometries: readonly BufferGeometry[];
}

/** Build the world, drawing region 1. */
export function createWorld(options: WorldOptions): World {
  const root = new Group();
  const regionRoot = new Group();
  const floorGeometry: PlaneGeometry = buildFloorGeometry(options.floor);
  const floor = new Mesh(floorGeometry, options.body);
  floor.frustumCulled = false;
  const telegraphs = createTelegraphDecals();
  const portalDecals = createPortalDecals();
  const portalBody = buildModelGeometry(PORTAL_MODEL);
  const portalHull = buildOutlineGeometry(portalBody, outlineWidthM(PORTAL_MODEL.outline));
  const portalMesh = new Mesh(portalBody, options.body);
  const portalHullMesh = new Mesh(portalHull, options.outline);
  const portalGroup = new Group();
  portalGroup.add(portalMesh, portalHullMesh);
  portalGroup.visible = false;
  root.add(floor, regionRoot, telegraphs.root, portalDecals.root, portalGroup);

  let regionIndex = 0;
  let mapId = DEFAULT_MAP_ID;
  let region: RegionDef = requireRegion(requireMap(mapId).regionOrder[0]!);
  let entries: readonly ColliderEntry[] = [];
  let boxes: Float64Array = new Float64Array(0);
  let meshes: RegionMeshes | null = null;
  let hazards: HazardDecals = createHazardDecals([]);
  let disposed = false;

  const unloadRegion = (): void => {
    if (meshes !== null) {
      regionRoot.remove(meshes.boxMesh, meshes.hullMesh);
      for (let i = 0; i < meshes.geometries.length; i += 1) meshes.geometries[i]!.dispose();
      meshes = null;
    }
    regionRoot.remove(hazards.root);
    hazards.dispose();
  };

  const loadRegion = (index: number, onMap: string): void => {
    unloadRegion();
    regionIndex = index;
    mapId = onMap;
    region = requireRegion(requireMap(onMap).regionOrder[index - 1]!);
    const set = buildBoxSet(region);
    entries = set.entries;
    boxes = set.boxes;
    const hull = buildOutlineGeometry(set.geometry, outlineWidthM("unit"));
    const boxMesh = new Mesh(set.geometry, options.body);
    const hullMesh = new Mesh(hull, options.outline);
    boxMesh.frustumCulled = false;
    hullMesh.frustumCulled = false;
    meshes = { boxMesh, hullMesh, geometries: [set.geometry, hull] };
    hazards = createHazardDecals(region.hazards);
    regionRoot.add(boxMesh, hullMesh, hazards.root);
    paintFloor(floorGeometry, region, options.floor);
    floor.position.y = region.floorY;
  };

  loadRegion(1, DEFAULT_MAP_ID);

  const world: World = {
    root,
    floor,
    get region(): RegionDef {
      return region;
    },
    get entries(): readonly ColliderEntry[] {
      return entries;
    },
    get boxes(): Float64Array {
      return boxes;
    },
    get boxMesh(): Mesh {
      return meshes!.boxMesh;
    },
    get hazards(): HazardDecals {
      return hazards;
    },

    update(frame: WorldFrame): boolean {
      if (disposed) return false;
      let changed = false;
      // A frame names its map (`R-26.1`); absent means Verdant Wilds. Region index 0 (Survival)
      // keeps the arena the world already shows, which is region 1 of the map.
      const wantedMap = frame.mapId ?? DEFAULT_MAP_ID;
      const order = requireMap(wantedMap).regionOrder;
      const wanted = frame.regionIndex === 0 && wantedMap !== mapId ? 1 : frame.regionIndex;
      if (
        wanted !== undefined &&
        (wanted !== regionIndex || wantedMap !== mapId) &&
        Number.isInteger(wanted) &&
        wanted >= 1 &&
        wanted <= order.length
      ) {
        loadRegion(wanted, wantedMap);
        changed = true;
      }

      hazards.update(frame.tick);
      const surfaceY = region.floorY + DECAL_CONFIG.liftM;
      telegraphs.update(
        frame.telegraphs,
        frame.telegraphCount ?? 0,
        frame.tick,
        frame.alpha,
        surfaceY,
      );

      const portal = frame.portal;
      if (frame.portalLive !== true || portal === undefined) {
        portalGroup.visible = false;
        portalDecals.update(0, 0, 0, null);
      } else {
        portalGroup.visible = true;
        portalGroup.position.set(portal.x, portal.y, portal.z);
        portalGroup.rotation.y = frame.tick * PORTAL_SPIN_RAD_PER_TICK;
        const charge = portal.chargeTicksMax > 0 ? portal.chargeTicks / portal.chargeTicksMax : 0;
        portalDecals.update(portal.x, portal.y + DECAL_CONFIG.liftM, portal.z, charge);
      }
      return changed;
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      unloadRegion();
      telegraphs.dispose();
      portalDecals.dispose();
      portalBody.dispose();
      portalHull.dispose();
      floorGeometry.dispose();
      root.remove(floor, regionRoot, telegraphs.root, portalDecals.root, portalGroup);
    },
  };
  return world;
}
