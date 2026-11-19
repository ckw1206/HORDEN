/**
 * `sim/physics` — the physics engine's entry into the simulation (`DECISIONS.md` D-527, D-528,
 * D-529). The only `src` module that may import the engine package; `render`, `ui` and `services`
 * may not import this module (dependency-cruiser `physics-sim-only`).
 *
 * Barrel policy (`10-modules.md` §4.1): re-exports by name, no logic beyond `initPhysics`, the one
 * entry point that loads the wasm and installs the mover.
 */

import { enemyMoveBackend, setEnemyMoveBackend } from "@/sim/world";
import { EngineEnemyMoveBackend } from "./enemy-backend";
import { initEngine } from "./engine";

/**
 * Load the engine's wasm (once) and install the engine mover behind the enemy-move seam unless a
 * mover is already installed. Await it before a run starts: the app before the Start screen
 * is usable, a headless test or tool in its setup. A run that starts without it moves enemies on
 * the stock slide.
 */
export async function initPhysics(): Promise<void> {
  await initEngine();
  if (enemyMoveBackend() === null) setEnemyMoveBackend(new EngineEnemyMoveBackend());
}

export { physicsReady } from "./engine";
export { EngineEnemyMoveBackend } from "./enemy-backend";
export {
  GROUP_PLATFORM,
  GROUP_STATIC,
  GROUP_WALL,
  SEES_BOSS,
  SEES_ENEMY,
  SEES_PLAYER,
  SEES_PROJECTILE,
  StaticWorld,
} from "./static-world";
export type { SlideResult } from "./static-world";
