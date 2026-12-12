/**
 * `render/scene/baked-skin` — instanced skinning from a bone texture (`R-27.18`, `23` §8.1). L4.
 *
 * The vertex stage a rigged enemy lane draws with. Each vertex carries the four bones and
 * weights it follows (`bakeBones`, `bakeWeights`); each instance carries `instancePose =
 * (walkPhase, walkAmount, recoil, idlePhase)`, the numbers the procedural animator already
 * writes, and `instanceAct = (clip, time, weight, 0)`, a one-shot clip laid over the gait. The
 * stage picks a row of the baked texture for each clip it needs, skins the vertex with the
 * blended matrix and hands the position and normal to the stock toon stages:
 *
 * - the base is `idle` mixed into `move` by the walk amount, the `move` clip's phase being the
 *   walk phase, so feet keep to the ground (`R-27.10`);
 * - an act (`attack`, `death`) mixes in by its weight; failing that the `hit` clip mixes in by the
 *   recoil, scrubbed from its first frame as the recoil fades.
 *
 * It reads three rows of a few bones per clip and allocates nothing; one `InstancedMesh` draws
 * every instance of a lane whatever the crowd. The outline hull skins with the same stage.
 */

import {
  BackSide,
  Color,
  MeshBasicMaterial,
  MeshToonMaterial,
  Vector4,
  type DataTexture,
  type WebGLProgramParametersWithUniforms,
} from "three";
import {
  ENEMY_BAKED_CLIPS,
  ENEMY_CLIP_INDEX,
  PRES_RIM_STRENGTH,
  type BakedEnemy,
  type EnemyClipName,
} from "@/render/models";
import { patchRimShader, tokenColor } from "./toon";

/** `R-27.18`: the share of the hit clip mixed in grows to one over this fraction of the recoil. */
export const ENEMY_HIT_BLEND_RAMP = 0.2;

/** The clip table the shader reads: `(start, frames, loop, 0)` per clip, in `ENEMY_BAKED_CLIPS` order. */
export function clipTable(baked: Pick<BakedEnemy, "clips">): Vector4[] {
  return ENEMY_BAKED_CLIPS.map((name: EnemyClipName) => {
    const c = baked.clips[name];
    return new Vector4(c.start, c.frames, c.loop ? 1 : 0, 0);
  });
}

const BAKE_DECL = `attribute vec4 bakeBones;
attribute vec4 bakeWeights;
attribute vec4 instancePose;
attribute vec4 instanceAct;
uniform highp sampler2D uBoneTex;
uniform vec4 uClip[${ENEMY_BAKED_CLIPS.length}];
mat4 hzBone( int bone, int row ) {
	vec4 r0 = texelFetch( uBoneTex, ivec2( bone * 3, row ), 0 );
	vec4 r1 = texelFetch( uBoneTex, ivec2( bone * 3 + 1, row ), 0 );
	vec4 r2 = texelFetch( uBoneTex, ivec2( bone * 3 + 2, row ), 0 );
	return mat4( r0.x, r1.x, r2.x, 0.0, r0.y, r1.y, r2.y, 0.0, r0.z, r1.z, r2.z, 0.0, r0.w, r1.w, r2.w, 1.0 );
}
mat4 hzSkin( int clip, float t ) {
	vec4 c = uClip[ clip ];
	float u = c.z > 0.5 ? fract( t ) : clamp( t, 0.0, 0.9999 );
	int row = int( c.x ) + int( u * c.y );
	mat4 m = bakeWeights.x * hzBone( int( bakeBones.x + 0.5 ), row );
	if ( bakeWeights.y > 0.0 ) m += bakeWeights.y * hzBone( int( bakeBones.y + 0.5 ), row );
	if ( bakeWeights.z > 0.0 ) m += bakeWeights.z * hzBone( int( bakeBones.z + 0.5 ), row );
	if ( bakeWeights.w > 0.0 ) m += bakeWeights.w * hzBone( int( bakeBones.w + 0.5 ), row );
	return m;
}
void main() {
	mat4 hzM;
	if ( instancePose.y >= 0.999 ) {
		hzM = hzSkin( ${ENEMY_CLIP_INDEX.move}, instancePose.x * 0.15915494 );
	} else if ( instancePose.y <= 0.001 ) {
		hzM = hzSkin( ${ENEMY_CLIP_INDEX.idle}, instancePose.w * 0.15915494 );
	} else {
		hzM = hzSkin( ${ENEMY_CLIP_INDEX.idle}, instancePose.w * 0.15915494 ) * ( 1.0 - instancePose.y )
			+ hzSkin( ${ENEMY_CLIP_INDEX.move}, instancePose.x * 0.15915494 ) * instancePose.y;
	}
	if ( instanceAct.z > 0.001 ) {
		hzM = hzM * ( 1.0 - instanceAct.z ) + hzSkin( int( instanceAct.x + 0.5 ), instanceAct.y ) * instanceAct.z;
	} else if ( instancePose.z > 0.001 ) {
		float hzHit = min( 1.0, instancePose.z / ${ENEMY_HIT_BLEND_RAMP.toFixed(3)} );
		hzM = hzM * ( 1.0 - hzHit ) + hzSkin( ${ENEMY_CLIP_INDEX.hit}, 1.0 - instancePose.z ) * hzHit;
	}
	mat3 hzN = mat3( hzM );`;

/**
 * Patch a vertex shader with the baked skin. Exported so a headless test can run it on the stock
 * shader text.
 */
export function patchBakedSkinShader(
  shader: Pick<WebGLProgramParametersWithUniforms, "vertexShader" | "uniforms">,
  boneTexture: DataTexture,
  clips: readonly Vector4[],
): void {
  shader.uniforms.uBoneTex = { value: boneTexture };
  shader.uniforms.uClip = { value: clips };
  shader.vertexShader = shader.vertexShader
    .replace("void main() {", BAKE_DECL)
    .replace(
      "#include <beginnormal_vertex>",
      "#include <beginnormal_vertex>\n\tobjectNormal = hzN * objectNormal;",
    )
    .replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\n\ttransformed = ( hzM * vec4( transformed, 1.0 ) ).xyz;",
    );
}

/**
 * A soft golden shine for a treasure model: a faint all-over emissive plus a stronger fresnel
 * emissive at the silhouette, so the edge glows (and blooms on HIGH) without a light or a
 * second draw. `base` and `edge` are linear gains on `color`.
 */
export interface BakedGlow {
  readonly color: Color;
  readonly base: number;
  readonly edge: number;
}

/** The Gilded Imp's shine: warm gold, slight. */
export const TREASURE_GLOW: BakedGlow = {
  color: new Color(1.0, 0.62, 0.12),
  base: 0.14,
  edge: 0.85,
};

const GLOW_FRAGMENT = `#include <emissivemap_fragment>
	{
		float glowFacing = 1.0 - saturate( dot( normalize( normal ), normalize( vViewPosition ) ) );
		totalEmissiveRadiance += uGlowColor * ( uGlowBase + uGlowEdge * smoothstep( 0.35, 1.0, glowFacing ) );
	}`;

/** The body material of a baked lane: vertex colours, the ramp, the rim and the baked skin. */
export function createBakedToonMaterial(
  gradientMap: DataTexture,
  baked: Pick<BakedEnemy, "boneTexture" | "clips">,
  glow?: BakedGlow,
): MeshToonMaterial {
  const material = new MeshToonMaterial({ vertexColors: true, gradientMap });
  const rim: Color = tokenColor("rim");
  const clips = clipTable(baked);
  material.onBeforeCompile = (shader): void => {
    patchRimShader(shader, rim, PRES_RIM_STRENGTH);
    patchBakedSkinShader(shader, baked.boneTexture, clips);
    if (glow !== undefined) {
      shader.uniforms.uGlowColor = { value: glow.color };
      shader.uniforms.uGlowBase = { value: glow.base };
      shader.uniforms.uGlowEdge = { value: glow.edge };
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "void main() {",
          "uniform vec3 uGlowColor;\nuniform float uGlowBase;\nuniform float uGlowEdge;\nvoid main() {",
        )
        .replace("#include <emissivemap_fragment>", GLOW_FRAGMENT);
    }
  };
  material.customProgramCacheKey = (): string =>
    glow === undefined ? "horden-toon-baked-skin" : "horden-toon-baked-skin-glow";
  return material;
}

/** The outline material of a baked lane: back faces in `ink`, skinned like the body. */
export function createBakedOutlineMaterial(
  baked: Pick<BakedEnemy, "boneTexture" | "clips">,
): MeshBasicMaterial {
  const material = new MeshBasicMaterial({ color: tokenColor("ink"), side: BackSide });
  const clips = clipTable(baked);
  material.onBeforeCompile = (shader): void => {
    patchBakedSkinShader(shader, baked.boneTexture, clips);
  };
  material.customProgramCacheKey = (): string => "horden-outline-baked-skin";
  return material;
}
