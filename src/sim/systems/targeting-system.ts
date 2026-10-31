/**
 * `sim/systems/targeting-system` — the registered `TargetingSystem` (`02` §5.3
 * row 6; 10-modules.md §3.2's `sim/systems/targeting-system` row; task 23).
 *
 * One `SystemDef` whose body drives the `R-5.6` targeting service: it rebuilds
 * the `R-2.10` grid for the tick, then resolves each pending target request
 * against it and writes the chosen handle into the `Target` store. The seven
 * strategies live in `sim/combat/targeting` as a registry-keyed service; this
 * file is only the per-tick driver, so adding a strategy never edits a system.
 *
 * **Order.** `02` §5.3 numbers it 6 — after AI (4) and spawn (5), before
 * abilities (7), so a cast sees a resolved target. `ORDER_GAP = 100` makes the
 * key `600`.
 *
 * **Phase.** `02` §5.4 gives it `RUN_ACTIVE` only.
 *
 * **Requests.** The requests a tick accumulates live in `sim.targetRequests`,
 * a flat append-only list the ability system (T25) fills. Each request carries
 * the design's string-union `strategy`/`targetFilter`, so no numeric encoding is
 * invented here. An empty list is an idle tick, not a placeholder: the system
 * owns resolve-and-write, and there is simply nothing pending.
 *
 * **Hot-path discipline (`AGENTS.md` §4).** The body allocates only the grid
 * rebuild's pooled entries; targeting itself writes into a caller-owned
 * `CandidateBuffer` and result. Store walks are ascending slot index (R-2.11).
 */

import type { EntityHandle } from "@/core/ecs";
import {
  createTargetResult,
  selectTargets,
  type TargetingQuery,
  type TargetingWorld,
} from "../combat/targeting";
import { isActive } from "../combat";
import { createCandidateBuffer } from "../spatial";
import type { Sim, TargetRequest } from "../bootstrap";
import { rebuildSpatialHash } from "./collision-system";
import { healthStoreFor } from "./health-system";
import { phaseMask, type SystemDef } from "./system-def";

export type { TargetRequest };

/**
 * The `TargetingSystem` descriptor (`02` §5.1/§5.3). Its `run` resolves every
 * pending request against a freshly rebuilt grid and writes each result into the
 * `Target` store (`R-5.6`, `R-5.7`).
 */
export const TargetingSystem: SystemDef = {
  id: "TargetingSystem",
  order: 600,
  phaseMask: phaseMask("RUN_ACTIVE"), // 02 §5.4: RUN_ACTIVE only
  needsRender: false,
  run(sim: Sim): void {
    const requests = sim.targetRequests;
    if (requests.length === 0) return;

    // Both targeting (row 6) and collision (row 9) query the one world grid
    // (R-2.10); rebuild it here so this row reads the tick's current positions.
    rebuildSpatialHash(sim);
    const buffer = createCandidateBuffer();
    const out = createTargetResult();
    const world = buildTargetingWorld(sim, buffer);

    for (let i = 0; i < requests.length; i += 1) {
      const request = requests[i]!;
      const query: TargetingQuery = {
        origin: request.origin,
        rangeM: request.rangeM,
        targetFilter: request.targetFilter,
        requireLineOfSight: request.requireLineOfSight,
        strategy: request.strategy,
        ...(request.aimDir === undefined ? {} : { aimDir: request.aimDir }),
      };
      selectTargets(world, query, sim.world.rng.STREAM_COMBAT, out);
      writeTarget(sim, request.requesterIndex, out.handle);
    }
    requests.length = 0;
  },
};

/** Build the injected `TargetingWorld` over the sim's shared grid and stores. */
export function buildTargetingWorld(
  sim: Sim,
  buffer: ReturnType<typeof createCandidateBuffer>,
): TargetingWorld {
  const enemy = sim.world.stores.byName.get("Enemy") as
    { get(index: number): Record<string, number> | undefined } | undefined;
  const health = sim.world.stores.byName.get("Health") as
    { get(index: number): Record<string, number> | undefined } | undefined;
  const store = healthStoreFor(sim.world);

  return {
    grid: sim.world.spatialHash,
    buffer,
    // R-7.6: a DYING entity is excluded from targeting. `isAlive` is the hook the
    // targeting service consults per candidate, so the exclusion lives here.
    isAlive: (handle) => {
      if (!sim.world.handles.isAlive(handle)) return false;
      const record = store.peek(handle);
      return record === undefined || isActive(record, sim.world.tick);
    },
    matchesFilter: (handle, filter) => {
      const row = enemy?.get(handle as unknown as number);
      if (row === undefined) return false;
      // `Enemy.faction`: 0 = enemy, 1 = player-aligned (02 §4.4).
      const isEnemyFaction = (row.faction ?? 0) === 0;
      return filter === "enemy" ? isEnemyFaction : !isEnemyFaction;
    },
    healthOf: (handle) => health?.get(handle as unknown as number)?.health ?? 0,
    // LoS against `LAYER_WORLD` geometry is owned by the world module (`07`
    // §4/§5). Until it lands, an unobstructed ray is the honest default for a
    // world with no static geometry.
    hasLineOfSight: () => true,
    losTo: { x: 0, y: 0, z: 0 },
    // Ground is `floorY = 0` in the MVP (R-2.5): a ground point resolves to the
    // floor plane. Platform/elevation queries arrive with the world module.
    clampToGround: (_x, _y, z, out) => {
      out.x = _x;
      out.y = 0;
      out.z = z;
    },
  };
}

/** Write the resolved handle into the `Target` store's row for `index`. */
function writeTarget(sim: Sim, index: number, handle: EntityHandle | null): void {
  const target = sim.world.stores.byName.get("Target") as
    | {
        get(i: number): Record<string, number> | undefined;
        set(i: number, row: Record<string, number>): void;
      }
    | undefined;
  if (target === undefined) return;
  const row = target.get(index);
  if (row === undefined) return;
  // `SoAStore.get` returns a fresh object, so a mutation would be lost: write a
  // full row back, merging the resolved handle over the existing fields.
  target.set(index, { ...row, targetHandle: handle ?? 0 });
}
