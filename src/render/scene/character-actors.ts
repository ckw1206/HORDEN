/**
 * `render/scene/character-actors` — the in-run player model (`23` §8). L4.
 *
 * The three player classes are rigged glTF models (`public/assets/models/characters`). The
 * run renderer asks {@link CharacterActors.update} each frame with the player's lane and
 * pose; when that lane's model has loaded it is posed and animated (`23` §10) and the
 * call returns `true`, so the renderer stops drawing the lane's instanced fallback
 * (`09` §11.9: a model that has not loaded, or failed to, leaves the procedural model).
 *
 * Presentation only. The pose comes from the interpolated snapshot; the skill, hit and death
 * cues come from the events the driver already hands the renderer. The state machine is
 * `player-animation` (`R-27.9` to `R-27.14`); this file feeds it and applies its result.
 */

import { Group, Vector3, type DataTexture, type Object3D } from "three";
import { loadCharacterGltf } from "@/render/models";
import { MESH_KIND } from "@/core/contracts";
import { createCharacterModel, type CharacterModel } from "./character-model";
import { createPlayerAnimator, type PlayerAnimator, type PlayerFrame } from "./player-animation";
import { skillActionKind } from "./skill-action";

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

/** D-651: node names a model may carry for where its casts leave, best first. */
export const CAST_SOCKETS: readonly string[] = ["socket_cast", "socket_staff_tip", "hand_r"];
const socketPos = new Vector3();

export interface CharacterActors {
  /** Added to the scene once; holds the active model. */
  readonly root: Group;
  /** Whether any model has loaded; until then {@link update} has nothing to do and need not be called. */
  readonly ready: boolean;
  /** The class file of the model the last {@link update} drew (`"mage"`, `"archer"`, `"warrior"`), or `null`. */
  readonly drawnFile: string | null;
  /**
   * Whether `lane`'s class model is still loading. The caller draws nothing of the lane's
   * instanced model meanwhile, so the procedural model never shows before the class model;
   * it shows only once the load has failed (`09` §11.9).
   */
  awaiting(lane: number): boolean;
  /** Settles once every class model has loaded or failed; it never rejects. */
  readonly loaded: Promise<void>;
  /**
   * Pose and animate the model of `lane`; `true` when it is drawn (the caller hides the lane's
   * instances). `grounded` is the snapshot's `player.grounded`; `spanSeconds` is the time the
   * position step covers when held frames (R-28.8) precede this one.
   */
  update(
    lane: number,
    x: number,
    y: number,
    z: number,
    rotY: number,
    dtSeconds: number,
    grounded?: boolean,
    spanSeconds?: number,
  ): boolean;
  /** The player was hit: play the hit reaction over the upper body. */
  cueHit(): void;
  /**
   * The player cast the skill `skillId`: play its attack or cast clip over the upper body
   * (`R-27.14`) and face `yaw`, the cast's direction, while it plays (`R-27.20`).
   */
  cueSkill(skillId: string, yaw?: number): void;
  /**
   * D-651: the world position of the drawn model's cast socket, the node a projectile skill leaves
   * from, written to `out`; `false` when no model is drawn or it has none. The socket is the first
   * of {@link CAST_SOCKETS} the file carries, so a rebuilt model keeps working by keeping a name.
   */
  castSocket(out: { x: number; y: number; z: number }): boolean;
  /** The player died: play the death clip and hold its last pose (`R-27.13`). */
  cueDeath(): void;
  /** Glow the drawn class model toward the linear colour `(r, g, b)` by `amount`; `0` clears it (`R-30.7`). */
  glow(r: number, g: number, b: number, amount: number): void;
  /** Multiply the drawn class model's colour by the linear `(r, g, b)`; `(1, 1, 1)` clears it (`R-30.8`). */
  tint(r: number, g: number, b: number): void;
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
  const animators = new Map<string, PlayerAnimator>();
  const frame: PlayerFrame = { x: 0, y: 0, z: 0, rotY: 0, grounded: true };
  let active: CharacterModel | null = null;
  let activeFile: string | null = null;
  let animator: PlayerAnimator | null = null;

  const loads: Promise<void>[] = [];
  function load(file: string): void {
    if (baseUrl === null || loading.has(file)) return;
    loading.add(file);
    const done = loadModel(file)
      .then((model) => {
        if (disposed) {
          model.dispose();
          return;
        }
        if (model.rig === undefined || model.clipSeconds === undefined) {
          throw new Error(`the model carries no player clips (R-27.9)`);
        }
        models.set(file, model);
        animators.set(file, createPlayerAnimator(model.clipSeconds));
      })
      .catch((error: unknown) => {
        failed.add(file);
        // The lane keeps its procedural model (`09` §11.9); say so once.
        console.warn(`render/scene: character model "${file}" did not load`, error);
      });
    loads.push(done);
  }
  for (const file of new Set(Object.values(CHARACTER_FILES))) load(file);
  const loaded = Promise.all(loads).then(() => undefined);

  return {
    root,
    loaded,
    get ready(): boolean {
      return models.size > 0;
    },
    get drawnFile(): string | null {
      return activeFile;
    },
    awaiting(lane): boolean {
      const file = CHARACTER_FILES[lane];
      return file !== undefined && loading.has(file) && !models.has(file) && !failed.has(file);
    },
    update(lane, x, y, z, rotY, dtSeconds, grounded = true, spanSeconds = dtSeconds): boolean {
      const file = CHARACTER_FILES[lane];
      const model = file === undefined ? undefined : models.get(file);
      if (model === undefined) {
        if (active !== null) {
          root.remove(active.root);
          active = null;
          activeFile = null;
          animator = null;
        }
        root.visible = false;
        return false;
      }
      if (active !== model) {
        if (active !== null) root.remove(active.root);
        root.add(model.root);
        active = model;
        activeFile = file!;
        animator = animators.get(file!)!;
        animator.reset();
      }
      const anim = animator!;
      frame.x = x;
      frame.y = y;
      frame.z = z;
      frame.rotY = rotY;
      frame.grounded = grounded;
      anim.step(frame, dtSeconds, spanSeconds);
      model.root.position.set(x, y, z);
      model.root.rotation.y = anim.facingYaw;
      const rig = model.rig!;
      rig.pose(anim.weights, anim.times);
      model.update(dtSeconds);
      rig.warp(anim.pelvisYaw, anim.spineYaw);
      root.visible = true;
      return true;
    },
    cueHit(): void {
      animator?.cueHit();
    },
    cueSkill(skillId, yaw): void {
      animator?.cueAction(skillActionKind(skillId), yaw);
    },
    cueDeath(): void {
      animator?.cueDeath();
    },
    castSocket(out): boolean {
      if (active === null) return false;
      let node: Object3D | undefined;
      for (let i = 0; i < CAST_SOCKETS.length && node === undefined; i += 1) {
        node = active.root.getObjectByName(CAST_SOCKETS[i]!);
      }
      if (node === undefined) return false;
      node.updateWorldMatrix(true, false);
      node.getWorldPosition(socketPos);
      out.x = socketPos.x;
      out.y = socketPos.y;
      out.z = socketPos.z;
      return true;
    },
    glow(r, g, b, amount): void {
      active?.setGlow?.(r, g, b, amount);
    },
    tint(r, g, b): void {
      active?.setTint?.(r, g, b);
    },
    dispose(): void {
      disposed = true;
      for (const model of models.values()) model.dispose();
      models.clear();
      animators.clear();
    },
  };
}
