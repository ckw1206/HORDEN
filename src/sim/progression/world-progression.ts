/**
 * `sim/progression/world-progression` — the per-world progression state accessor.
 *
 * The landed `World` carries no progression row (`02` §2.2), and `sim/bootstrap`
 * is outside this task's write scope, so the {@link RunProgression} state is held
 * per-world in a `WeakMap` — the same accessor shape `sim/abilities`'s
 * `slotsByWorld` and `sim/systems`'s `healthStoreFor` use. The map is keyed by
 * the world object, never iterated, and never hashed (a future `World.progression`
 * row will carry the hashed fields; see the task report).
 *
 * Layer: L2 (`sim`), importing its sibling `sim/bootstrap` type only.
 */

import type { World } from "../bootstrap";
import { createRunProgression, type RunProgression } from "./run-progression";

/** Per-world progression state. A `WeakMap` keyed by the world object. */
const progressionByWorld = new WeakMap<object, RunProgression>();

/**
 * The run's progression state for `world`, or `null` when the run has not been
 * initialised. `null` is an honest "no run started", not a placeholder.
 */
export function progressionFor(world: World): RunProgression | null {
  return progressionByWorld.get(world) ?? null;
}

/**
 * The run's progression state for `world`, building it on first use (`R-9.x`
 * run start: level 1, nothing banked). The `LevelUpSystem` and the award path
 * call this; it is idempotent for a live run.
 */
export function ensureProgression(world: World): RunProgression {
  const existing = progressionByWorld.get(world);
  if (existing !== undefined) return existing;
  const created = createRunProgression();
  progressionByWorld.set(world, created);
  return created;
}
