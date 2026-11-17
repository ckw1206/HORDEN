/**
 * `sim/physics` — the physics engine's entry into the simulation (`DECISIONS.md` D-527, D-528).
 * The only `src` module that may import the engine package; `render`, `ui`, `services` and `app`
 * may not import this module (dependency-cruiser `physics-sim-only`).
 *
 * Barrel policy (`10-modules.md` §4.1): re-exports by name, no logic.
 */

export { initPhysics, physicsReady } from "./engine";
export { EngineEnemyMoveBackend } from "./enemy-backend";
export { StaticWorld } from "./static-world";
export type { SlideResult } from "./static-world";
