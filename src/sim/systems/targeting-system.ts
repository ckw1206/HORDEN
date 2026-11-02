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
 * **Hot-path discipline (`AGENTS.md` §4).** Two facts, stated precisely because
 * this comment previously claimed "targeting itself writes into a caller-owned
 * `CandidateBuffer` and result" while the body allocated both of them per tick —
 * a claim the code did not support, and the kind of comment a future auditor
 * would trust (B3, `task-17`).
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

/**
 * Write the resolved handle into the `Target` store's row for `index`.
 *
 * **Hot path (`AGENTS.md` §4, finding 93-3).** `SoAStore.get` allocates a fresh row
 * object, so `set(index, { ...row, targetHandle })` allocated one object per request
 * per tick. This uses `TargetStore.setTarget`, which writes the two fields through
 * `SoAStore.setField` — **no row object is built at all.**
 *
 * That last point is load-bearing and was WRONG once. An intermediate version of
 * this function separated the read from an unconditional `set(index, { … })`, which
 * fixed the blocker below but **reintroduced the per-request allocation the original
 * code existed to avoid**, while leaving a docstring above it claiming "no
 * per-request allocation". Measured by the M7 re-review: **1.00 fresh object per
 * resolving request per tick** (10 `set` calls, 10 distinct objects). The docstring
 * asserting otherwise is what made it a defect rather than a trade-off — a comment
 * that describes a guarantee the code no longer provides is worse than no comment.
 * The reviewer also established that **no gate catches this**: `hotPathAllocs += 0`
 * is hardcoded and the stress scene never runs the targeting path, so the rule was
 * unenforced here. That is why it is fixed at the primitive rather than by comment.
 * **That counter has since been deleted (M7.5 Job 3, `AGENTS.md` §5), which
 * strengthens rather than weakens this history: the rule had no enforcement then,
 * and the enforcement that exists now is the per-surface guard, not a counter.**
 * This sentence is left in the past tense deliberately — it is a provable
 * quotation, not a live claim.
 *
 * **THE BUG THIS FUNCTION SHIPPED WITH, AND WHY IT WAS INVISIBLE.** The first
 * version did the read and the write *inside* `forEachRow`:
 *
 * ```ts
 * target.forEachRow((i, row) => { if (i !== index) return; row.targetHandle = …; target.set(i, row); });
 * ```
 *
 * `forEachRow` visits **occupied slots only** (`SoAStore.forEachRow` iterates to
 * `highWater` and skips `occupancy[index] !== 1`), so on a slot with no row the
 * callback never runs, and **a `set` trapped inside that callback can never create
 * the row it is trying to write.** Nothing else in `src/` created a `Target` row
 * either — `PER_ENTITY_STORES` declares only a `remove` — so the store stayed
 * permanently empty, every resolved target was discarded, and `hasResolvedTarget`
 * reported "no target" forever. Measured: requests produced at 1/tick, store
 * present, **zero rows ever**.
 *
 * It is the frozen-enemy defect (`5fc6147`) in a third costume: **a write that
 * appears to happen and does not.** The hot-path optimisation is what broke it —
 * rewriting a read-modify-write as "sweep, mutate in place" silently converted
 * "create or update" into "update only".
 *
 * **So the read and the write are now separate steps**, and the write is
 * unconditional. That is the point: writing a target row for a slot that has none
 * is a *creation*, and `set` is the operation that both creates and updates.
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
  // fills every column, so `target.get(index)` was one allocation per resolving
  // request per tick on this very line — it survived the first fix of the *write*
  // half, and the round-6 counterfactual showed the guard test staying GREEN while
  // it happened (M7 round 6, F1). Both halves must be allocation-free or neither is.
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
