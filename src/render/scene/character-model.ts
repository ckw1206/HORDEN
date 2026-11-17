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
  AnimationMixer,
  Color,
  LoopOnce,
  LoopRepeat,
  SkinnedMesh,
  type AnimationAction,
  type BufferGeometry,
  type DataTexture,
  type Material,
  type MeshStandardMaterial,
  type Object3D,
} from "three";
import { PRES_OUTLINE_WIDTH_M, cloneCharacter, type LoadedCharacter } from "@/render/models";
import { createCharacterOutlineMaterial, createCharacterToonMaterial } from "./toon";

/** Seconds one clip fades into the next. A presentation choice with no rule ID. */
const CROSSFADE_S = 0.15;

/** Clips that play once and hold their last pose; every other clip loops (`R-27.4`). */
const ONE_SHOT: ReadonlySet<string> = new Set(["hit", "attack", "cast", "death"]);

/** A drawable, animated character. */
export interface CharacterModel {
  readonly root: Object3D;
  /** The clip names the file carries. */
  readonly clips: readonly string[];
  /** The clip playing now. */
  readonly current: string;
  /**
   * Fade to `clip` (looping, or once for a one-shot clip). A clip already playing is left alone
   * except for its `rate`: the playback speed, `-1` to run the clip backwards (a walk played
   * in reverse reads as a backward step).
   */
  play(clip: string, rate?: number): void;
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
  const owned: Material[] = [outline];
  const geometries: BufferGeometry[] = [];
  const skinned: SkinnedMesh[] = [];

  root.traverse((node) => {
    if ((node as SkinnedMesh).isSkinnedMesh === true) skinned.push(node as SkinnedMesh);
  });
  for (const mesh of skinned) {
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
        );
        toon.name = m.name;
        materials.set(m, toon);
        owned.push(toon);
      }
      return toon;
    });
    mesh.material = Array.isArray(source) ? mapped : mapped[0]!;
    mesh.frustumCulled = false;
    const hull = new SkinnedMesh(mesh.geometry, outline);
    hull.bind(mesh.skeleton, mesh.bindMatrix);
    hull.frustumCulled = false;
    mesh.parent?.add(hull);
    geometries.push(mesh.geometry);
  }

  const mixer = new AnimationMixer(root);
  const actions = new Map<string, AnimationAction>();
  for (const clip of character.gltf.animations) actions.set(clip.name, mixer.clipAction(clip));
  let current = "";

  return {
    root,
    clips: [...actions.keys()],
    get current(): string {
      return current;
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
