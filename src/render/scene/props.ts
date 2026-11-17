/**
 * `render/scene/props` — the scattered decoration (`09` §10.9). L4. Each prop kind is one
 * instanced mesh (plus one outline mesh when its recipe has an outline), placed once at
 * creation from a position hash: the same kind index and instance index always give the
 * same transform, and nothing draws a random number. Props are static, so no per-frame
 * work follows. A recipe with no entry in `PROP_CONFIG` is not placed.
 */

import {
  InstancedMesh,
  StaticDrawUsage,
  type BufferGeometry,
  type Material,
  type MeshToonMaterial,
  type MeshBasicMaterial,
} from "three";
import {
  PROP_MODELS,
  PRES_GRASS_TUFT_MAX,
  buildModelGeometry,
  buildOutlineGeometry,
  outlineWidthM,
} from "@/render/models";
import { placeProp, type PropPlacement } from "@/content/maps";
import { PROP_CONFIG } from "./scene-config";
import { MATRIX_FLOATS } from "./instance-pool";
import { composeInstanceMatrix } from "./snapshot-bridge";

/** How a prop kind is placed. */
interface PropPlacementConfig {
  readonly count: number;
  readonly minScale: number;
  readonly maxScale: number;
}

/**
 * Write `count` instance matrices of kind `kindIndex` into `out`, from the hash alone
 * (`content/maps`' {@link placeProp}, which the sim reads for the colliders of the big props).
 * Positions fall in a square of half-width `spreadM` round the origin and outside `clearRadiusM`
 * of it. Deterministic: the result is a function of the arguments.
 */
export function placeProps(
  out: Float32Array,
  kindIndex: number,
  count: number,
  minScale: number,
  maxScale: number,
  spreadM: number,
  clearRadiusM: number,
): void {
  const at: PropPlacement = { x: 0, z: 0, yaw: 0, scale: 1 };
  for (let i = 0; i < count; i += 1) {
    placeProp(at, kindIndex, i, minScale, maxScale, spreadM, clearRadiusM);
    composeInstanceMatrix(
      out,
      i * MATRIX_FLOATS,
      at.x,
      0,
      at.z,
      at.yaw,
      at.scale,
      at.scale,
      at.scale,
    );
  }
}

/** The placed props: meshes to add to the scene and the GPU resources they own. */
export interface PropField {
  readonly meshes: readonly InstancedMesh[];
  readonly geometries: readonly BufferGeometry[];
}

/** Build every configured prop kind. The caller disposes the geometries (materials are shared). */
export function createProps(body: MeshToonMaterial, outline: MeshBasicMaterial): PropField {
  const meshes: InstancedMesh[] = [];
  const geometries: BufferGeometry[] = [];
  const configs = PROP_CONFIG.kinds as Readonly<Record<string, PropPlacementConfig | undefined>>;
  for (let kind = 0; kind < PROP_MODELS.length; kind += 1) {
    const recipe = PROP_MODELS[kind]!;
    const config = configs[recipe.id];
    if (config === undefined) continue;
    const count =
      recipe.id === "grass_tuft" ? Math.min(config.count, PRES_GRASS_TUFT_MAX) : config.count;
    if (count < 1) continue;

    const matrices = new Float32Array(count * MATRIX_FLOATS);
    placeProps(
      matrices,
      kind,
      count,
      config.minScale,
      config.maxScale,
      PROP_CONFIG.spreadM,
      PROP_CONFIG.clearRadiusM,
    );
    const geometry = buildModelGeometry(recipe);
    geometries.push(geometry);
    const bodyMesh = makeStaticMesh(geometry, body, matrices, count);
    meshes.push(bodyMesh);

    const width = outlineWidthM(recipe.outline);
    if (width > 0) {
      const hull = buildOutlineGeometry(geometry, width);
      geometries.push(hull);
      const hullMesh = makeStaticMesh(hull, outline, matrices, count);
      hullMesh.instanceMatrix = bodyMesh.instanceMatrix;
      meshes.push(hullMesh);
    }
  }
  return { meshes, geometries };
}

/** A static instanced mesh over `matrices`. */
function makeStaticMesh(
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
  return mesh;
}
