/**
 * `render/models/gltf` — the glTF seam of the model standard (`23` §8, `R-27.4`, `R-27.5`).
 * L4.
 *
 * The player classes and the bosses are meant to be rigged glTF models. No model is
 * authored yet, so nothing in the registry reads this module; it holds the two things a
 * swap needs and nothing else:
 *
 * - {@link validateGltfCharacter} checks a loaded model against the standard, naming the
 *   file, the field and the rule ID, from a plain {@link GltfSummary} so it runs headless;
 * - {@link loadCharacterGltf} loads and validates a `.glb`, and {@link cloneCharacter}
 *   gives each entity its own skeleton (`SkeletonUtils.clone`).
 *
 * The meshopt decoder ships inside three and is wired; DRACO and KTX2 are not (a conforming
 * model has no authored textures, `09` §11.3).
 */

import {
  Box3,
  FileLoader,
  LoaderUtils,
  type AnimationClip,
  type Bone,
  type BufferGeometry,
  type Group,
  type Material,
  type Mesh,
  type Object3D,
  type SkinnedMesh,
  Vector3,
} from "three";
import { applyPropFlip, propFlipOf } from "./gltf-fixups";
import {
  MODEL_BONES_ENEMY_MAX,
  MODEL_BONES_HERO_MAX,
  MODEL_FOOT_TOL_M,
  MODEL_GLTF_MATERIALS_MAX,
  MODEL_GODDESS_TRIANGLES_MAX,
  MODEL_PLAYER_TRIANGLES_MAX,
} from "./joints";
import type { ModelViolation } from "./validate";

/** Clips every character carries (`R-27.4`); `move` is the walk pose (`09` §11.3). */
export const GLTF_CLIPS: readonly string[] = ["idle", "move", "attack", "cast", "hit", "death"];

/** The six clips a player class adds (`R-27.9`). */
export const GLTF_PLAYER_CLIPS: readonly string[] = [
  "walk",
  "sprint",
  "jump_start",
  "jump_loop",
  "jump_land",
  "roll",
];

/** The four clips a boss adds (`09` §11.3). */
export const GLTF_BOSS_CLIPS: readonly string[] = ["windup", "active", "recovery", "phase_break"];

/** Bones a character skeleton must name after the standard joints (`R-27.2`, `R-27.6`). */
export const GLTF_REQUIRED_BONES: readonly string[] = ["head", "leg_l", "leg_r"];

/** The parts of a loaded model the validator reads. */
export interface GltfSummary {
  readonly boneNames: readonly string[];
  readonly clipNames: readonly string[];
  /** Lowest point of the bind pose, metres. */
  readonly minY: number;
  /** The root's scale on each axis; the standard is uniform 1 (`R-27.1`). */
  readonly rootScale: readonly [number, number, number];
  /** Materials in the file; absent is not checked. */
  readonly materialCount?: number;
  /** Triangles over every mesh; absent is not checked. */
  readonly triangleCount?: number;
  /** Images, textures and samplers the file declares (`R-27.5`: none); absent is not checked. */
  readonly imageCount?: number;
  readonly textureCount?: number;
  readonly samplerCount?: number;
}

/**
 * What a model is for: a boss carries extra clips and a larger bone budget, and the goddess has a
 * hero's clips and skeleton under her own triangle cap (`R-27.5`).
 */
export type GltfRole = "enemy" | "hero" | "boss" | "goddess";

/** The parts of a loaded glTF the seam reads; `GLTF` from `GLTFLoader` satisfies it. */
export interface LoadedGltf {
  readonly scene: Group | Object3D;
  readonly animations: readonly AnimationClip[];
  /** The loader's parser, whose `json` is the file's glTF document. */
  readonly parser?: { readonly json: Readonly<Record<string, unknown>> };
}

function triangles(geometry: BufferGeometry): number {
  return (geometry.index ?? geometry.getAttribute("position")).count / 3;
}

/** Read the summary the validator needs from a loaded model. */
export function summarizeGltf(gltf: LoadedGltf): GltfSummary {
  const boneNames: string[] = [];
  gltf.scene.traverse((node) => {
    if ((node as Bone).isBone === true) boneNames.push(node.name);
  });
  gltf.scene.updateMatrixWorld(true);
  const box = new Box3().setFromObject(gltf.scene);
  const scale = gltf.scene.scale;
  const materials = new Set<Material>();
  let triangleCount = 0;
  gltf.scene.traverse((node) => {
    const mesh = node as Mesh;
    if (mesh.isMesh !== true) return;
    triangleCount += triangles(mesh.geometry);
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material])
      materials.add(m);
  });
  const json = gltf.parser?.json;
  const declared = (key: string): number => {
    const list = json?.[key];
    return Array.isArray(list) ? list.length : 0;
  };
  return {
    ...(json === undefined
      ? {}
      : {
          imageCount: declared("images"),
          textureCount: declared("textures"),
          samplerCount: declared("samplers"),
        }),
    materialCount: materials.size,
    triangleCount,
    boneNames,
    clipNames: gltf.animations.map((clip) => clip.name),
    minY: box.isEmpty() ? 0 : box.min.y,
    rootScale: [scale.x, scale.y, scale.z],
  };
}

/** Every violation of a glTF character against `R-27.1`, `R-27.2`, `R-27.4`, `R-27.5` and `R-27.6`. */
export function validateGltfCharacter(
  summary: GltfSummary,
  context: { readonly file: string; readonly role: GltfRole },
): ModelViolation[] {
  const out: ModelViolation[] = [];
  const fail = (field: string, rule: string, message: string): void => {
    out.push({ file: context.file, field, rule, message });
  };

  const wanted =
    context.role === "boss"
      ? [...GLTF_CLIPS, ...GLTF_BOSS_CLIPS]
      : context.role === "hero" || context.role === "goddess"
        ? [...GLTF_CLIPS, ...GLTF_PLAYER_CLIPS]
        : GLTF_CLIPS;
  for (const clip of wanted) {
    const count = summary.clipNames.filter((n) => n === clip).length;
    if (count === 0) fail(`animations.${clip}`, "R-27.4", `the clip "${clip}" is missing`);
    if (count > 1)
      fail(`animations.${clip}`, "R-27.4", `the clip "${clip}" appears ${count} times`);
  }

  const budget = context.role === "enemy" ? MODEL_BONES_ENEMY_MAX : MODEL_BONES_HERO_MAX;
  if (summary.boneNames.length > budget) {
    fail("skeleton", "R-27.5", `${summary.boneNames.length} bones exceed ${budget}`);
  }
  for (const bone of GLTF_REQUIRED_BONES) {
    if (!summary.boneNames.includes(bone)) {
      fail(`skeleton.${bone}`, "R-27.6", `the skeleton has no bone named "${bone}"`);
    }
  }
  if (summary.boneNames.includes("arm_l") !== summary.boneNames.includes("arm_r")) {
    fail("skeleton.arm_l", "R-27.6", "arm_l and arm_r come as a pair");
  }

  if (summary.materialCount !== undefined && summary.materialCount > MODEL_GLTF_MATERIALS_MAX) {
    fail(
      "materials",
      "R-27.5",
      `${summary.materialCount} materials exceed ${MODEL_GLTF_MATERIALS_MAX}`,
    );
  }
  const textured = TEXTURED_MODELS.has(
    context.file.slice(context.file.lastIndexOf("/") + 1).replace(/\.glb$/, ""),
  );
  for (const [field, count] of textured
    ? []
    : ([
        ["images", summary.imageCount],
        ["textures", summary.textureCount],
        ["samplers", summary.samplerCount],
      ] as const)) {
    if (count !== undefined && count > 0) {
      fail(field, "R-27.5", `${count} ${field}: a model has no authored textures`);
    }
  }
  if (
    context.role === "hero" &&
    summary.triangleCount !== undefined &&
    summary.triangleCount > MODEL_PLAYER_TRIANGLES_MAX
  ) {
    fail(
      "triangles",
      "R-27.5",
      `${summary.triangleCount} triangles exceed ${MODEL_PLAYER_TRIANGLES_MAX}`,
    );
  }
  if (
    context.role === "goddess" &&
    summary.triangleCount !== undefined &&
    summary.triangleCount > MODEL_GODDESS_TRIANGLES_MAX
  ) {
    fail(
      "triangles",
      "R-27.5",
      `${summary.triangleCount} triangles exceed ${MODEL_GODDESS_TRIANGLES_MAX}`,
    );
  }
  if (Math.abs(summary.minY) > MODEL_FOOT_TOL_M) {
    fail(
      "scene",
      "R-27.1",
      `the feet sit ${summary.minY.toFixed(3)} m from y = 0 (pivot at the feet)`,
    );
  }
  if (summary.rootScale.some((s) => Math.abs(s - 1) > 1e-6)) {
    fail("scene.scale", "R-27.1", "the root scale is not 1");
  }
  return out;
}

/** The models that keep an authored base-colour image (`R-27.5`'s exception), by file name. */
export const TEXTURED_MODELS: ReadonlySet<string> = new Set(["mage"]);

/** A loaded, validated character. */
export interface LoadedCharacter {
  readonly gltf: LoadedGltf;
  readonly summary: GltfSummary;
  /** The file's size as fetched, bytes; absent for a model that was not loaded from a file. */
  readonly bytes?: number;
}

/** A weapon that ships as its own file and is carried by one bone of a class model (`23` §8). */
export interface HeldProp {
  /** The prop's file, beside the class file. */
  readonly file: string;
  readonly bone: string;
  /** The grip in the bone's own frame (`Y` along the bone), metres. */
  readonly grip: readonly [number, number, number];
  /** The direction the prop's own `+Y` (its head) takes in that frame. */
  readonly up: readonly [number, number, number];
}

/** The held props by class file name. */
export const HELD_PROPS: Readonly<Record<string, HeldProp>> = {
  // across the palm, so the gem points forward from a hanging arm (`tools/models/mage_sheet.py`)
  "mage.glb": { file: "mage-staff.glb", bone: "hand_r", grip: [0, 0.06, 0], up: [0.2, 0, 0.98] },
};

/**
 * Put `prop` in `character`'s hand: its own `+Y` (the file's up) runs along `held.up` in the bone's
 * frame. Throws when the model has no such bone.
 */
export function attachHeldProp(character: Object3D, prop: Object3D, held: HeldProp): void {
  const bone = character.getObjectByName(held.bone);
  if (bone === undefined) {
    throw new Error(`render/models: no bone "${held.bone}" to carry "${held.file}" (23 §8)`);
  }
  prop.position.set(...held.grip);
  prop.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(...held.up).normalize());
  bone.add(prop);
}

/**
 * Load `url` and throw, naming every violation, if the model breaks the standard. The loader
 * is imported here so a build that never loads a model carries none of it.
 */
export async function loadCharacterGltf(url: string, role: GltfRole): Promise<LoadedCharacter> {
  // The bytes are fetched here, not by `loadAsync`, so the file's size is known (`R-27.17`).
  const buffer = (await new FileLoader()
    .setResponseType("arraybuffer")
    .loadAsync(url)) as ArrayBuffer;
  const character = await parseCharacterGltf(buffer, url, role);
  const name = url.slice(url.lastIndexOf("/") + 1);
  const held = role === "hero" ? HELD_PROPS[name] : undefined;
  if (held !== undefined) {
    const prop = await loadGltfAsset(url.slice(0, url.length - name.length) + held.file);
    attachHeldProp(character.gltf.scene, prop.scene, held);
  }
  return character;
}

/**
 * Parse the bytes of `url`, apply its prop fix-up if it has one (`gltf-fixups`, D-595) and
 * validate it as {@link loadCharacterGltf} does.
 */
export async function parseCharacterGltf(
  buffer: ArrayBuffer,
  url: string,
  role: GltfRole,
): Promise<LoadedCharacter> {
  const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
  const { MeshoptDecoder } = await import("three/examples/jsm/libs/meshopt_decoder.module.js");
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.parseAsync(buffer, LoaderUtils.extractUrlBase(url));
  const flip = propFlipOf(url);
  if (flip !== undefined) {
    const meshes: SkinnedMesh[] = [];
    gltf.scene.traverse((n) => {
      if ((n as SkinnedMesh).isSkinnedMesh === true) meshes.push(n as SkinnedMesh);
    });
    applyPropFlip(meshes, flip, url);
  }
  const summary = summarizeGltf(gltf);
  const violations = validateGltfCharacter(summary, { file: url, role });
  if (violations.length > 0) {
    const lines = violations.map((v) => `${v.file}: ${v.field}: ${v.message} (${v.rule})`);
    throw new Error(
      `render/models: glTF model "${url}" breaks the model standard:\n${lines.join("\n")}`,
    );
  }
  return { gltf, summary, bytes: buffer.byteLength };
}

/**
 * Load a static `.glb` (a loot mesh, a prop) with the meshopt decoder wired. It checks
 * nothing: a character goes through {@link loadCharacterGltf}.
 */
export async function loadGltfAsset(url: string): Promise<LoadedGltf> {
  const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
  const { MeshoptDecoder } = await import("three/examples/jsm/libs/meshopt_decoder.module.js");
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
}

/** A copy of a loaded character with its own skeleton, for one entity (`SkeletonUtils.clone`). */
export async function cloneCharacter(character: LoadedCharacter): Promise<Object3D> {
  const { clone } = await import("three/examples/jsm/utils/SkeletonUtils.js");
  return clone(character.gltf.scene);
}
