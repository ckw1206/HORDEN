/**
 * `render/scene/character-actors` — the in-run player model (`23` §8). L4.
 *
 * The three player classes are rigged glTF models (`public/assets/models/characters`). The
 * run renderer asks {@link CharacterActors.update} each frame with the player's lane and
 * pose; when that lane's model has loaded it is posed and animated (idle, move, hit) and the
 * call returns `true`, so the renderer stops drawing the lane's instanced fallback
 * (`09` §11.9: a model that has not loaded, or failed to, leaves the procedural model).
 *
 * Presentation only. The pose and the speed come from the interpolated snapshot; attack,
 * cast and death clips are not played: the render row carries no action state (`23` §10).
 */

import { Group, type DataTexture } from "three";
import { loadCharacterGltf } from "@/render/models";
import { MESH_KIND } from "@/core/contracts";
import { createCharacterModel, type CharacterModel } from "./character-model";

/** The class model of each player lane (`09` §15.5: Mage, Archer, Warrior). */
export const CHARACTER_FILES: Readonly<Record<number, string>> = {
  [MESH_KIND.PLAYER]: "mage",
  [MESH_KIND.PLAYER_AQUAFIN]: "archer",
  [MESH_KIND.PLAYER_THORNBACK]: "warrior",
};

/** The class model of a creature's `modelId` (`ui` preview): the lane's class (`09` §15.5). */
export const CHARACTER_FILE_OF_MODEL_ID: Readonly<Record<string, string>> = {
  creature_emberling: "mage",
  creature_aquafin: "archer",
  creature_thornback: "warrior",
};

/** Speed above which the move clip plays, metres per second. A presentation choice. */
const MOVE_SPEED_MPS = 0.6;
/** How long the hit clip holds the model before it returns to idle or move, seconds. */
const HIT_HOLD_S = 0.45;
/** A step longer than this in one frame is a teleport, not a walk, metres. */
const TELEPORT_STEP_M = 3;
/** A step whose component against the facing exceeds this fraction of it plays the walk backwards. */
const BACKWARD_FRACTION = 0.4;
/** Smoothing of the measured speed, per second. */
const SPEED_SMOOTH_PER_S = 12;

export interface CharacterActors {
  /** Added to the scene once; holds the active model. */
  readonly root: Group;
  /** Whether any model has loaded; until then {@link update} has nothing to do and need not be called. */
  readonly ready: boolean;
  /**
   * Whether `lane`'s class model is still loading. The caller draws nothing of the lane's
   * instanced model meanwhile, so the procedural model never shows before the class model;
   * it shows only once the load has failed (`09` §11.9).
   */
  awaiting(lane: number): boolean;
  /** Pose and animate the model of `lane`; `true` when it is drawn (the caller hides the lane's instances). */
  update(lane: number, x: number, y: number, z: number, rotY: number, dtSeconds: number): boolean;
  /** The player was hit: play the hit clip. */
  cueHit(): void;
  dispose(): void;
}

/** Load the drawable model of a class file; the default fetches the committed `.glb`. */
export type LoadCharacterModel = (file: string) => Promise<CharacterModel>;

/**
 * `baseUrl` is where the model files are served from; `null` loads nothing (a headless or
 * fetch-less host). `loadModel` is a seam for tests.
 */
export function createCharacterActors(
  baseUrl: string | null,
  gradientMap: DataTexture,
  loadModel: LoadCharacterModel = (file) =>
    loadCharacterGltf(`${baseUrl}assets/models/characters/${file}.glb`, "hero").then((character) =>
      createCharacterModel(character, gradientMap),
    ),
): CharacterActors {
  const root = new Group();
  root.visible = false;
  const models = new Map<string, CharacterModel>();
  const loading = new Set<string>();
  const failed = new Set<string>();
  let disposed = false;
  let active: CharacterModel | null = null;
  let lastX = 0;
  let lastZ = 0;
  let seen = false;
  let speed = 0;
  let backward = 0;
  let hitLeft = 0;

  function load(file: string): void {
    if (baseUrl === null || loading.has(file)) return;
    loading.add(file);
    loadModel(file)
      .then((model) => {
        if (disposed) {
          model.dispose();
          return;
        }
        models.set(file, model);
      })
      .catch((error: unknown) => {
        failed.add(file);
        // The lane keeps its procedural model (`09` §11.9); say so once.
        console.warn(`render/scene: character model "${file}" did not load`, error);
      });
  }
  for (const file of new Set(Object.values(CHARACTER_FILES))) load(file);

  return {
    root,
    get ready(): boolean {
      return models.size > 0;
    },
    awaiting(lane): boolean {
      const file = CHARACTER_FILES[lane];
      return file !== undefined && loading.has(file) && !models.has(file) && !failed.has(file);
    },
    update(lane, x, y, z, rotY, dtSeconds): boolean {
      const file = CHARACTER_FILES[lane];
      const model = file === undefined ? undefined : models.get(file);
      if (model === undefined) {
        if (active !== null) {
          root.remove(active.root);
          active = null;
        }
        root.visible = false;
        return false;
      }
      if (active !== model) {
        if (active !== null) root.remove(active.root);
        root.add(model.root);
        active = model;
        seen = false;
      }
      const stepX = x - lastX;
      const stepZ = z - lastZ;
      let step = Math.sqrt(stepX * stepX + stepZ * stepZ);
      if (!seen || step > TELEPORT_STEP_M) step = 0;
      seen = true;
      lastX = x;
      lastZ = z;
      if (dtSeconds > 0) {
        speed += (step / dtSeconds - speed) * Math.min(1, dtSeconds * SPEED_SMOOTH_PER_S);
        if (hitLeft > 0) hitLeft -= dtSeconds;
      }
      // The files carry one walk clip (D-509); a step against the facing plays it backwards.
      // Forward is (sin rotY, cos rotY), the instance matrices' local +Z.
      const along = stepX * Math.sin(rotY) + stepZ * Math.cos(rotY);
      if (step > 0)
        backward +=
          ((along < -BACKWARD_FRACTION * step ? 1 : 0) - backward) *
          Math.min(1, dtSeconds * SPEED_SMOOTH_PER_S);
      const clip = hitLeft > 0 ? "hit" : speed > MOVE_SPEED_MPS ? "move" : "idle";
      // Only the walk runs backwards: idle and a hit cue always play forwards.
      model.play(clip, clip === "move" && backward > 0.5 ? -1 : 1);
      model.root.position.set(x, y, z);
      model.root.rotation.y = rotY;
      model.update(dtSeconds);
      root.visible = true;
      return true;
    },
    cueHit(): void {
      hitLeft = HIT_HOLD_S;
    },
    dispose(): void {
      disposed = true;
      for (const model of models.values()) model.dispose();
      models.clear();
    },
  };
}
