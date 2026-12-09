/**
 * `render/models/enemy-models` — the rigged enemy models and their bake (`R-27.17`, `R-27.18`,
 * `23` §8.1). L4.
 *
 * A horde lane may be drawn from a rigged `.glb` (`public/assets/models/enemies`) instead of
 * its recipe. A horde draws hundreds of one kind at once, so a per-entity `SkinnedMesh` is out
 * (`09` §3.3 path 2): {@link bakeEnemy} samples every clip at {@link ENEMY_BAKE_FPS} into a
 * bone-matrix texture once, at load, and merges the model's primitives into one geometry with
 * a vertex colour per palette slot and the four bone indices and weights of each vertex. The
 * lane then draws the whole crowd as one `InstancedMesh` whose vertex shader skins each vertex
 * from the texture (`render/scene/baked-skin`), so a kind costs one draw call however many
 * stand on screen.
 *
 * {@link ENEMY_MODEL_FILES} is the registry: a lane without an entry keeps its recipe.
 */

import {
  AnimationMixer,
  BufferAttribute,
  Color,
  DataTexture,
  FloatType,
  LoopOnce,
  LoopRepeat,
  Matrix4,
  NearestFilter,
  NoColorSpace,
  RGBAFormat,
  type AnimationClip,
  type BufferGeometry,
  type MeshStandardMaterial,
  type Object3D,
  type Skeleton,
  type SkinnedMesh,
  Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { MESH_KIND, type MeshKindId } from "@/core/contracts";
import type { LoadedCharacter } from "./gltf";
import { DEMON_DIMS } from "./recipes/demons/dims";
import {
  MODEL_ENEMY_FACE_AHEAD_MIN_M,
  MODEL_ENEMY_FILE_BYTES_MAX,
  MODEL_ENEMY_COARSE_TRIANGLES_MAX,
  MODEL_ENEMY_TRIANGLES_MAX,
  MODEL_FOOT_TOL_M,
  MODEL_GLTF_MATERIALS_MAX,
} from "./joints";
import type { ModelViolation } from "./validate";

/** `R-27.18`: the frame rate the clips are sampled at, and the files are authored at. */
export const ENEMY_BAKE_FPS = 30;

/** The clips the bake keeps, in the order of the shader's clip table (`R-27.18`). */
export const ENEMY_BAKED_CLIPS = ["idle", "move", "attack", "hit", "death"] as const;

/** A baked clip's name. */
export type EnemyClipName = (typeof ENEMY_BAKED_CLIPS)[number];

/**
 * Each clip's index in the shader's clip table and in an instance's act (`R-27.18`): the one place
 * the order of {@link ENEMY_BAKED_CLIPS} becomes a number.
 */
export const ENEMY_CLIP_INDEX = Object.fromEntries(
  ENEMY_BAKED_CLIPS.map((name, index) => [name, index]),
) as Readonly<Record<EnemyClipName, number>>;

/** Clips that loop; the rest play once. */
const LOOPING: ReadonlySet<EnemyClipName> = new Set(["idle", "move"]);

/**
 * The registry (`R-27.17`): the model file, without its extension, that draws each horde lane;
 * `triangles` is what the file holds, kept here so the frame's worst case (`render/scene/lod`) is
 * known before the file loads (a test reads every file and compares).
 */
export interface EnemyModelEntry {
  readonly file: string;
  readonly triangles: { readonly lod0: number; readonly lod1: number };
}

/** One entry per horde lane that has a rigged model. */
export const ENEMY_MODEL_FILES: Readonly<Partial<Record<MeshKindId, EnemyModelEntry>>> = {
  [MESH_KIND.ENEMY_BASIC]: { file: "basic_crawler", triangles: { lod0: 1500, lod1: 482 } },
  [MESH_KIND.ENEMY_FAST]: { file: "fast_skitter", triangles: { lod0: 1500, lod1: 486 } },
  [MESH_KIND.ENEMY_TANK]: { file: "tank_bulwark", triangles: { lod0: 1499, lod1: 489 } },
  [MESH_KIND.ENEMY_RANGED]: { file: "ranged_spitter", triangles: { lod0: 1499, lod1: 466 } },
  [MESH_KIND.ENEMY_EXPLOSIVE]: { file: "explosive_bloom", triangles: { lod0: 1500, lod1: 489 } },
  [MESH_KIND.ENEMY_TREASURE]: { file: "treasure_imp", triangles: { lod0: 1500, lod1: 489 } },
  [MESH_KIND.ENEMY_ELITE]: { file: "elite_alpha", triangles: { lod0: 1500, lod1: 466 } },
  [MESH_KIND.ELITE_STORMSHELL]: { file: "elite_stormshell", triangles: { lod0: 1500, lod1: 483 } },
};

/** Where a baked clip sits in the bone texture and how it plays. */
export interface BakedClip {
  /** First texture row of the clip. */
  readonly start: number;
  /** Rows (frames) the clip holds. */
  readonly frames: number;
  readonly loop: boolean;
  /** The clip's length, seconds. */
  readonly seconds: number;
}

/** A rigged enemy model, ready for instanced skinning. */
export interface BakedEnemy {
  /** The full model: `position`, `normal`, `color`, `bakeBones` and `bakeWeights`. */
  readonly body: BufferGeometry;
  /** The coarse model over the same skeleton (`13` §7.5). */
  readonly coarse: BufferGeometry;
  /** The bone matrices of every frame of every clip, three texels per bone per row. */
  readonly boneTexture: DataTexture;
  /** Clips by name. */
  readonly clips: Readonly<Record<EnemyClipName, BakedClip>>;
  /** Metres walked per `move` cycle, measured when the file was built (`R-27.10`). */
  readonly strideM: number;
  readonly bones: number;
  readonly triangles: { readonly lod0: number; readonly lod1: number };
}

/** Texels one bone takes in a row: the three rows of its 3×4 matrix. */
export const BAKE_TEXELS_PER_BONE = 3;

/** Triangles of a geometry, indexed or not. */
function trianglesOf(geometry: BufferGeometry): number {
  const index = geometry.getIndex();
  return (index === null ? geometry.getAttribute("position").count : index.count) / 3;
}

/** The skinned meshes under the node named `level` (`lod0`, `lod1`), one per material. */
function meshesOfLevel(scene: Object3D, level: string): SkinnedMesh[] {
  const found: SkinnedMesh[] = [];
  scene.traverse((node) => {
    if ((node as SkinnedMesh).isSkinnedMesh !== true) return;
    for (let p: Object3D | null = node; p !== null && p !== scene; p = p.parent) {
      if (p.name === level || p.name.startsWith(`${level}_`) || p.name.startsWith(`${level}.`)) {
        found.push(node as SkinnedMesh);
        return;
      }
    }
  });
  return found;
}

/** One level's skinned meshes, merged into one geometry with the bake's vertex attributes. */
function mergeLevel(meshes: readonly SkinnedMesh[]): BufferGeometry {
  const parts = meshes.map((mesh) => {
    const geometry = mesh.geometry.clone();
    const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as
      MeshStandardMaterial | undefined;
    const colour = material?.color ?? new Color(1, 1, 1);
    const count = geometry.getAttribute("position").count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      colors[i * 3] = colour.r;
      colors[i * 3 + 1] = colour.g;
      colors[i * 3 + 2] = colour.b;
    }
    geometry.setAttribute("color", new BufferAttribute(colors, 3));
    for (const name of Object.keys(geometry.attributes)) {
      if (!["position", "normal", "color", "skinIndex", "skinWeight"].includes(name)) {
        geometry.deleteAttribute(name);
      }
    }
    return geometry;
  });
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  const index = merged.getAttribute("skinIndex");
  const weight = merged.getAttribute("skinWeight");
  const count = index.count;
  const bones = new Float32Array(count * 4);
  const weights = new Float32Array(count * 4);
  for (let i = 0; i < count; i += 1) {
    bones[i * 4] = index.getX(i);
    bones[i * 4 + 1] = index.getY(i);
    bones[i * 4 + 2] = index.getZ(i);
    bones[i * 4 + 3] = index.getW(i);
    weights[i * 4] = weight.getX(i);
    weights[i * 4 + 1] = weight.getY(i);
    weights[i * 4 + 2] = weight.getZ(i);
    weights[i * 4 + 3] = weight.getW(i);
  }
  merged.deleteAttribute("skinIndex");
  merged.deleteAttribute("skinWeight");
  merged.setAttribute("bakeBones", new BufferAttribute(bones, 4));
  merged.setAttribute("bakeWeights", new BufferAttribute(weights, 4));
  return merged;
}

/** The number a custom property of any node in the model carries, or `undefined`. */
function userNumber(scene: Object3D, key: string): number | undefined {
  let found: number | undefined;
  scene.traverse((node) => {
    const value = (node.userData as Record<string, unknown>)[key];
    if (found === undefined && typeof value === "number" && Number.isFinite(value)) found = value;
  });
  return found;
}

/** Every violation of an enemy model's own numbers against `R-27.17`, from what the bake reads. */
export function validateEnemyModel(
  facts: {
    readonly lod0Triangles: number;
    readonly lod1Triangles: number;
    readonly materials: number;
    readonly strideM: number | undefined;
    readonly sameSkeleton: boolean;
    readonly bytes?: number | undefined;
    /** Skinned meshes of either level that carry a UV set (`R-27.5`: none). */
    readonly uvMeshes?: number | undefined;
    readonly hasLevels: boolean;
  },
  file: string,
): ModelViolation[] {
  const out: ModelViolation[] = [];
  const fail = (field: string, message: string): void => {
    out.push({ file, field, rule: "R-27.17", message });
  };
  if (!facts.hasLevels) {
    fail("scene", "the file needs a skinned mesh named lod0 and one named lod1");
    return out;
  }
  if (facts.lod0Triangles > MODEL_ENEMY_TRIANGLES_MAX) {
    fail("lod0", `${facts.lod0Triangles} triangles exceed ${MODEL_ENEMY_TRIANGLES_MAX}`);
  }
  if (facts.lod1Triangles > MODEL_ENEMY_COARSE_TRIANGLES_MAX) {
    fail("lod1", `${facts.lod1Triangles} triangles exceed ${MODEL_ENEMY_COARSE_TRIANGLES_MAX}`);
  }
  if (facts.lod1Triangles >= facts.lod0Triangles) {
    fail("lod1", "the coarse level must be lighter than the full one");
  }
  if (facts.materials > MODEL_GLTF_MATERIALS_MAX) {
    fail("materials", `${facts.materials} materials exceed ${MODEL_GLTF_MATERIALS_MAX}`);
  }
  if (!facts.sameSkeleton) fail("lod1", "lod0 and lod1 must share one skeleton");
  if (facts.strideM === undefined || !(facts.strideM > 0)) {
    fail(
      "strideM",
      "the armature needs a positive strideM custom property (metres per walk cycle)",
    );
  }
  if (facts.bytes !== undefined && facts.bytes > MODEL_ENEMY_FILE_BYTES_MAX) {
    fail("file", `${facts.bytes} bytes exceed ${MODEL_ENEMY_FILE_BYTES_MAX}`);
  }
  if (facts.uvMeshes !== undefined && facts.uvMeshes > 0) {
    fail("uv", `${facts.uvMeshes} skinned meshes carry a UV set (R-27.5: a model has none)`);
  }
  return out;
}

/** The collider width of the lane drawn from `file` (`09` §3.4), metres; `undefined` for an unknown id. */
export function enemyColliderWidthM(file: string): number | undefined {
  return (DEMON_DIMS as Readonly<Record<string, { readonly w: number } | undefined>>)[file]?.w;
}

/** Every violation of an enemy model's idle pose against the frame of `R-27.1` and its collider (`09` §3.4). */
export function validateEnemyFrame(
  facts: {
    /** The idle pose's extent along X and its lowest Y, metres. */
    readonly widthM: number;
    readonly minY: number;
    /** Mean Z of the vertices the `head` bone owns in the idle pose; `undefined` with no head. */
    readonly headZ: number | undefined;
    /** World X of the `leg_l` and `leg_r` bones in the idle pose; `undefined` when absent. */
    readonly leftLegX: number | undefined;
    readonly rightLegX: number | undefined;
    /** The lane's collider width (`09` §3.4); required, the width check never skips. */
    readonly colliderWidthM: number;
  },
  file: string,
): ModelViolation[] {
  const out: ModelViolation[] = [];
  const fail = (field: string, message: string): void => {
    out.push({ file, field, rule: "R-27.17", message });
  };
  if (Math.abs(facts.minY) > MODEL_FOOT_TOL_M) {
    fail("frame", `the idle pose's feet sit ${facts.minY.toFixed(3)} m from y = 0 (R-27.1)`);
  }
  if (
    facts.leftLegX === undefined ||
    facts.rightLegX === undefined ||
    !(facts.leftLegX > 0) ||
    !(facts.rightLegX < 0)
  ) {
    fail("frame", "leg_l must stand on +X and leg_r on -X (R-27.1)");
  }
  if (!(facts.colliderWidthM > 0)) {
    fail("width", "the lane has no collider width to check the model against (09 §3.4)");
  } else if (facts.widthM < facts.colliderWidthM) {
    fail(
      "width",
      `${facts.widthM.toFixed(3)} m wide, narrower than its ${facts.colliderWidthM} m collider (09 §3.4)`,
    );
  }
  if (facts.headZ === undefined || !(facts.headZ >= MODEL_ENEMY_FACE_AHEAD_MIN_M)) {
    fail(
      "frame",
      `the model does not face +Z: its head lies ${facts.headZ?.toFixed(3) ?? "nowhere"} m ahead of the pivot, under ${MODEL_ENEMY_FACE_AHEAD_MIN_M} m (R-27.1)`,
    );
  }
  return out;
}

/** The skeleton's bone names, in joint order. */
function jointNames(skeleton: Skeleton): string[] {
  return skeleton.bones.map((bone) => bone.name);
}

/** The extent of `body` skinned with the bone-texture row `row`, as the vertex shader skins it. */
function idleExtent(
  body: BufferGeometry,
  texels: Float32Array,
  width: number,
  row: number,
  headBone: number,
): { minX: number; maxX: number; minY: number; maxZ: number; headZ: number | undefined } {
  const pos = body.getAttribute("position");
  const bones = body.getAttribute("bakeBones");
  const weights = body.getAttribute("bakeWeights");
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxZ = -Infinity;
  let headZSum = 0;
  let headCount = 0;
  for (let v = 0; v < pos.count; v += 1) {
    let x = 0;
    let y = 0;
    let z = 0;
    const px = pos.getX(v);
    const py = pos.getY(v);
    const pz = pos.getZ(v);
    for (let k = 0; k < 4; k += 1) {
      const w = weights.getComponent(v, k);
      if (w === 0) continue;
      const t = (row * width + bones.getComponent(v, k) * BAKE_TEXELS_PER_BONE) * 4;
      x += w * (texels[t]! * px + texels[t + 1]! * py + texels[t + 2]! * pz + texels[t + 3]!);
      y += w * (texels[t + 4]! * px + texels[t + 5]! * py + texels[t + 6]! * pz + texels[t + 7]!);
      z += w * (texels[t + 8]! * px + texels[t + 9]! * py + texels[t + 10]! * pz + texels[t + 11]!);
    }
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxZ = Math.max(maxZ, z);
    for (let k = 0; k < 4; k += 1) {
      if (weights.getComponent(v, k) > 0.5 && bones.getComponent(v, k) === headBone) {
        headZSum += z;
        headCount += 1;
      }
    }
  }
  return { minX, maxX, minY, maxZ, headZ: headCount > 0 ? headZSum / headCount : undefined };
}

/**
 * Bake a loaded, validated enemy character (`R-27.17`, `R-27.18`). Throws, naming `file`, the field
 * and the rule, on anything the bake cannot read or the file breaks: the budgets, the byte count
 * (`bytes`), the UV sets, and the frame and width against the lane's collider (`colliderWidthM`). The model is posed in place: pass a clone (`cloneCharacter`) if the
 * original is still wanted.
 */
export function bakeEnemy(
  character: Pick<LoadedCharacter, "gltf" | "summary">,
  file: string,
  bytes: number | undefined,
  colliderWidthM: number,
): BakedEnemy {
  const scene = character.gltf.scene;
  const lod0 = meshesOfLevel(scene, "lod0");
  const lod1 = meshesOfLevel(scene, "lod1");
  const hasLevels = lod0.length > 0 && lod1.length > 0;
  const skeleton = lod0[0]?.skeleton;
  const sameSkeleton =
    hasLevels &&
    skeleton !== undefined &&
    lod1.every((m) => jointNames(m.skeleton).join("|") === jointNames(skeleton).join("|"));
  const materials = new Set<string>();
  for (const mesh of lod0) {
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      materials.add(m.name);
    }
  }
  const count = (list: readonly SkinnedMesh[]): number =>
    list.reduce((sum, mesh) => sum + trianglesOf(mesh.geometry), 0);
  const strideM = userNumber(scene, "strideM");
  const uvMeshes = [...lod0, ...lod1].filter((mesh) =>
    Object.keys(mesh.geometry.attributes).some((name) => name.startsWith("uv")),
  ).length;
  const problems = validateEnemyModel(
    {
      lod0Triangles: count(lod0),
      lod1Triangles: count(lod1),
      materials: materials.size,
      strideM,
      sameSkeleton,
      bytes,
      uvMeshes,
      hasLevels,
    },
    file,
  );
  const breach = (list: readonly ModelViolation[]): string => {
    const lines = list.map((v) => `${v.file}: ${v.field}: ${v.message} (${v.rule})`);
    return `render/models: enemy model "${file}" breaks the model standard:\n${lines.join("\n")}`;
  };
  if (problems.length > 0 || skeleton === undefined || strideM === undefined) {
    throw new Error(breach(problems));
  }

  const clipByName = new Map<string, AnimationClip>();
  for (const clip of character.gltf.animations) clipByName.set(clip.name, clip);
  const table = {} as Record<EnemyClipName, BakedClip>;
  let rows = 0;
  for (const name of ENEMY_BAKED_CLIPS) {
    const clip = clipByName.get(name)!;
    const loop = LOOPING.has(name);
    const frames = Math.max(2, Math.round(clip.duration * ENEMY_BAKE_FPS) + (loop ? 0 : 1));
    table[name] = { start: rows, frames, loop, seconds: clip.duration };
    rows += frames;
  }

  const bones = skeleton.bones.length;
  const width = bones * BAKE_TEXELS_PER_BONE;
  const texels = new Float32Array(width * rows * 4);
  const mixer = new AnimationMixer(scene);
  const bind = lod0[0]!.bindMatrix;
  const bindInverse = lod0[0]!.bindMatrixInverse;
  const m = new Matrix4();
  const legAt = new Vector3();
  const e = m.elements;
  let leftLegX: number | undefined;
  let rightLegX: number | undefined;
  for (const name of ENEMY_BAKED_CLIPS) {
    const clip = clipByName.get(name)!;
    const baked = table[name];
    mixer.stopAllAction();
    const action = mixer.clipAction(clip);
    // A one-shot clip holds its last pose at its length instead of wrapping to the first.
    action.setLoop(baked.loop ? LoopRepeat : LoopOnce, Infinity);
    action.clampWhenFinished = true;
    action.play();
    for (let f = 0; f < baked.frames; f += 1) {
      mixer.setTime(Math.min(f / ENEMY_BAKE_FPS, clip.duration));
      scene.updateMatrixWorld(true);
      skeleton.update();
      if (name === "idle" && f === 0) {
        leftLegX = scene.getObjectByName("leg_l")?.getWorldPosition(legAt).x;
        rightLegX = scene.getObjectByName("leg_r")?.getWorldPosition(legAt).x;
      }
      for (let b = 0; b < bones; b += 1) {
        m.fromArray(skeleton.boneMatrices!, b * 16);
        m.premultiply(bindInverse).multiply(bind);
        const base = ((baked.start + f) * width + b * BAKE_TEXELS_PER_BONE) * 4;
        for (let r = 0; r < 3; r += 1) {
          texels[base + r * 4] = e[r]!;
          texels[base + r * 4 + 1] = e[4 + r]!;
          texels[base + r * 4 + 2] = e[8 + r]!;
          texels[base + r * 4 + 3] = e[12 + r]!;
        }
      }
    }
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(scene);

  const boneTexture = new DataTexture(texels, width, rows, RGBAFormat, FloatType);
  boneTexture.minFilter = NearestFilter;
  boneTexture.magFilter = NearestFilter;
  boneTexture.generateMipmaps = false;
  boneTexture.colorSpace = NoColorSpace;
  boneTexture.needsUpdate = true;

  const body = mergeLevel(lod0);
  const coarse = mergeLevel(lod1);
  const idle = idleExtent(
    body,
    texels,
    width,
    table.idle.start,
    skeleton.bones.findIndex((bone) => bone.name === "head"),
  );
  const frameProblems = validateEnemyFrame(
    {
      widthM: idle.maxX - idle.minX,
      minY: idle.minY,
      headZ: idle.headZ,
      leftLegX,
      rightLegX,
      colliderWidthM,
    },
    file,
  );
  if (frameProblems.length > 0) {
    body.dispose();
    coarse.dispose();
    boneTexture.dispose();
    throw new Error(breach(frameProblems));
  }
  return {
    body,
    coarse,
    boneTexture,
    clips: table,
    strideM,
    bones,
    triangles: { lod0: trianglesOf(body), lod1: trianglesOf(coarse) },
  };
}
