/**
 * `render/world/create-world` — the static world of the current region (`09` §10.9, `07` §3). L4.
 *
 * It draws one region's floor, platforms, ramps, obstacles and walls (the entries of
 * `buildColliderSet`, one box each, with an ink outline hull), the hazard patches, the portal
 * and its charge ring, and the boss telegraph circles. A defense frame draws the cleared Vigil of
 * Solenne copy of region 1 (D-706) with Solenne, her floor, her field marks and the gate portals. The region follows the snapshot's
 * `regionIndex`: a change tears the region's meshes down and builds the next region's, once,
 * never per frame. `update` allocates nothing. The shared body and outline materials belong to
 * the caller; everything else the world creates, it disposes.
 *
 * The world reads the snapshot and never writes it. It imports no scene module (the scene
 * imports the world), so the floor's size and noise come in through {@link FloorStyle}.
 */

import { decodeTerrain, sampleTerrain, type TerrainGrid } from "@/core/math";
import {
  Group,
  Mesh,
  type BufferGeometry,
  type MeshBasicMaterial,
  type MeshToonMaterial,
  type PlaneGeometry,
} from "three";
import { DEFAULT_MAP_ID, requireMap, requireRegion, vigilRegionKey } from "@/content/maps";
import type { ColliderEntry, RegionDef } from "@/content/maps/verdant_wilds";
import {
  PORTAL_MODEL,
  buildModelGeometry,
  buildOutlineGeometry,
  obstacleModelsOf,
  outlineWidthM,
} from "@/render/models";
import { buildBoxSet } from "./boxes";
import { DECAL_CONFIG, PORTAL_SPIN_RAD_PER_TICK } from "./config";
import { createPortalBeam } from "./portal-beam";
import { createGoddessActor, type GoddessFigureSource } from "./goddess-actor";
import { createFieldActor } from "./field-actor";
import { createGatePortals } from "./gate-portals";
import { createShrineFloor } from "./shrine-floor";
import { createHazardDecals, createPortalDecals, type HazardDecals } from "./decals";
import { buildFloorGeometry, paintFloor, type FloorStyle } from "./floor";
import { buildWaterGeometry } from "./water";
import { createTelegraphDecals } from "./telegraph-decals";
import type { WorldFrame } from "./types";

/** What {@link createWorld} needs from the scene. */
export interface WorldOptions {
  /** Loads Solenne's rigged figure; called when a defense run first draws her (D-698). */
  readonly goddessFigure?: GoddessFigureSource;
  /** The shared toon body material (vertex colours). Not disposed by the world. */
  readonly body: MeshToonMaterial;
  /** The shared outline material. Not disposed by the world. */
  readonly outline: MeshBasicMaterial;
  readonly floor: FloorStyle;
  /** The LOW effect tier (`R-25.14`): the gate portals keep fewer motes. */
  readonly lowEffects?: boolean;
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
  update(frame: WorldFrame, scaleOf?: ((handle: number) => number) | null): boolean;
  /**
   * Whether the models of the region's authored tree and rock obstacles are on screen: when they
   * are, the stone boxes they replace are hidden; until then those boxes are drawn.
   */
  setObstacleModelsDrawn(drawn: boolean): void;
  /** Remove the world from its parent and free every geometry and material it created. */
  dispose(): void;
}

/** The boxes' outline hull and body, built for one region. */
interface RegionMeshes {
  readonly boxMesh: Mesh;
  readonly hullMesh: Mesh;
  /** The boxes a model stands in for, and their hull; drawn until the models are. */
  readonly replaceableMeshes: readonly Mesh[];
  readonly geometries: readonly BufferGeometry[];
  /** The merged pond and shallows quads, when the region has water. */
  readonly waterMesh: Mesh | null;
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
  const portalBeam = createPortalBeam();
  // D-682: Solenne and her effects; hidden unless the frame carries a defense view.
  const goddess = createGoddessActor(options.body, options.outline, options.goddessFigure);
  const shrineFloor = createShrineFloor(options.body, options.outline);
  const field = createFieldActor();
  const portals = createGatePortals(options.lowEffects === true);
  const portalBody = buildModelGeometry(PORTAL_MODEL);
  const portalHull = buildOutlineGeometry(portalBody, outlineWidthM(PORTAL_MODEL.outline));
  const portalMesh = new Mesh(portalBody, options.body);
  const portalHullMesh = new Mesh(portalHull, options.outline);
  const portalGroup = new Group();
  portalGroup.add(portalMesh, portalHullMesh);
  portalGroup.visible = false;
  root.add(
    floor,
    regionRoot,
    shrineFloor.root,
    field.root,
    goddess.root,
    portals.root,
    telegraphs.root,
    portalBeam.root,
    portalDecals.root,
    portalGroup,
  );

  let regionIndex = 0;
  let mapId = DEFAULT_MAP_ID;
  // D-706: whether the region drawn is the cleared Vigil of Solenne copy.
  let vigil = false;
  let region: RegionDef = requireRegion(requireMap(mapId).regionOrder[0]!);
  let entries: readonly ColliderEntry[] = [];
  let boxes: Float64Array = new Float64Array(0);
  let meshes: RegionMeshes | null = null;
  let hazards: HazardDecals = createHazardDecals([]);
  let disposed = false;
  let modelsDrawn = false;
  let terrainGrid: TerrainGrid | null = null;

  const unloadRegion = (): void => {
    if (meshes !== null) {
      regionRoot.remove(meshes.boxMesh, meshes.hullMesh, ...meshes.replaceableMeshes);
      if (meshes.waterMesh !== null) regionRoot.remove(meshes.waterMesh);
      for (let i = 0; i < meshes.geometries.length; i += 1) meshes.geometries[i]!.dispose();
      meshes = null;
    }
    regionRoot.remove(hazards.root);
    hazards.dispose();
  };

  const loadRegion = (index: number, onMap: string, onVigil = false): void => {
    unloadRegion();
    regionIndex = index;
    mapId = onMap;
    vigil = onVigil;
    region = requireRegion(
      onVigil ? vigilRegionKey(onMap) : requireMap(onMap).regionOrder[index - 1]!,
    );
    const modelled = new Set(
      obstacleModelsOf(
        region.mapId,
        region.obstacles.map((o) => o.id),
      ).map((m) => m.obstacleId),
    );
    const set = buildBoxSet(region, (id) => modelled.has(id));
    entries = set.entries;
    boxes = set.boxes;
    const hull = buildOutlineGeometry(set.geometry, outlineWidthM("unit"));
    const boxMesh = new Mesh(set.geometry, options.body);
    const hullMesh = new Mesh(hull, options.outline);
    boxMesh.frustumCulled = false;
    hullMesh.frustumCulled = false;
    const replaceableMeshes: Mesh[] = [];
    const geometries = [set.geometry, hull];
    if (set.replaceable !== null) {
      const replaceableHull = buildOutlineGeometry(set.replaceable, outlineWidthM("unit"));
      geometries.push(set.replaceable, replaceableHull);
      replaceableMeshes.push(
        new Mesh(set.replaceable, options.body),
        new Mesh(replaceableHull, options.outline),
      );
      for (const mesh of replaceableMeshes) {
        mesh.frustumCulled = false;
        mesh.visible = !modelsDrawn;
      }
    }
    const waterGeometry = buildWaterGeometry(region.water);
    let waterMesh: Mesh | null = null;
    if (waterGeometry !== null) {
      geometries.push(waterGeometry);
      waterMesh = new Mesh(waterGeometry, options.body);
      waterMesh.frustumCulled = false;
      regionRoot.add(waterMesh);
    }
    meshes = { boxMesh, hullMesh, replaceableMeshes, geometries, waterMesh };
    terrainGrid = region.terrain === undefined ? null : decodeTerrain(region.terrain);
    hazards = createHazardDecals(region.hazards, terrainGrid, region.floorY);
    regionRoot.add(boxMesh, hullMesh, ...replaceableMeshes, hazards.root);
    paintFloor(floorGeometry, region, options.floor);
    floor.position.y = region.floorY;
  };

  loadRegion(1, DEFAULT_MAP_ID);
  /** The ground height under `(x, z)` in the current region. */
  const groundAt = (x: number, z: number): number =>
    region.floorY + (terrainGrid === null ? 0 : sampleTerrain(terrainGrid, x, z));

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

    setObstacleModelsDrawn(drawn: boolean): void {
      modelsDrawn = drawn;
      if (meshes === null) return;
      for (const mesh of meshes.replaceableMeshes) mesh.visible = !drawn;
    },

    update(frame: WorldFrame, scaleOf = null): boolean {
      if (disposed) return false;
      let changed = false;
      // A frame names its map (`R-26.1`); absent means Verdant Wilds. Region index 0 (Survival)
      // keeps the arena the world already shows, which is region 1 of the map.
      const wantedMap = frame.mapId ?? DEFAULT_MAP_ID;
      const order = requireMap(wantedMap).regionOrder;
      const wanted = frame.regionIndex === 0 && wantedMap !== mapId ? 1 : frame.regionIndex;
      const wantedVigil = frame.defense !== undefined;
      if (wantedVigil !== vigil) {
        // A defense run is always on its map's first region (`vigilRegionKey`).
        loadRegion(1, wantedMap, wantedVigil);
        changed = true;
      } else if (
        wanted !== undefined &&
        (wanted !== regionIndex || wantedMap !== mapId) &&
        Number.isInteger(wanted) &&
        wanted >= 1 &&
        wanted <= order.length
      ) {
        loadRegion(wanted, wantedMap, vigil);
        changed = true;
      }

      hazards.update(frame.tick);
      goddess.update(frame.defense, frame.tick, region.floorY);
      field.update(frame.defense, frame.tick, region.floorY);
      portals.update(frame.defense, frame.tick, groundAt);
      shrineFloor.place(frame.defense?.x, frame.defense?.z, region.floorY);
      const surfaceY = region.floorY + DECAL_CONFIG.liftM;
      telegraphs.update(frame, surfaceY, scaleOf, terrainGrid);

      const portal = frame.portal;
      if (frame.portalLive !== true || portal === undefined) {
        portalGroup.visible = false;
        portalDecals.update(0, 0, 0, null);
        portalBeam.update(false, 0, 0, 0, frame.tick);
      } else {
        portalGroup.visible = true;
        portalGroup.position.set(portal.x, portal.y, portal.z);
        portalGroup.rotation.y = frame.tick * PORTAL_SPIN_RAD_PER_TICK;
        const charge = portal.chargeTicksMax > 0 ? portal.chargeTicks / portal.chargeTicksMax : 0;
        portalDecals.update(portal.x, portal.y + DECAL_CONFIG.liftM, portal.z, charge);
        portalBeam.update(true, portal.x, portal.y, portal.z, frame.tick);
      }
      return changed;
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      unloadRegion();
      telegraphs.dispose();
      portalDecals.dispose();
      portalBeam.dispose();
      goddess.dispose();
      shrineFloor.dispose();
      field.dispose();
      portals.dispose();
      portalBody.dispose();
      portalHull.dispose();
      floorGeometry.dispose();
      root.remove(
        floor,
        regionRoot,
        shrineFloor.root,
        field.root,
        goddess.root,
        portals.root,
        telegraphs.root,
        portalDecals.root,
        portalGroup,
        portalBeam.root,
      );
    },
  };
  return world;
}
