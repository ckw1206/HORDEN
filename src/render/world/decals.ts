/**
 * `render/world/decals` — the ground decals: boss telegraph circles, hazard patches and the
 * portal's activation ring and charge fill. L4. Three.js scene objects built headless (no GL
 * context needed). A decal is an unlit, alpha-blended flat shape with depth writes off, drawn
 * above the ground and below the actors (`09` §8.3).
 *
 * Telegraph and hazard decals use the reserved `warning` token and nothing else does
 * (`09` §10.3). A telegraph's progress is read from the snapshot's tick, its start and its end
 * tick, interpolated by `alpha`, never from frame time (`09` §8.1). A hazard's pulse reads the
 * tick too, so a replay shows the same pulse.
 */

import {
  CircleGeometry,
  Color,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  RingGeometry,
  type BufferGeometry,
} from "three";
import { TICKS_PER_SECOND } from "@/core";
import type { HazardDef } from "@/content/hazards";
import { PALETTE_LINEAR } from "@/render/models";
import type { PaletteToken } from "@/render/models";
import {
  DECAL_CONFIG,
  PORTAL_RING_RADIUS_M,
  TELEGRAPH_CAPACITY,
  TELEGRAPH_ROW_FLOATS,
} from "./config";

const DECAL_RENDER_ORDER = 1;

/** A flat `RingGeometry` of outer radius 1 in the XZ plane. */
function flatRing(innerFraction: number): RingGeometry {
  const ring = new RingGeometry(innerFraction, 1, DECAL_CONFIG.segments);
  ring.rotateX(-Math.PI / 2);
  return ring;
}

/** A flat unit-radius disc in the XZ plane. */
function flatDisc(): CircleGeometry {
  const disc = new CircleGeometry(1, DECAL_CONFIG.segments);
  disc.rotateX(-Math.PI / 2);
  return disc;
}

/** An unlit translucent decal material in `token`, linear light. */
function decalMaterial(token: PaletteToken, opacity: number): MeshBasicMaterial {
  const [r, g, b] = PALETTE_LINEAR[token];
  return new MeshBasicMaterial({
    color: new Color(r, g, b),
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}

/** Write a Y-up matrix translating to `(x, y, z)` and scaling X and Z by `s`, at `offset` of `out`. */
function writeFlatMatrix(
  out: Float32Array,
  offset: number,
  x: number,
  y: number,
  z: number,
  s: number,
): void {
  out[offset] = s;
  out[offset + 1] = 0;
  out[offset + 2] = 0;
  out[offset + 3] = 0;
  out[offset + 4] = 0;
  out[offset + 5] = 1;
  out[offset + 6] = 0;
  out[offset + 7] = 0;
  out[offset + 8] = 0;
  out[offset + 9] = 0;
  out[offset + 10] = s;
  out[offset + 11] = 0;
  out[offset + 12] = x;
  out[offset + 13] = y;
  out[offset + 14] = z;
  out[offset + 15] = 1;
}

/** One decal group: the object to add to the scene and everything it owns. */
export interface DecalGroup {
  readonly root: Group;
  /** Free every geometry and material the group owns. */
  dispose(): void;
}

/** The telegraph circles. */
export interface TelegraphDecals extends DecalGroup {
  readonly fill: InstancedMesh;
  readonly ring: InstancedMesh;
  /**
   * Draw `count` rows of `rows` (`[x, z, radius, startTick, endTick]` each) at `tick + alpha`.
   * Rows beyond the pool capacity are dropped. `y` is the surface height. Allocates nothing.
   */
  update(
    rows: Float32Array | undefined,
    count: number,
    tick: number,
    alpha: number,
    y: number,
  ): void;
}

/** Build the telegraph circles: one instanced fill and one instanced outline. */
export function createTelegraphDecals(): TelegraphDecals {
  const fillGeometry = flatDisc();
  const ringGeometry = flatRing(1 - DECAL_CONFIG.ringWidthFraction);
  const fillMaterial = decalMaterial("warning", DECAL_CONFIG.telegraphFillOpacity);
  const ringMaterial = decalMaterial("warning", DECAL_CONFIG.telegraphRingOpacity);
  const make = (geometry: BufferGeometry, material: MeshBasicMaterial): InstancedMesh => {
    const mesh = new InstancedMesh(geometry, material, TELEGRAPH_CAPACITY);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.renderOrder = DECAL_RENDER_ORDER;
    mesh.count = 0;
    mesh.visible = false;
    return mesh;
  };
  const fill = make(fillGeometry, fillMaterial);
  const ring = make(ringGeometry, ringMaterial);
  const root = new Group();
  root.add(fill, ring);

  return {
    root,
    fill,
    ring,
    update(rows, count, tick, alpha, y): void {
      let live = 0;
      if (rows !== undefined) {
        const n = Math.min(
          count,
          TELEGRAPH_CAPACITY,
          Math.floor(rows.length / TELEGRAPH_ROW_FLOATS),
        );
        const fillMatrices = fill.instanceMatrix.array as Float32Array;
        const ringMatrices = ring.instanceMatrix.array as Float32Array;
        const now = tick + alpha;
        for (let i = 0; i < n; i += 1) {
          const at = i * TELEGRAPH_ROW_FLOATS;
          const start = rows[at + 3]!;
          const span = rows[at + 4]! - start;
          const progress = span > 0 ? Math.min(1, Math.max(0, (now - start) / span)) : 1;
          const radius = rows[at + 2]!;
          writeFlatMatrix(fillMatrices, live * 16, rows[at]!, y, rows[at + 1]!, radius * progress);
          writeFlatMatrix(ringMatrices, live * 16, rows[at]!, y, rows[at + 1]!, radius);
          live += 1;
        }
      }
      fill.count = live;
      ring.count = live;
      fill.visible = live > 0;
      ring.visible = live > 0;
      fill.instanceMatrix.needsUpdate = true;
      ring.instanceMatrix.needsUpdate = true;
    },
    dispose(): void {
      fill.dispose();
      ring.dispose();
      fillGeometry.dispose();
      ringGeometry.dispose();
      fillMaterial.dispose();
      ringMaterial.dispose();
    },
  };
}

/** The portal's activation ring and its charge fill. */
export interface PortalDecals extends DecalGroup {
  readonly ring: Mesh;
  readonly fill: Mesh;
  /** Show the ring at `(x, y, z)` with the fill at `charge` of 1, or hide both when `charge` is `null`. */
  update(x: number, y: number, z: number, charge: number | null): void;
}

/** Build the portal's ring (radius `R-1.9`'s activation radius) and charge fill. */
export function createPortalDecals(): PortalDecals {
  const ringGeometry = flatRing(1 - DECAL_CONFIG.ringWidthFraction);
  const fillGeometry = flatDisc();
  const ringMaterial = decalMaterial("orb_xp", DECAL_CONFIG.telegraphRingOpacity);
  const fillMaterial = decalMaterial("orb_heal", DECAL_CONFIG.telegraphFillOpacity);
  const ring = new Mesh(ringGeometry, ringMaterial);
  const fill = new Mesh(fillGeometry, fillMaterial);
  for (const mesh of [ring, fill]) {
    mesh.frustumCulled = false;
    mesh.renderOrder = DECAL_RENDER_ORDER;
    mesh.visible = false;
  }
  ring.scale.set(PORTAL_RING_RADIUS_M, 1, PORTAL_RING_RADIUS_M);
  const root = new Group();
  root.add(ring, fill);

  return {
    root,
    ring,
    fill,
    update(x, y, z, charge): void {
      const shown = charge !== null;
      ring.visible = shown;
      fill.visible = shown && charge > 0;
      if (!shown) return;
      ring.position.set(x, y, z);
      fill.position.set(x, y, z);
      const radius = PORTAL_RING_RADIUS_M * Math.min(1, Math.max(0, charge));
      fill.scale.set(radius, 1, radius);
    },
    dispose(): void {
      ringGeometry.dispose();
      fillGeometry.dispose();
      ringMaterial.dispose();
      fillMaterial.dispose();
    },
  };
}

/** One region's hazard patches. */
export interface HazardDecals extends DecalGroup {
  /** One decal mesh per hazard, in `HazardDef` order. */
  readonly meshes: readonly Mesh[];
  /** Sweep every decal's opacity by its own pulse period at `tick`. Allocates nothing. */
  update(tick: number): void;
}

/** Build a decal over each hazard's footprint, in the `warning` token (`09` §8.2). */
export function createHazardDecals(hazards: readonly HazardDef[]): HazardDecals {
  const geometry = new PlaneGeometry(1, 1);
  geometry.rotateX(-Math.PI / 2);
  const materials: MeshBasicMaterial[] = [];
  const meshes: Mesh[] = [];
  const periodsS: number[] = [];
  const root = new Group();
  for (let i = 0; i < hazards.length; i += 1) {
    const def = hazards[i]!;
    const a = def.aabb;
    const material = decalMaterial("warning", DECAL_CONFIG.hazardOpacityMax);
    const mesh = new Mesh(geometry, material);
    mesh.position.set((a.minX + a.maxX) / 2, a.minY + DECAL_CONFIG.liftM, (a.minZ + a.maxZ) / 2);
    mesh.scale.set(a.maxX - a.minX, 1, a.maxZ - a.minZ);
    mesh.frustumCulled = false;
    mesh.renderOrder = DECAL_RENDER_ORDER;
    materials.push(material);
    meshes.push(mesh);
    periodsS.push(def.telegraph.pulsePeriodS);
    root.add(mesh);
  }

  return {
    root,
    meshes,
    update(tick): void {
      for (let i = 0; i < materials.length; i += 1) {
        const phase = tick / TICKS_PER_SECOND / periodsS[i]!;
        const wave = 0.5 + 0.5 * Math.cos(phase * Math.PI * 2);
        materials[i]!.opacity =
          DECAL_CONFIG.hazardOpacityMin +
          (DECAL_CONFIG.hazardOpacityMax - DECAL_CONFIG.hazardOpacityMin) * wave;
      }
    },
    dispose(): void {
      geometry.dispose();
      for (let i = 0; i < materials.length; i += 1) materials[i]!.dispose();
    },
  };
}
