/**
 * `render/scene/character-model` — a loaded glTF character as a drawable, animated model
 * (`23` §8, `09` §3.3 path 1: a character below the instancing threshold is an individual
 * `SkinnedMesh` with its own `AnimationMixer`). L4.
 *
 * {@link createCharacterModel} takes a loaded, validated model (`render/models`
 * `loadCharacterGltf`) and returns a clone with its own skeleton, its materials replaced by
 * the game's toon material in the file's palette-slot colours, an outline mesh per skinned
 * mesh, and a clip player. Presentation only; nothing here reaches the simulation.
 */

import {
  AnimationClip,
  AnimationMixer,
  BufferGeometry,
  Color,
  LoopOnce,
  LoopRepeat,
  Mesh,
  Quaternion,
  SkinnedMesh,
  Vector3,
  type AnimationAction,
  type DataTexture,
  type Material,
  type MeshStandardMaterial,
  type MeshToonMaterial,
  type Object3D,
} from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { PRES_OUTLINE_WIDTH_M, cloneCharacter, type LoadedCharacter } from "@/render/models";
import {
  PLAYER_CLIPS,
  SLOT_COUNT,
  UPPER_BODY_BONES,
  slotClip,
  slotIsUpper,
} from "./player-animation";
import { createCharacterOutlineMaterial, createCharacterToonMaterial } from "./toon";

/** Seconds one clip fades into the next. A presentation choice with no rule ID. */
const CROSSFADE_S = 0.15;

/** Clips that play once and hold their last pose; every other clip loops (`R-27.4`). */
const ONE_SHOT: ReadonlySet<string> = new Set([
  "hit",
  "attack",
  "cast",
  "death",
  "jump_start",
  "jump_land",
  "roll",
]);

const UPPER_BODY: ReadonlySet<string> = new Set(UPPER_BODY_BONES);
/** How far behind the surface a baked hull is drawn, in outline widths (`R-27.16`). */
export const OUTLINE_DEPTH_FACTOR = 2;
const AXIS_Y = new Vector3(0, 1, 0);
const qParent = new Quaternion();
const qDelta = new Quaternion();
const WARP_BONES = ["pelvis", "spine_01", "spine_02", "spine_03"] as const;

/**
 * How a player model is posed by `player-animation`: per-slot weights and clip times in, bone
 * twists out (`R-27.12`, `R-27.14`).
 */
export interface PlayerRig {
  /** Set each slot's weight and clip time (`player-animation` slot order). */
  pose(weights: ArrayLike<number>, times: ArrayLike<number>): void;
  /**
   * After {@link CharacterModel.update}: turn the hips about the vertical by `pelvisYaw` and
   * `spine_01` to `spine_03` by `spineYaw`, radians, keeping each bone's own animation.
   */
  warp(pelvisYaw: number, spineYaw: ArrayLike<number>): void;
}

/** A drawable, animated character. */
export interface CharacterModel {
  readonly root: Object3D;
  /** The clip names the file carries. */
  readonly clips: readonly string[];
  /** The clip playing now. */
  readonly current: string;
  /** Each clip's length in seconds. */
  readonly clipSeconds?: ReadonlyMap<string, number>;
  /** Present when the file carries every player clip (`R-27.9`): the layered pose driver. */
  readonly rig?: PlayerRig;
  /**
   * Fade to `clip` (looping, or once for a one-shot clip). A clip already playing is left alone
   * except for its `rate`: the playback speed, `-1` to run the clip backwards (a walk played
   * in reverse reads as a backward step).
   */
  play(clip: string, rate?: number): void;
  /**
   * Add `amount` of the linear colour `(r, g, b)` to every body material's own emissive (`R-30.6`
   * the attacker's tell, `R-30.7` a status's glow); `0` restores the file's emissive. Allocates
   * nothing.
   */
  setGlow?(r: number, g: number, b: number, amount: number): void;
  /**
   * Multiply every body material's own colour by the linear `(r, g, b)` (`R-30.8` the stun tint);
   * `(1, 1, 1)` restores the file's colour. Allocates nothing.
   */
  setTint?(r: number, g: number, b: number): void;
  /** Fade the whole model, its outline too; `1` draws it solid. Allocates nothing. */
  setOpacity?(alpha: number): void;
  /** Advance the mixer by `dtSeconds`. */
  update(dtSeconds: number): void;
  dispose(): void;
}

/** Build a model from a loaded character; `gradientMap` is the shared toon ramp. */
export async function createCharacterModel(
  character: LoadedCharacter,
  gradientMap: DataTexture,
): Promise<CharacterModel> {
  const root = await cloneCharacter(character);
  const materials = new Map<Material, Material>();
  const outline = createCharacterOutlineMaterial(PRES_OUTLINE_WIDTH_M);
  // a model with a baked outline direction (a player class) also keeps its hull behind the surface
  const bakedOutline = createCharacterOutlineMaterial(
    PRES_OUTLINE_WIDTH_M,
    PRES_OUTLINE_WIDTH_M * OUTLINE_DEPTH_FACTOR,
  );
  const owned: Material[] = [outline, bakedOutline];
  const glowing: {
    readonly material: MeshToonMaterial;
    readonly base: Color;
    readonly baseColor: Color;
  }[] = [];
  const geometries: BufferGeometry[] = [];
  const skinned: SkinnedMesh[] = [];
  // a held prop (`HELD_PROPS`) is a plain mesh riding a bone
  const carried: Mesh[] = [];

  root.traverse((node) => {
    if ((node as SkinnedMesh).isSkinnedMesh === true) skinned.push(node as SkinnedMesh);
    else if ((node as Mesh).isMesh === true) carried.push(node as Mesh);
  });
  for (const mesh of [...skinned, ...carried]) {
    const source = mesh.material;
    const list = Array.isArray(source) ? source : [source];
    const mapped = list.map((m) => {
      let toon = materials.get(m);
      if (toon === undefined) {
        const standard = m as MeshStandardMaterial;
        toon = createCharacterToonMaterial(
          gradientMap,
          standard.color?.clone() ?? new Color(1, 1, 1),
          standard.emissive?.clone() ?? new Color(0, 0, 0),
          standard.map ?? null,
        );
        toon.name = m.name;
        glowing.push({
          material: toon as MeshToonMaterial,
          base: (toon as MeshToonMaterial).emissive.clone(),
          baseColor: (toon as MeshToonMaterial).color.clone(),
        });
        materials.set(m, toon);
        owned.push(toon);
      }
      return toon;
    });
    mesh.material = Array.isArray(source) ? mapped : mapped[0]!;
    mesh.frustumCulled = false;
    const hullGeometry = outlineHull(mesh.geometry);
    const baked = mesh.geometry.getAttribute("_outline") !== undefined;
    // the surface never reads the outline direction, so its buffers do not carry it
    const surface = withoutOutline(mesh.geometry);
    mesh.geometry = surface;
    const material = baked ? bakedOutline : outline;
    if ((mesh as SkinnedMesh).isSkinnedMesh === true) {
      const { skeleton, bindMatrix } = mesh as SkinnedMesh;
      const hull = new SkinnedMesh(hullGeometry, material);
      hull.bind(skeleton, bindMatrix);
      hull.frustumCulled = false;
      mesh.parent?.add(hull);
    } else {
      const hull = new Mesh(hullGeometry, material);
      hull.frustumCulled = false;
      mesh.add(hull);
    }
    geometries.push(hullGeometry);
  }

  const mixer = new AnimationMixer(root);
  const actions = new Map<string, AnimationAction>();
  for (const clip of character.gltf.animations) actions.set(clip.name, mixer.clipAction(clip));
  let current = "";
  const clipSeconds = new Map<string, number>();
  for (const clip of character.gltf.animations) clipSeconds.set(clip.name, clip.duration);
  const rig = PLAYER_CLIPS.every((name) => actions.has(name))
    ? createRig(mixer, root, character.gltf.animations)
    : undefined;

  return {
    root,
    clipSeconds,
    ...(rig === undefined ? {} : { rig }),
    clips: [...actions.keys()],
    get current(): string {
      return current;
    },
    setGlow(r: number, g: number, b: number, amount: number): void {
      for (let i = 0; i < glowing.length; i += 1) {
        const { material, base } = glowing[i]!;
        material.emissive.setRGB(base.r + r * amount, base.g + g * amount, base.b + b * amount);
      }
    },
    setTint(r: number, g: number, b: number): void {
      for (let i = 0; i < glowing.length; i += 1) {
        const { material, baseColor } = glowing[i]!;
        material.color.setRGB(baseColor.r * r, baseColor.g * g, baseColor.b * b);
      }
    },
    setOpacity(alpha: number): void {
      for (let i = 0; i < owned.length; i += 1) {
        const material = owned[i]!;
        material.transparent = alpha < 0.999;
        material.opacity = alpha;
      }
    },
    play(clip: string, rate = 1): void {
      const next = actions.get(clip);
      if (next === undefined) return;
      if (clip === current) {
        next.timeScale = rate;
        return;
      }
      next.reset();
      next.timeScale = rate;
      next.setLoop(ONE_SHOT.has(clip) ? LoopOnce : LoopRepeat, Infinity);
      next.clampWhenFinished = ONE_SHOT.has(clip);
      next.play();
      const previous = actions.get(current);
      if (previous !== undefined) previous.crossFadeTo(next, CROSSFADE_S, false);
      current = clip;
    },
    update(dtSeconds: number): void {
      mixer.update(dtSeconds);
    },
    dispose(): void {
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
      for (const m of owned) m.dispose();
      for (const g of geometries) g.dispose();
    },
  };
}

/**
 * The outline hull moves each vertex along its `outlineDirection` (`R-27.16`). A model built by
 * `tools/models` carries that direction as the `_OUTLINE` attribute, smoothed and shortened so
 * the hull cannot fold; a model without it (a boss) pushes along the smoothed surface normal.
 * Either way the hull has one direction per position, so the body's hard edges (split normals,
 * `23` §8) cannot tear it open.
 */
export function outlineHull(geometry: BufferGeometry): BufferGeometry {
  const copy = geometry.clone();
  copy.deleteAttribute("normal");
  const baked = copy.getAttribute("_outline");
  if (baked !== undefined) {
    copy.setAttribute("outlineDirection", baked);
    copy.deleteAttribute("_outline");
    return mergeVertices(copy, 1e-4);
  }
  const merged = mergeVertices(copy, 1e-4);
  merged.computeVertexNormals();
  merged.setAttribute("outlineDirection", merged.getAttribute("normal"));
  return merged;
}

const surfaces = new WeakMap<BufferGeometry, BufferGeometry>();

/**
 * A geometry sharing `geometry`'s index and attributes except `_outline`. Built once per loaded
 * geometry and shared by every clone of the model, as the loaded geometry is, so a clone's
 * `dispose` leaves it (and the buffers it shares with its siblings) alone.
 */
function withoutOutline(geometry: BufferGeometry): BufferGeometry {
  const cached = surfaces.get(geometry);
  if (cached !== undefined) return cached;
  const copy = new BufferGeometry();
  copy.index = geometry.index;
  for (const name of Object.keys(geometry.attributes)) {
    if (name !== "_outline") copy.setAttribute(name, geometry.attributes[name]!);
  }
  for (const g of geometry.groups) copy.addGroup(g.start, g.count, g.materialIndex);
  surfaces.set(geometry, copy);
  return copy;
}

/** The tracks of `clip` on the upper-body bones (`upper`) or on every other bone. */
function splitClip(clip: AnimationClip, upper: boolean): AnimationClip {
  const tracks = clip.tracks.filter(
    (t) => UPPER_BODY.has(t.name.slice(0, t.name.indexOf("."))) === upper,
  );
  return new AnimationClip(`${clip.name}:${upper ? "upper" : "lower"}`, clip.duration, tracks);
}

/**
 * One looping action per slot, all playing at once with time scale 0: the animator sets each
 * weight and time, so no cross-fade is the mixer's (`player-animation`).
 */
function createRig(
  mixer: AnimationMixer,
  root: Object3D,
  clips: readonly AnimationClip[],
): PlayerRig {
  const byName = new Map(clips.map((c) => [c.name, c]));
  const slots: AnimationAction[] = [];
  for (let slot = 0; slot < SLOT_COUNT; slot += 1) {
    const action = mixer.clipAction(splitClip(byName.get(slotClip(slot))!, slotIsUpper(slot)));
    action.setLoop(LoopRepeat, Infinity);
    action.timeScale = 0;
    action.weight = 0;
    action.play();
    slots.push(action);
  }
  const warped = WARP_BONES.map((name) => root.getObjectByName(name) ?? null);
  // The mixer writes a bone only when its animated value changed since its last write, so a
  // twist left on a bone would stay and build up: each bone's own pose is kept and put back
  // before the next update.
  const own = WARP_BONES.map(() => new Quaternion());
  let twisted = false;
  const twist = (bone: Object3D, yaw: number): void => {
    if (yaw === 0) return;
    if (bone.parent === null) qParent.identity();
    else bone.parent.getWorldQuaternion(qParent);
    qDelta.setFromAxisAngle(AXIS_Y, yaw);
    bone.quaternion.premultiply(qParent).premultiply(qDelta).premultiply(qParent.invert());
  };
  return {
    pose(weights, times): void {
      if (twisted) {
        for (let i = 0; i < warped.length; i += 1) warped[i]?.quaternion.copy(own[i]!);
        twisted = false;
      }
      for (let i = 0; i < slots.length; i += 1) {
        const action = slots[i]!;
        action.weight = weights[i]!;
        action.time = times[i]!;
      }
    },
    warp(pelvisYaw, spineYaw): void {
      for (let i = 0; i < warped.length; i += 1) {
        const bone = warped[i];
        if (bone === null || bone === undefined) continue;
        if (!twisted) own[i]!.copy(bone.quaternion);
        twist(bone, i === 0 ? pelvisYaw : spineYaw[i - 1]!);
      }
      twisted = true;
    },
  };
}
