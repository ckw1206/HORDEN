/**
 * `render/scene/toon` — the cel-shading materials (`09` §10.9). L4. Creating a material
 * or a texture needs no GL context, so these are built and inspected headless.
 *
 * - The ramp is a `DataTexture` of `PRES_TOON_BANDS` texels, nearest-filtered, no mipmaps and
 *   no colour space, which is what `MeshToonMaterial.gradientMap` requires.
 * - The body material is a `MeshToonMaterial` reading vertex colours, with a fresnel rim term
 *   added to the fragment stage.
 * - The outline material draws back faces in `ink`; the hull geometry carries the width.
 */

import {
  BackSide,
  Color,
  DataTexture,
  MeshBasicMaterial,
  MeshToonMaterial,
  NearestFilter,
  NoColorSpace,
  RedFormat,
  UnsignedByteType,
  type WebGLProgramParametersWithUniforms,
  type Texture,
} from "three";
import { EMISSIVE_GAIN } from "@/render/materials";
import { LIGHT_CONFIG } from "./scene-config";
import {
  PALETTE_LINEAR,
  PRES_RIM_STRENGTH,
  PRES_TOON_BANDS,
  PRES_TOON_RAMP,
  type PaletteToken,
} from "@/render/models";

/** A three.js colour from a palette token, in linear light. */
export function tokenColor(token: PaletteToken): Color {
  const [r, g, b] = PALETTE_LINEAR[token];
  return new Color(r, g, b);
}

/**
 * `R-29.11`: a map's ambient colour, scaled up (hue kept) until its linear luminance reaches
 * `AMBIENT_LUMA_FLOOR`, so a dark map such as Ashen Highlands is as readable as Verdant Wilds.
 */
export function liftAmbient(color: Color): Color {
  const luma = 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
  if (luma > 0 && luma < LIGHT_CONFIG.ambientLumaFloor) {
    color.multiplyScalar(LIGHT_CONFIG.ambientLumaFloor / luma);
  }
  return color;
}

/** The nearest-filtered `PRES_TOON_BANDS`-texel ramp. The caller disposes it. */
export function createGradientMap(): DataTexture {
  const texels = new Uint8Array(PRES_TOON_BANDS);
  for (let i = 0; i < PRES_TOON_BANDS; i += 1) {
    texels[i] = Math.round((PRES_TOON_RAMP[i] ?? 1) * 255);
  }
  const texture = new DataTexture(texels, PRES_TOON_BANDS, 1, RedFormat, UnsignedByteType);
  texture.minFilter = NearestFilter;
  texture.magFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * The rim term: `rimStrength × rim × smoothstep` of the view-grazing fresnel, added to
 * the outgoing light before the output stage. `normal` and `vViewPosition` are the toon
 * fragment shader's own.
 */
const RIM_FRAGMENT = `
	{
		float rimFacing = 1.0 - saturate( dot( normalize( normal ), normalize( vViewPosition ) ) );
		float rimTerm = smoothstep( 0.55, 1.0, rimFacing );
		outgoingLight += uRimColor * ( uRimStrength * rimTerm );
	}
	#include <opaque_fragment>`;

/**
 * Patch a toon fragment shader with the rim term. Exported so a headless test can run it
 * on the stock shader text.
 */
export function patchRimShader(
  shader: Pick<WebGLProgramParametersWithUniforms, "uniforms" | "fragmentShader">,
  rimColor: Color,
  rimStrength: number,
): void {
  shader.uniforms.uRimColor = { value: rimColor };
  shader.uniforms.uRimStrength = { value: rimStrength };
  shader.fragmentShader = shader.fragmentShader
    .replace("void main() {", "uniform vec3 uRimColor;\nuniform float uRimStrength;\nvoid main() {")
    .replace("#include <opaque_fragment>", RIM_FRAGMENT);
}

/**
 * The joint stage (`R-27.2`, `R-27.3`): a vertex of a jointed model turns about its joint's
 * pivot by `walkAmp × walk × sin(walkPhase) + idleAmp × sin(idlePhase) + hitAmp × hit`.
 * `jointPivot` and `jointSwing` are static per-vertex attributes written by the model
 * builder (a torso vertex carries zeros, so it does not move); `instancePose` is the
 * per-instance `(walkPhase, walkAmount, hitFraction, idlePhase)`. A mesh with none of these
 * attributes reads the default attribute value, which gives an angle of zero, and is unchanged. The same stage runs in the outline hull's
 * shader so the hull follows the body.
 */
const JOINT_VERTEX_DECL = `attribute vec3 jointPivot;
attribute vec4 jointSwing;
attribute vec4 instancePose;
mat3 hzJointRotation( float axis, float a ) {
	float c = cos( a );
	float s = sin( a );
	if ( axis < 0.5 ) return mat3( 1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c );
	return mat3( c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c );
}
void main() {
	float hzAngle = jointSwing.x * instancePose.y * sin( instancePose.x )
		+ jointSwing.y * sin( instancePose.w ) + jointSwing.z * instancePose.z;
	mat3 hzJoint = hzJointRotation( jointSwing.w, hzAngle );`;

/**
 * Patch a vertex shader with the joint stage. Exported so a headless test can run it on the
 * stock shader text.
 */
export function patchJointShader(
  shader: Pick<WebGLProgramParametersWithUniforms, "vertexShader">,
): void {
  shader.vertexShader = shader.vertexShader
    .replace("void main() {", JOINT_VERTEX_DECL)
    .replace(
      "#include <beginnormal_vertex>",
      "#include <beginnormal_vertex>\n\tobjectNormal = hzJoint * objectNormal;",
    )
    .replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\n\ttransformed = jointPivot + hzJoint * ( transformed - jointPivot );",
    );
}

/** The body material shared by every lit model: vertex colours, the ramp and the rim. */
export function createToonMaterial(gradientMap: DataTexture): MeshToonMaterial {
  const material = new MeshToonMaterial({ vertexColors: true, gradientMap });
  const rimColor = tokenColor("rim");
  material.onBeforeCompile = (shader): void => {
    patchRimShader(shader, rimColor, PRES_RIM_STRENGTH);
    patchJointShader(shader);
  };
  material.customProgramCacheKey = (): string => "horden-toon-rim-joints";
  return material;
}

/** The outline material: back faces in `ink`, fogged like the body. */
export function createOutlineMaterial(): MeshBasicMaterial {
  const material = new MeshBasicMaterial({ color: tokenColor("ink"), side: BackSide });
  material.onBeforeCompile = (shader): void => {
    patchJointShader(shader);
  };
  material.customProgramCacheKey = (): string => "horden-outline-joints";
  return material;
}

/**
 * The body material of a loaded character model (`23` §8): one flat palette-slot colour read
 * from the file, the ramp and the rim, lit like every other model. An emissive slot (a
 * spell focus) keeps its glow.
 */
export function createCharacterToonMaterial(
  gradientMap: DataTexture,
  color: Color,
  emissive: Color,
  map: Texture | null = null,
): MeshToonMaterial {
  const material = new MeshToonMaterial({
    color,
    map,
    emissive: emissive.clone().multiplyScalar(EMISSIVE_GAIN),
    gradientMap,
  });
  const rimColor = tokenColor("rim");
  material.onBeforeCompile = (shader): void => {
    patchRimShader(shader, rimColor, PRES_RIM_STRENGTH);
  };
  material.customProgramCacheKey = (): string => "horden-character-toon-rim";
  return material;
}

/** `source` with the first `target` replaced; throws when `target` is absent, so a shader chunk three renames cannot silently drop the patch. */
function replaceChunk(source: string, target: string, replacement: string): string {
  if (!source.includes(target)) {
    throw new Error(
      `render/scene/toon: the outline patch found no "${target}" in the vertex shader`,
    );
  }
  return source.replace(target, replacement);
}

/**
 * Patch a basic vertex shader into the character outline pass (`R-27.16`): each vertex moves by
 * `uOutlineWidth` along its `outlineDirection` attribute, after the skin is applied so the line
 * follows every pose (`09` §10.9), and `uOutlineDepth` further from the camera. Throws when a
 * chunk it patches is missing. Exported so a headless test can run it on three's own shader.
 */
export function patchOutlineShader(
  shader: Pick<WebGLProgramParametersWithUniforms, "uniforms" | "vertexShader">,
  widthM: number,
  depthM: number,
): void {
  shader.uniforms.uOutlineWidth = { value: widthM };
  shader.uniforms.uOutlineDepth = { value: depthM };
  let v = shader.vertexShader;
  v = replaceChunk(
    v,
    "void main() {",
    "uniform float uOutlineWidth;\nuniform float uOutlineDepth;\nattribute vec3 outlineDirection;\nvoid main() {\n\tvec3 objectNormal = outlineDirection;",
  );
  // the push is the baked direction (already scaled, skinned like a normal), not the normal. It is
  // declared at the top of `main`: a plain mesh (a held prop) has no `USE_SKINNING`, and the basic
  // shader only includes `beginnormal_vertex` inside that block, so a declaration there is missing
  v = replaceChunk(v, "#include <beginnormal_vertex>", "objectNormal = outlineDirection;");
  v = replaceChunk(
    v,
    "#include <skinning_vertex>",
    "#include <skinning_vertex>\n\ttransformed += objectNormal * uOutlineWidth;",
  );
  // the hull sits `uOutlineDepth` further from the camera, so a back face that would poke
  // through a surface in front of it (thin or concave geometry) stays behind that surface
  // and only the rim beyond the silhouette shows
  v = replaceChunk(
    v,
    "#include <project_vertex>",
    "vec4 mvPosition = modelViewMatrix * vec4( transformed, 1.0 );\n\tmvPosition.z -= uOutlineDepth;\n\tgl_Position = projectionMatrix * mvPosition;",
  );
  shader.vertexShader = v;
}

/**
 * The outline of a skinned character: back faces in `ink`, moved `widthM` along the model's
 * baked `outlineDirection` after the skin is applied, and `depthM` further from the camera
 * (`R-27.16`, `09` §10.9).
 */
export function createCharacterOutlineMaterial(widthM: number, depthM = 0): MeshBasicMaterial {
  const material = new MeshBasicMaterial({ color: tokenColor("ink"), side: BackSide });
  material.onBeforeCompile = (shader): void => {
    patchOutlineShader(shader, widthM, depthM);
  };
  material.customProgramCacheKey = (): string => "horden-character-outline";
  return material;
}
