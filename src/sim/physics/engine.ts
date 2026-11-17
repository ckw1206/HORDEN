/**
 * `sim/physics/engine` — the one file that imports the physics engine package (`DECISIONS.md`
 * D-527, D-528; R-16.5's physics artifact constraint). Everything else in `sim/physics` reaches the
 * engine through `RAPIER` here, so the import is one grep and one dependency-cruiser rule.
 *
 * The wasm loads asynchronously and never on a tick: a caller awaits `initPhysics` (the barrel's
 * wrapper around {@link initEngine}, which also installs the enemy mover) before it builds a world
 * (the app before a run starts, a headless test in its setup). Building a world before then
 * throws, naming the missing call.
 */

import RAPIER from "@dimforge/rapier3d-deterministic-compat";

export { RAPIER };

let ready: Promise<void> | null = null;
let initialised = false;

/** Load and compile the engine's wasm once. Safe to call again: later calls share the first load. */
export function initEngine(): Promise<void> {
  if (ready === null) {
    ready = RAPIER.init().then(() => {
      initialised = true;
    });
  }
  return ready;
}

/** Whether {@link initEngine} has resolved. */
export function physicsReady(): boolean {
  return initialised;
}

/** Throw unless the wasm is loaded; every world constructor calls this first. */
export function requirePhysics(): void {
  if (!initialised) {
    throw new Error(
      "sim/physics: the engine is not loaded; await initPhysics() before building a world",
    );
  }
}
