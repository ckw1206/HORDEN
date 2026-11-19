/**
 * `render/scene/loot-meshes` — the three.js side of {@link LootActors}: one additive, unlit
 * `InstancedMesh` each for the beams, the Ultimate ground rings and the gold heap sparkles
 * (`R-24.7`, `R-24.9`), reading the actors' pools. The instance colour carries the rarity
 * colour, so each set is one draw.
 */

import {
  Color,
  AdditiveBlending,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  MeshBasicMaterial,
  OctahedronGeometry,
  RingGeometry,
  type BufferGeometry,
  type Group,
} from "three";
import { LOOT_LIGHT_GAIN } from "./scene-config";
import { COLOR_FLOATS, MATRIX_FLOATS, type InstancePool } from "./instance-pool";
import { LOOT_BEAM_RADIUS_M, LOOT_RING_RADIUS_M, type LootActors } from "./loot-actors";

/** Presentation choice (no rule ID): the beam's opacity. */
const BEAM_OPACITY = 0.3;
/** Presentation choice (no rule ID): the ring's opacity. */
const RING_OPACITY = 0.7;
/** Presentation choice (no rule ID): the sparkle's half-size, metres. */
const SPARKLE_RADIUS_M = 0.09;
/** Radial segments of a beam and a ring. */
const SEGMENTS = 12;
/** The ring's inner radius as a fraction of its outer radius. */
const RING_INNER_FRACTION = 0.8;

/** The loot effect meshes; {@link sync} marks the live prefixes, {@link dispose} frees them. */
export interface LootMeshes {
  sync(): void;
  dispose(): void;
}

function additiveMaterial(opacity: number): MeshBasicMaterial {
  return new MeshBasicMaterial({
    // R-29.4: above 1, so a beam, ring or sparkle blooms.
    color: new Color(LOOT_LIGHT_GAIN, LOOT_LIGHT_GAIN, LOOT_LIGHT_GAIN),
    transparent: true,
    opacity,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
  });
}

/** Build the three meshes into `root`. */
export function createLootMeshes(actors: LootActors, root: Group): LootMeshes {
  // The beam is a unit-height open tube centred on its origin; the instance matrix sets the height.
  const beamGeometry = new CylinderGeometry(
    LOOT_BEAM_RADIUS_M,
    LOOT_BEAM_RADIUS_M,
    1,
    SEGMENTS,
    1,
    true,
  );
  const ringGeometry = new RingGeometry(
    LOOT_RING_RADIUS_M * RING_INNER_FRACTION,
    LOOT_RING_RADIUS_M,
    SEGMENTS * 2,
  );
  ringGeometry.rotateX(-Math.PI / 2);
  const sparkleGeometry = new OctahedronGeometry(SPARKLE_RADIUS_M);
  const beamMaterial = additiveMaterial(BEAM_OPACITY);
  const ringMaterial = additiveMaterial(RING_OPACITY);
  const sparkleMaterial = additiveMaterial(1);
  const sets: readonly (readonly [InstancePool, BufferGeometry, MeshBasicMaterial])[] = [
    [actors.beams, beamGeometry, beamMaterial],
    [actors.rings, ringGeometry, ringMaterial],
    [actors.sparkles, sparkleGeometry, sparkleMaterial],
  ];
  const meshes = sets.map(([pool, geometry, material]) => {
    const mesh = new InstancedMesh(geometry, material, pool.capacity);
    mesh.instanceMatrix = new InstancedBufferAttribute(pool.matrices, MATRIX_FLOATS);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.instanceColor = new InstancedBufferAttribute(pool.colors, COLOR_FLOATS);
    mesh.instanceColor.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.visible = false;
    root.add(mesh);
    return mesh;
  });

  return {
    sync(): void {
      for (let i = 0; i < meshes.length; i += 1) {
        const mesh = meshes[i]!;
        const live = sets[i]![0].live;
        mesh.count = live;
        mesh.visible = live > 0;
        // The whole attribute is re-sent: these sets hold at most the loot caps, a few
        // hundred floats, so a live-prefix range record would save nothing.
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor!.needsUpdate = true;
      }
    },
    dispose(): void {
      for (let i = 0; i < meshes.length; i += 1) meshes[i]!.dispose();
      beamGeometry.dispose();
      ringGeometry.dispose();
      sparkleGeometry.dispose();
      beamMaterial.dispose();
      ringMaterial.dispose();
      sparkleMaterial.dispose();
    },
  };
}
