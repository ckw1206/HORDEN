/**
 * `render/scene/goddess-figure` — Solenne's rigged model, loaded and dressed as any character (D-698).
 * It has a hero's twelve clips and skeleton under its own triangle cap (`R-27.5`).
 *
 * Her shaders flatten whatever the pose pushes below her floor onto it: when she falls, her cape
 * and back armour lie flat on the dais and her body lies on them, instead of sinking through it.
 */

import { SOLENNE_MODEL, loadCharacterGltf } from "@/render/models";
import type { DataTexture, Material, SkinnedMesh, WebGLProgramParametersWithUniforms } from "three";
import { createCharacterModel, type CharacterModel } from "./character-model";

/** How much of a depth below the floor is kept, so flattened layers keep their order. */
const BELOW_KEPT = 0.03;

export interface GoddessFigureModel extends CharacterModel {
  /** The world height nothing of her is drawn below. */
  setFloor(y: number): void;
}

/** Patch `material` so its skinned vertices never go below `floor.value` (world metres). */
function clampToFloor(material: Material, floor: { value: number }): void {
  const before = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer): void => {
    before(shader, renderer);
    shader.uniforms.uFloorY = floor;
    const clamp =
      "\n\tvec4 floorW = modelMatrix * vec4( transformed, 1.0 );" +
      "\n\tif ( floorW.y < uFloorY ) {" +
      `\n\t\tfloorW.y = uFloorY + ( floorW.y - uFloorY ) * ${BELOW_KEPT.toFixed(3)};` +
      "\n\t\ttransformed = ( inverse( modelMatrix ) * floorW ).xyz;\n\t}";
    const pushed = "transformed += objectNormal * uOutlineWidth;";
    let v = shader.vertexShader.replace("void main() {", "uniform float uFloorY;\nvoid main() {");
    v = v.includes(pushed)
      ? v.replace(pushed, pushed + clamp)
      : v.replace("#include <skinning_vertex>", "#include <skinning_vertex>" + clamp);
    if (!v.includes("floorW")) throw new Error("goddess-figure: the floor clamp found no hook");
    shader.vertexShader = v;
  };
  material.customProgramCacheKey = (): string => `${key()}-floor`;
}

export async function loadGoddessFigure(
  baseUrl: string,
  gradientMap: DataTexture,
): Promise<GoddessFigureModel> {
  const character = await loadCharacterGltf(
    `${baseUrl}assets/models/${SOLENNE_MODEL.file}.glb`,
    "goddess",
  );
  const model = await createCharacterModel(character, gradientMap);
  const floor = { value: -1e9 };
  const patched = new Set<Material>();
  model.root.traverse((node) => {
    const mesh = node as SkinnedMesh;
    if (mesh.isSkinnedMesh !== true) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (patched.has(m)) continue;
      patched.add(m);
      clampToFloor(m, floor);
    }
  });
  return Object.assign(model, {
    setFloor(y: number): void {
      floor.value = y;
    },
  });
}
