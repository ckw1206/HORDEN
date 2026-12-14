/**
 * `render/scene/enemy-actors` — the rigged models of the horde lanes (`R-27.17`, `23` §8.1). L4.
 *
 * Each lane named in `ENEMY_MODEL_FILES` loads its `.glb` at run start, validates it as an enemy
 * (naming the file, the field and the rule on a failure) and bakes it for instanced skinning
 * (`render/models/enemy-models`). The run renderer binds the result to the lane's instanced
 * meshes through `onBaked`; until then the lane draws nothing ({@link EnemyActors.awaiting}), so
 * no recipe enemy shows before the model, and a lane whose model fails to load keeps its recipe
 * (`09` §11.9).
 */

import {
  ENEMY_MODEL_FILES,
  bakeEnemy,
  enemyColliderWidthM,
  loadCharacterGltf,
  type BakedEnemy,
} from "@/render/models";

/** Load and bake one model file (a seam for tests); the default fetches the committed `.glb`. */
export type LoadEnemyModel = (file: string) => Promise<BakedEnemy>;

/** The loader of the horde lanes' models. */
export interface EnemyActors {
  /** By lane value: `1` once the lane's baked model is bound, else `0`. */
  readonly baked: Uint8Array;
  /** Whether `lane`'s model is still loading; the caller keeps the lane at zero size meanwhile. */
  awaiting(lane: number): boolean;
  /** Settles once every lane's model has loaded or failed; it never rejects. */
  readonly loaded: Promise<void>;
  dispose(): void;
}

/**
 * Start loading every lane's model. `baseUrl` is where the model files are served from; `null`
 * loads nothing. `onBaked` binds a lane's model and may throw; the lane then keeps its recipe.
 */
export function createEnemyActors(
  baseUrl: string | null,
  laneCount: number,
  onBaked: (lane: number, baked: BakedEnemy) => void,
  loadModel: LoadEnemyModel = (file) => {
    const url = `${baseUrl}assets/models/enemies/${file}.glb`;
    const colliderWidthM = enemyColliderWidthM(file);
    if (colliderWidthM === undefined) {
      return Promise.reject(
        new Error(`${url}: collider: no collider width for this lane's file (R-27.17)`),
      );
    }
    return loadCharacterGltf(url, "enemy").then((character) =>
      bakeEnemy(character, url, character.bytes, colliderWidthM),
    );
  },
): EnemyActors {
  const baked = new Uint8Array(laneCount);
  const loading = new Set<number>();
  const loads: Promise<void>[] = [];
  let disposed = false;

  if (baseUrl !== null) {
    for (const key of Object.keys(ENEMY_MODEL_FILES)) {
      const lane = Number(key);
      const entry = ENEMY_MODEL_FILES[lane as keyof typeof ENEMY_MODEL_FILES];
      if (entry === undefined || lane >= laneCount) continue;
      loading.add(lane);
      const done = loadModel(entry.file)
        .then((model) => {
          if (disposed) {
            model.body.dispose();
            model.coarse.dispose();
            model.boneTexture.dispose();
            return;
          }
          try {
            onBaked(lane, model);
          } catch (error) {
            model.body.dispose();
            model.coarse.dispose();
            model.boneTexture.dispose();
            throw error;
          }
          baked[lane] = 1;
        })
        .catch((error: unknown) => {
          // The lane keeps its recipe (`09` §11.9); say so once.
          console.warn(`render/scene: enemy model "${entry.file}" did not load`, error);
        })
        .finally(() => {
          loading.delete(lane);
        });
      loads.push(done);
    }
  }

  return {
    baked,
    loaded: Promise.all(loads).then(() => undefined),
    awaiting(lane: number): boolean {
      return loading.has(lane);
    },
    dispose(): void {
      disposed = true;
    },
  };
}
