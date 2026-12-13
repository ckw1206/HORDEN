/**
 * `render/world/decals` — the ground decals: hazard patches and the portal's activation ring and
 * charge fill (the attack telegraphs are `telegraph-decals`). L4. Three.js scene objects built headless (no GL
 * context needed). A decal is an unlit, alpha-blended flat shape with depth writes off, drawn
 * above the ground and below the actors (`09` §8.3).
 *
 * Hazard decals use the reserved `warning` token (`09` §10.3). A hazard's pulse reads the tick,
 * so a replay shows the same pulse.
 */

import {
  CircleGeometry,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  RingGeometry,
} from "three";
import { TICKS_PER_SECOND } from "@/core";
import { sampleTerrainInto, type TerrainGrid } from "@/core/math";
import type { HazardDef } from "@/content/hazards";
import { PALETTE_LINEAR } from "@/render/models";
import type { PaletteToken } from "@/render/models";
import { DECAL_CONFIG, PORTAL_RING_RADIUS_M } from "./config";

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

/** One decal group: the object to add to the scene and everything it owns. */
export interface DecalGroup {
  readonly root: Group;
  /** Free every geometry and material the group owns. */
  dispose(): void;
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
export function createHazardDecals(
  hazards: readonly HazardDef[],
  terrain: TerrainGrid | null = null,
  floorY = 0,
): HazardDecals {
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
    // On a hill the flat decal rides the highest ground under its footprint (construction only).
    let baseY = a.minY;
    if (terrain !== null) {
      const probe = new Float64Array(1);
      const cx = (a.minX + a.maxX) / 2;
      const cz = (a.minZ + a.maxZ) / 2;
      const xs = [a.minX, a.maxX, cx];
      const zs = [a.minZ, a.maxZ, cz];
      for (const x of xs) {
        for (const z of zs) {
          sampleTerrainInto(terrain, x, z, probe, 0);
          if (floorY + probe[0]! > baseY) baseY = floorY + probe[0]!;
        }
      }
    }
    mesh.position.set((a.minX + a.maxX) / 2, baseY + DECAL_CONFIG.liftM, (a.minZ + a.maxZ) / 2);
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
