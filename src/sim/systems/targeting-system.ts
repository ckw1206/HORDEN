/**
 * `sim/systems/targeting-system` — the registered `TargetingSystem` (`02` §5.3
 * row 6; 10-modules.md §3.1's `sim/systems`).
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
 * a flat append-only list the ability system fills. Each request carries
 * the design's string-union `strategy`/`targetFilter`, so no numeric encoding is
 * invented here. An empty list is an idle tick, not a placeholder: the system
 * owns resolve-and-write, and there is simply nothing pending.
 *
 * **Hot-path discipline (`AGENTS.md` §4).** Two facts, stated precisely.
 *
 *  1. The **per-request** path allocates nothing: one `TargetingQuery` and one
 *     `CandidateBuffer`/result pair are created for the tick and then reused
 *     across every request, fields overwritten in place.
 *  2. The **per-tick** path does allocate: `createCandidateBuffer()` and
 *     `createTargetResult()` (lines below) construct two objects on each tick
 *     that has at least one request, and the `TargetingWorld` wraps the buffer.
 *     The buffer and result are **caller-owned by `run`**, not by the caller of
 *     `run` — the local is named `world` because that is what it is.
 *
 * Fact 2 is a known, measured allocation, not an oversight: hoisting the pair to
 * module scope would make the system stateful across sims and is deliberately
 * not done here. It is recorded rather than hidden so the next reader does not
 * have to re-derive it. Store walks are ascending slot index (R-2.11).
 */

import { idx, type EntityHandle } from "@/core/ecs";
import { requireRegion } from "@/content/maps";
import { type RegionDef } from "@/content/maps/verdant_wilds";
import { PLAYER_CAPSULE_HEIGHT_M } from "@/content/player";
import {
  createTargetResult,
  selectTargets,
  type TargetingQuery,
  type TargetingWorld,
} from "../combat/targeting";
import { isActive } from "../combat";
import { createCandidateBuffer } from "../spatial";
import { segmentBlocksLineOfSight, staticSetFor } from "../world";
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

    // One query object reused across requests (`AGENTS.md` §4: no allocation on
    // the fixed-timestep path). Fields are overwritten in place each iteration.
    // `aimDir` is cleared to `undefined` when a request has none, matching the
    // formerly-omitted optional property (`selectTargets` reads it only for
    // `directional`); the narrow cast is required because
    // `exactOptionalPropertyTypes` forbids assigning `undefined` to an optional
    // property through its declared type.
    const query: TargetingQuery = {
      origin: { x: 0, y: 0, z: 0 },
      rangeM: 0,
      targetFilter: "enemy",
      requireLineOfSight: false,
      strategy: "nearest",
    };
    const mutableAimDir = query as { aimDir?: NonNullable<TargetingQuery["aimDir"]> | undefined };
    for (let i = 0; i < requests.length; i += 1) {
      const request = requests[i]!;
      query.origin.x = request.origin.x;
      query.origin.y = request.origin.y;
      query.origin.z = request.origin.z;
      query.rangeM = request.rangeM;
      query.targetFilter = request.targetFilter;
      query.requireLineOfSight = request.requireLineOfSight;
      query.strategy = request.strategy;
      mutableAimDir.aimDir = request.aimDir;
      selectTargets(world, query, sim.world.rng.STREAM_COMBAT, out);
      writeTarget(sim, request.requesterIndex, out.handle);
    }
    requests.length = 0;
  },
};

/** Height of the caster's capsule centre above its feet (R-5.7, R-2.7). */
const CAPSULE_CENTRE_M = PLAYER_CAPSULE_HEIGHT_M / 2;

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
  const solids = staticSetFor(requireRegion(sim.world.stage.regionId as RegionDef["id"]));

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
      const row = enemy?.get(idx(handle));
      if (row === undefined) return false;
      // `Enemy.faction`: 0 = enemy, 1 = player-aligned (02 §4.4).
      const isEnemyFaction = (row.faction ?? 0) === 0;
      return filter === "enemy" ? isEnemyFaction : !isEnemyFaction;
    },
    healthOf: (handle) => health?.get(idx(handle))?.health ?? 0,
    // R-5.7, R-5.18: the ray from the origin to the candidate is blocked by the loaded region's
    // obstacles that carry `blocksLineOfSight` (`07` §5.4); platforms and ramps see through.
    // The caster's position is its feet, so the ray runs level at the caster's capsule centre
    // (R-2.7 `PLAYER_CAPSULE_HEIGHT_M`); a volume blocks it only when that height lies inside
    // its vertical extent.
    hasLineOfSight: (from, to) =>
      !segmentBlocksLineOfSight(solids, from.x, from.z, to.x, to.z, from.y + CAPSULE_CENTRE_M),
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

/**
 * Write the resolved handle into the `Target` store's row for `index`.
 *
 * **Hot path (`AGENTS.md` §4).** `SoAStore.get` allocates a fresh row
 * object, so `set(index, { ...row, targetHandle })` allocated one object per request
 * per tick. This uses `TargetStore.setTarget`, which writes the two fields through
 * `SoAStore.setField` — **no row object is built at all.**
 *
 * That last point is load-bearing: a function that separated the read from an
 * unconditional `set(index, { … })` would reintroduce the per-request allocation
 * (one fresh object per resolving request per tick) while a docstring claimed
 * "no per-request allocation" — a comment that describes a guarantee the code does
 * not provide is worse than no comment. No counter gates this (the stress scene
 * never runs the targeting path), so it is enforced at the primitive:
 * `TargetStore.setTarget` builds no row object, and the per-surface allocation
 * guard covers it (`AGENTS.md` §5).
 *
 * **Read and write are separate steps, and the write is unconditional.** Doing
 * both inside `forEachRow` would not work: it visits **occupied slots only**
 * (`SoAStore.forEachRow` iterates to `highWater` and skips
 * `occupancy[index] !== 1`), so on a slot with no row the callback never runs, and
 * **a `set` trapped inside that callback can never create the row it is trying to
 * write.** Nothing else in `src/` creates a `Target` row either —
 * `PER_ENTITY_STORES` declares only a `remove` — so the store would stay
 * permanently empty, every resolved target would be discarded, and
 * `hasResolvedTarget` would report "no target" forever. Writing a target row for
 * a slot that has none is a *creation*, and `set` is the operation that both
 * creates and updates.
 *
 * `lockedAt` is preserved when the row already exists and set to `tick` when the
 * target actually changes, so the field records when the current lock began
 * (`R-4.4`) rather than being rewritten every tick.
 */
function writeTarget(sim: Sim, index: number, handle: EntityHandle | null): void {
  const target = sim.world.stores.byName.get("Target") as
    | {
        has(i: number): boolean;
        field(i: number, name: "targetHandle" | "lockedAt"): number | undefined;
        setTarget(i: number, targetHandle: number, lockedAt: number): void;
      }
    | undefined;
  if (target === undefined) return;

  const resolved = handle ?? 0;
  // **Read single fields, never a whole row.** `get` builds a fresh object and
  // fills every column, so `target.get(index)` would be one allocation per resolving
  // request per tick. Both the read and the write half must be allocation-free.
  const occupied = target.has(index);
  const previousHandle = occupied ? target.field(index, "targetHandle") : undefined;
  const previousLock = occupied ? target.field(index, "lockedAt") : undefined;
  // A changed target restarts the `R-4.4` lock watermark; an unchanged one keeps
  // it, so `lockedAt` is a real timestamp rather than "the tick we last looked".
  const lockedAt =
    previousHandle !== undefined && previousLock !== undefined && previousHandle === resolved
      ? previousLock
      : sim.world.tick;
  target.setTarget(index, resolved, lockedAt);
}
