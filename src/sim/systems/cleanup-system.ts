/**
 * `sim/systems/cleanup-system` — the registered `CleanupSystem` (`02` §5.3 row
 * 16, §5.4; `03-combat.md` §10 "Cleanup ordering"; task 22, `R-7.6`, `R-7.7`).
 *
 * One `SystemDef`, **last in the tick**, that performs the sim's only structural
 * removal (`02` §4.3): entities whose `DYING` window elapsed are unlinked from
 * their stores, released to their pool and `EntityDespawned` is emitted
 * (`R-7.6`); the per-tick destroy queue is then drained. Systems are
 * data-registered, not hardcoded in a loop (charter §2.4): this file is the
 * system; `sim/systems/registry.ts` holds the one-line `REGISTRY_DEFS` entry.
 *
 * **Order.** `02` §5.3 numbers it 16 — after every gameplay system and after the
 * destroy queue is filled. `ORDER_GAP = 100` makes the key `1600`.
 *
 * **Phase.** `02` §5.4 gives `CleanupSystem` **all** phases: the one system that
 * must keep running so a freed slot is never observed mid-tick and so a `DYING`
 * entity despawns even while gameplay is frozen (`R-14.3`).
 *
 * **`R-7.7` reset-on-reclaim.** A despawned entity's components are reset through
 * their declared `reset()` before the slot returns to the pool, so no stale
 * field survives reuse. The health record's `reset()` is `resetHealth`; the
 * registry of component resets grows with the components later tasks add, and
 * this system applies each one it is given. The generation bump that makes a
 * stale handle safe is `EntityTable.free`'s (`R-16.7`), invoked by the destroy
 * drain. The per-entity **status container** is released here too (`StatusStore.remove`):
 * a status is scoped to an entity (`R-8.1`), so a recycled slot must not inherit
 * the dead entity's Burn/Poison/Slow (T34 finding).
 *
 * **Determinism (`AGENTS.md` §4).** The store walks ascending entity index
 * (`R-2.11`); the destroy queue drains in FIFO request order (`02` §4.3). No
 * allocation on the hot path beyond the despawned list the drain already builds.
 */

import type { GameEvent } from "@/core/events";
import type { EntityHandle } from "@/core/ecs";
import { deathWindowElapsed, resetHealth } from "../combat";
import type { Sim } from "../bootstrap";
import { healthStoreFor } from "./health-system";
import { statusStoreFor } from "./status-effect-system";
import { phaseMask, type SystemDef } from "./system-def";

/**
 * `R-7.6`: finalise every entity whose `DYING` window has elapsed — reset its
 * components (`R-7.7`), unlink it from every store, free its slot (generation
 * bump, `R-16.7`) and emit `EntityDespawned`. Returns the despawned handles in
 * ascending entity-index order (R-2.11). The caller then drains the destroy
 * queue.
 */
export function finalizeDying(sim: Sim): EntityHandle[] {
  const { world } = sim;
  const store = healthStoreFor(world);
  const statuses = statusStoreFor(world);
  const nowTick = world.tick;
  const despawned: EntityHandle[] = [];

  // Collect first, mutate after: removing from the store while walking it would
  // skip the next entry (structural removal is `CleanupSystem`'s job precisely
  // so nothing observes a half-removed store).
  store.forEachAscending((handle, record) => {
    // R-7.6: the boundary lives in `health.ts` (`deathWindowElapsed`); this
    // system delegates rather than re-encoding it, so a reader editing the
    // rule in one place edits the rule everywhere.
    if (!deathWindowElapsed(record, nowTick)) return;
    // R-7.7: reset the component before the slot is reused.
    resetHealth(record);
    store.remove(handle);
    // R-7.7/R-8.1: release the status container too. Without this, entity A's
    // Burn/Poison/Slow survive despawn and the next entity in A's slot inherits
    // them — a cross-entity leak invisible to `stateHash` while `StatusEffects`
    // is unfolded (Q-26). Every per-entity store releases on this boundary.
    statuses.remove(handle);
    if (world.handles.free(handle)) {
      despawned.push(handle);
    }
  });

  for (let i = 0; i < despawned.length; i += 1) {
    emitEntityDespawned(sim, despawned[i]!);
  }
  return despawned;
}

/**
 * `R-7.6`: emit `EntityDespawned` for a handle returned to the pool. The payload
 * does **not** collide with the D1 discriminant (`02` §8.2), so no workaround is
 * needed.
 */
function emitEntityDespawned(sim: Sim, handle: EntityHandle): void {
  sim.events.emit({
    kind: "EntityDespawned",
    tick: sim.world.tick,
    handle,
  } satisfies GameEvent<"EntityDespawned">);
}

/**
 * The `CleanupSystem` descriptor (`02` §5.1/§5.3). Its `run` finalises elapsed
 * `DYING` entities, then drains the destroy queue (`02` §4.3).
 */
export const CleanupSystem: SystemDef = {
  id: "CleanupSystem",
  order: 1600,
  // 02 §5.4: all phases — the single place structural removal happens.
  phaseMask: phaseMask(
    "BOOTSTRAP",
    "RUN_ACTIVE",
    "LEVEL_UP",
    "PAUSED",
    "BOSS_INTRO",
    "REGION_TRANSITION",
    "RUN_RESULTS",
  ),
  needsRender: false,
  run(sim: Sim): void {
    finalizeDying(sim);
    // `02` §4.3: the destroy queue's drain is the only other place a slot frees.
    sim.world.queues.destroy.drain(sim.world.handles);
  },
};
