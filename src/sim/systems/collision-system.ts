/**
 * `sim/systems/collision-system` — the registered `CollisionSystem` (`02` §5.3
 * row 9; 10-modules.md §3.1's `sim/systems`).
 *
 * One `SystemDef` whose body owns the tick's **broad phase** (`R-2.10`): it
 * clears the world's uniform grid and re-inserts every entity that participates
 * in custom collision, bucketed by XZ cell. Targeting then queries that same
 * grid rather than scanning entities. The narrow-phase shape tests and the
 * `R-2.4` boundary clamp live in `sim/combat/collision` as pure services this
 * system (and the movement systems) call.
 *
 * **Order.** `02` §5.3 numbers it 9 — after projectiles (8), so a moved
 * projectile's new position is what the grid holds, and before damage (10).
 * `ORDER_GAP = 100` makes the key `900`.
 *
 * **Phase.** `02` §5.4 gives it `RUN_ACTIVE` only.
 *
 * **Hot-path discipline (`AGENTS.md` §4).** The rebuild reuses the grid's pooled
 * entries (no per-entity allocation after the pool warms) and walks the store in
 * ascending slot index (R-2.11). Nothing is sorted for a gameplay result.
 */

import { NULL_HANDLE } from "@/core/ecs";
import { isActive } from "../combat";
import type { Sim } from "../bootstrap";
import { healthStoreFor } from "./health-system";
import { phaseMask, type SystemDef } from "./system-def";

/**
 * The `CollisionSystem` descriptor (`02` §5.1/§5.3). Its `run` rebuilds the
 * world's `R-2.10` grid from the positioned entities of the tick.
 */
export const CollisionSystem: SystemDef = {
  id: "CollisionSystem",
  order: 900,
  phaseMask: phaseMask("RUN_ACTIVE"), // 02 §5.4: RUN_ACTIVE only
  needsRender: false,
  run(sim: Sim): void {
    rebuildSpatialHash(sim);
  },
};

/**
 * Clear and refill the world's grid from the `Transform` store (`R-2.10`),
 * ascending slot index (`R-2.11`). The grid is the single broad-phase structure
 * targeting and collision share; rebuilding it here is what makes a radius query
 * replace a full-store scan. A world with no `Transform` store rebuilds an empty
 * grid — the honest state of a world with no positioned entities.
 */
export function rebuildSpatialHash(sim: Sim): void {
  const grid = sim.world.spatialHash;
  grid.clear();
  const transform = sim.world.stores.byName.get("Transform") as
    { forEachRow(fn: (index: number, row: Record<string, number>) => void): void } | undefined;
  if (transform === undefined) return;
  const store = healthStoreFor(sim.world);
  const nowTick = sim.world.tick;
  const handles = sim.world.handles;
  transform.forEachRow((index, row) => {
    // The grid holds each slot's live packed handle (`R-16.7`), so a consumer's
    // generation-checked `isAlive` accepts a recycled slot and rejects a stale one.
    const handle = handles.handleAt(index);
    if (handle === NULL_HANDLE) return;
    // R-7.6: a DYING (or invulnerable) entity is excluded from collision and its
    // collider is disabled — it is not inserted into the broad phase, so no
    // narrow-phase test can find it.
    const record = store.peek(handle);
    if (record !== undefined && !isActive(record, nowTick)) return;
    grid.insert(handle, row.x ?? 0, row.z ?? 0);
  });
}
