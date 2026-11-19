// `render/materials` barrel (`09` §10.13, L4): the material registry, the procedural detail
// textures and the shared material library. Exported by name only.
export { MATERIAL_DEFS, MATERIAL_IDS } from "./registry";
export type { MaterialDef, MaterialId } from "./registry";
export {
  DETAIL_PATTERNS,
  PRES_DETAIL_TEX_PX,
  buildPatternTexels,
  createDetailTexture,
  samplePattern,
} from "./textures";
export type { DetailPattern } from "./textures";
export { EMISSIVE_GAIN, createMaterialLibrary, patchDetailShader } from "./library";
export type { MaterialLibrary } from "./library";
