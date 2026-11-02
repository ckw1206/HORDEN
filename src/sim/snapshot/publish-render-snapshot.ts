/**
 * `sim/snapshot/publish-render-snapshot` — the `RenderSnapshot` producer
 * (`02` §9.1's contract, `02` §3.1's loop, `15` §11.3).
 *
 * **What it is.** The one function `02` §3.1's accumulator pseudocode calls
 * after a tick batch:
 *
 * ```
 * alpha = accumulator / TICK_DURATION        // ∈ [0,1), render-only (R-2.12)
 * publishRenderSnapshot(sim, alpha)          // §10.1
 * ```
 *
 * It packs the sim's current read-only view for `render` (L4). `render` never
 * reads component stores directly (`02` §9.1, charter §2.3); it reads what this
 * function publishes. The type itself is L0 (`core/contracts`, `RenderSnapshot`)
 * because `render` (L4) reads it while `sim` (L2) produces it (`AGENTS.md` §3);
 * this module imports it downward and never redeclares it.
 *
 * **Double-buffered (`02` §9.1).** "The sim writes into buffer A while render
 * reads buffer B; the buffers swap after each completed tick batch. Render
 * therefore never observes a partially-updated world." A per-sim {@link
 * RenderSnapshotState} owns two buffers; each `publish` fills the **back** buffer
 * completely, then swaps it to the front and returns it. A reader still holding
 * the previous snapshot holds the **back** buffer, which this call does not
 * touch, so it always sees a whole completed batch — never a half-written row.
 *
 * **No allocation on the hot path (`AGENTS.md` §4).** The buffers, the two
 * `RenderSnapshot` objects, each snapshot's `player` object and the row scratch
 * are allocated once per sim and reused every frame; `publish` only writes into
 * them. The only allocation after construction is a capacity grow when a batch
 * is larger than the buffers — a rare, reported event, not a per-frame cost.
 * (Task 35 fixed the earlier per-frame `new Float32Array`, per-row arrays,
 * snapshot object and `player` object.)
 *
 * **The handle is lossless (`R-16.7`).** `entities` lane 0 is the slot index
 * (binary32 cannot hold a handle's generation); `entityHandles` is a
 * `Float64Array` of the full packed handle per row, exact for the 48-bit value.
 * `02` §9.1 names the entity block `Float32Array`/`Uint32Array`, neither of which
 * can carry 48 bits in one lane, so the lossless handle is published as a
 * parallel `Float64Array` lane — the smallest reversible option (`AGENTS.md` §8).
 *
 * **What it reads, and why it is honest at M2.** It reads exactly the stores M2
 * publishes in `world.stores.byName` (`sim/combat/component-stores`) plus the
 * render-only `Transform`/`RenderReference` stores a later milestone adds,
 * reached the same structural way `collision-system` reaches `Transform` — never
 * a module-global, never a second store. A world with **no** positioned entities
 * publishes an empty `entities` block, a player at the origin, and no bosses: the
 * honest value of a world with nothing positioned. It invents no entity.
 *
 * **Determinism (`AGENTS.md` §4).** The entity block is filled in ascending slot
 * index (`R-2.11`), the order the SoA store's `forEachRow` already yields — no
 * `Map`/`Set` iteration decides an outcome and no `Array.sort` is used. `alpha`
 * is copied through unchanged and never written back into sim state (R-2.12).
 */

import type { RenderSnapshot } from "@/core/contracts";
import type { EntityHandle } from "@/core/ids";
import { NULL_HANDLE } from "@/core/ecs";
import type { Sim } from "../bootstrap";

/** The packed lanes of one `entities` row (`02` §9.1). */
const LANES_PER_ENTITY = 7;

/**
 * Default buffer capacity in entity rows. The positioned population is bounded
 * by `R-11.14`'s `MAX_ENEMIES_ALIVE = 250` plus `MAX_PROJECTILES_ALIVE = 900`;
 * 1024 rows covers a wall ahead with one capacity grow for a full wave, and the
 * buffers are reused thereafter.
 */
const DEFAULT_SNAPSHOT_CAPACITY = 1024;

/** A `Transform` row as the snapshot reads it (`02` §4.4: `pos`, `rotY`). */
interface TransformRow {
  readonly x?: number;
  readonly y?: number;
  readonly z?: number;
  readonly rotY?: number;
}

/**
 * One scout slot: the **copied** transform fields for a single row.
 *
 * **Why a copy and not the row itself.** `SoAStore.forEachRow` hands the *same*
 * scratch object to every callback and documents "do not retain it past the
 * callback" (`ecs/stores`). Retaining that reference makes every published row
 * alias one object, so the whole snapshot collapses onto the last row's
 * position. A scout slot is therefore a *destination* the callback copies into,
 * never a place a store-owned row is stored.
 *
 * It is mutable and reused in place: `collectRows` writes the four fields into
 * the slot it already holds, so a steady population allocates nothing per frame
 * (`AGENTS.md` §4, `13` §5.4).
 */
interface ScoutRow {
  x: number;
  y: number;
  z: number;
  rotY: number;
}

/** The store shapes this producer reads, structurally (never a concrete class). */
interface TransformReadStore {
  forEachRow?(fn: (index: number, row: TransformRow) => void): void;
  get?(index: number): TransformRow | undefined;
}

interface RenderRefReadStore {
  get?(index: number): { meshKind?: number; tint?: number } | undefined;
}

/**
 * The handle-table seam (`sim/ecs/entity`, `R-16.7`). `handleAt(index)` returns
 * the slot's current packed handle **without allocating** — unlike `liveHandles`,
 * which builds an array and is therefore unusable on this per-frame path.
 */
interface HandlesReadStore {
  handleAt?(index: number): EntityHandle;
}

/** One half of the double buffer: the arrays and live views a snapshot points at. */
interface SnapshotBuffer {
  entities: Float32Array;
  entityHandles: Float64Array;
  /**
   * The exact-count views handed to render. `subarray` allocates a small view
   * object, so it is cached here and rebuilt only when the row count changes —
   * a stable population (the common steady state) allocates nothing per frame
   * (`AGENTS.md` §4).
   */
  rows: number;
  entitiesView: Float32Array;
  handlesView: Float64Array;
}

/** The per-sim double-buffered publisher state. */
export interface RenderSnapshotState {
  /** The two buffers; {@link front} is the one the last snapshot exposed. */
  readonly buffers: readonly [SnapshotBuffer, SnapshotBuffer];
  /** Index into {@link buffers} of the buffer a reader currently holds. */
  front: 0 | 1;
  /** The two reusable `RenderSnapshot` objects, one per buffer. */
  readonly snapshots: readonly [RenderSnapshot, RenderSnapshot];
  /** Capacity in entity rows of each buffer. */
  capacity: number;
  /** How many times a batch exceeded capacity and forced a reallocation. */
  growthEvents: number;
}

/** Per-sim publisher state. `WeakMap` keeps it off `World`/`Sim` and unhashed (R-16.5). */
const STATE = new WeakMap<object, RenderSnapshotState>();

/**
 * Per-sim row scratch, reused so filling the block allocates nothing.
 *
 * `rows` is a **preallocated** array of per-slot copies kept in lockstep with
 * `indices`; every entry is created once by {@link growScout} and only its
 * fields are written afterwards. `collectRows` copies into these slots instead
 * of retaining the store's reused scratch row — the defect this type exists to
 * prevent.
 */
interface Scout {
  indices: Int32Array;
  rows: ScoutRow[];
}

const SCOUTS = new WeakMap<object, Scout>();

/**
 * Publish the current `RenderSnapshot` for `render` (`02` §9.1). `alpha` is the
 * render-only interpolation factor (`R-2.12`); this function never writes it into
 * a sim store. The returned object and its arrays are **reused across calls**
 * (double-buffered, `02` §9.1); a caller reads it within the frame it was
 * published and copies anything it retains past one further call.
 */
export function publishRenderSnapshot(sim: Sim, alpha: number): RenderSnapshot {
  const state = stateFor(sim);
  const world = sim.world;

  const transform = world.stores.byName.get("Transform") as TransformReadStore | undefined;
  const renderRef = world.stores.byName.get("RenderReference") as RenderRefReadStore | undefined;
  const handles = world.handles as HandlesReadStore | undefined;

  const scout = scoutFor(sim);
  const count = collectRows(transform, scout);
  if (count > state.capacity) grow(state, count);

  // Write into the BACK buffer; the FRONT buffer is what a reader holds.
  const back = state.buffers[state.front ^ 1]!;
  const backSnapshot = state.snapshots[state.front ^ 1]!;
  const entities = back.entities;
  const entityHandles = back.entityHandles;

  for (let i = 0; i < count; i += 1) {
    const index = scout.indices[i]!;
    // A preallocated per-slot copy: distinct per row, never the store's reused
    // scratch object (`collectRows`).
    const row = scout.rows[i]!;
    const ref = renderRef?.get?.(index);
    const base = i * LANES_PER_ENTITY;
    entities[base + 0] = index;
    entities[base + 1] = row.x;
    entities[base + 2] = row.y;
    entities[base + 3] = row.z;
    entities[base + 4] = row.rotY;
    entities[base + 5] = ref?.meshKind ?? 0;
    entities[base + 6] = ref?.tint ?? 0;
    // Lossless `R-16.7` handle: index (low 32) plus the slot's generation, read
    // from the handle table so a recycled slot carries its bumped generation.
    entityHandles[i] = handleAt(handles, index);
  }

  // Expose exactly the row count: a longer view would hand render stale rows
  // from a previous, larger batch. The views are cached and rebuilt only when
  // `count` changes, so a stable population allocates nothing here.
  if (back.rows !== count) {
    back.entitiesView = entities.subarray(0, count * LANES_PER_ENTITY);
    back.handlesView = entityHandles.subarray(0, count);
    back.rows = count;
  }
  const liveEntities = back.entitiesView;
  const liveHandles = back.handlesView;

  const playerRow = transform?.get?.(PLAYER_SLOT_INDEX);

  refreshPerfCounters(sim);

  backSnapshot.tick = world.tick;
  backSnapshot.alpha = alpha;
  backSnapshot.entities = liveEntities;
  backSnapshot.entityHandles = liveHandles;
  // Reuse the snapshot's existing `player` object and write its fields in place:
  // replacing it with a fresh literal would allocate one object per frame, and
  // this path is reached from the render loop (`AGENTS.md` §4: no allocation on
  // the hot path). The object was allocated once in `createSnapshotState`.
  const player = backSnapshot.player;
  player.handle = handleAt(handles, PLAYER_SLOT_INDEX) as EntityHandle;
  player.x = playerRow?.x ?? 0;
  player.y = playerRow?.y ?? 0;
  player.z = playerRow?.z ?? 0;
  player.rotY = playerRow?.rotY ?? 0;
  player.grounded = true;
  backSnapshot.lockOnHandle = readLockOnHandle(world.stores.byName);

  // The swap, at the documented moment: only after the back buffer is fully
  // written does it become the front. A reader holding the previous snapshot
  // therefore never observed a partial batch (`02` §9.1).
  state.front = (state.front ^ 1) as 0 | 1;
  return backSnapshot;
}

/**
 * The player is entity slot 1 in every `createSim` world: slot 0 is the reserved
 * `NULL_HANDLE` (`sim/ecs/entity`) and the player is the first entity allocated.
 * At M2 no system allocates it yet, so the read is an honest absence (x/y/z 0).
 */
const PLAYER_SLOT_INDEX = 1;

/**
 * The full packed handle for a slot: index plus the slot's current generation
 * (`R-16.7`), read from the handle table's non-allocating `handleAt`. The table
 * returns `NULL_HANDLE` for a dead or reserved slot. A `sim` shim without a
 * handle table (the unit-test stubs) falls back to the bare index at generation
 * 0, the honest value when no generation is available.
 */
function handleAt(handles: HandlesReadStore | undefined, index: number): number {
  return handles?.handleAt?.(index) ?? index >>> 0;
}

/**
 * The sim-owned lock target (`R-4.4`), read from the `Target` store's row for the
 * player. Publish-only: no gameplay system reads this value back (`02` §9.1). At
 * M2 no lock system exists, so this is `null`; M4's lock resolution fills it.
 */
function readLockOnHandle(stores: ReadonlyMap<string, unknown>): EntityHandle | null {
  const target = stores.get("Target") as { get?(index: number): unknown } | undefined;
  const row = target?.get?.(PLAYER_SLOT_INDEX) as { targetHandle?: EntityHandle } | undefined;
  const handle = row?.targetHandle;
  if (handle === undefined || handle === NULL_HANDLE) return null;
  return handle;
}

/**
 * Refresh the write-only `PerfCounters` from live sim state (`13` §11.1, §11.4).
 * This is the sim's **write** side and the only place a profiler value is
 * produced; nothing in `sim` reads a counter back (`13` §11.4, `R-16.3`). It runs
 * once per published frame — the same cadence as the snapshot — never per tick,
 * so it is not on the hot path (`13` §11.2).
 *
 * `activeEntities` is the health store's record count: every damageable entity
 * carries a `Health` row (`R-7.1`), so it is the honest live-entity measure at
 * M2. `activeProjectiles` and the drop count come from the projectile store,
 * which owns both (`R-11.14`, `R-18.4`). `poolGrowthEvents` stays at its
 * construction value (`0`) — no pool grows (gate A10); it is reported, not
 * invented.
 *
 * **`hotPathAllocs` was removed here by M7.5 Job 3** (`AGENTS.md` §5). It was
 * declared, initialised to `0` and never incremented anywhere in `src/`, so this
 * function was reporting a constant as though it were a measurement — a number
 * that reads as evidence. Gate A9 is now asserted at the primitive by the
 * per-surface allocation guards (`13` §6.3), not by a counter on this path.
 */
function refreshPerfCounters(sim: Sim): void {
  const perf = sim.perf;
  const stores = sim.world.stores.byName;

  const health = stores.get("Health") as { size?: number } | undefined;
  perf.setActiveEntities(health?.size ?? 0);

  const projectile = stores.get("Projectile") as
    { liveCount?: number; droppedSpawnCount?: number } | undefined;
  perf.setActiveProjectiles(projectile?.liveCount ?? 0);
  perf.setProjectileDroppedSpawns(projectile?.droppedSpawnCount ?? 0);
}

/** Get or create the per-sim double-buffered state (`02` §9.1). */
function stateFor(sim: Sim): RenderSnapshotState {
  let state = STATE.get(sim);
  if (state === undefined) {
    state = createSnapshotState(DEFAULT_SNAPSHOT_CAPACITY);
    STATE.set(sim, state);
  }
  return state;
}

/**
 * The per-sim publisher state, created on first use. Exposed so tests can assert
 * buffer identity stability and the capacity-grow accounting without reaching
 * into module internals (`02` §9.1).
 */
export function renderSnapshotState(sim: Sim): RenderSnapshotState {
  return stateFor(sim);
}

/** Get or create the per-sim row scratch, reused so `collectRows` allocates nothing. */
function scoutFor(sim: Sim): Scout {
  let scout = SCOUTS.get(sim);
  if (scout === undefined) {
    // Preallocate `indices` **and** the matching per-slot rows through the same
    // grow path, so the two stay in lockstep from the first capacity upward.
    scout = { indices: new Int32Array(0), rows: [] };
    growScout(scout, DEFAULT_SNAPSHOT_CAPACITY, 0);
    SCOUTS.set(sim, scout);
  }
  return scout;
}

/**
 * Grow the scout to hold `capacity` rows: a larger `indices` array and a matching
 * array of fresh {@link ScoutRow} destinations. Existing slots and their values
 * are kept; only the newly added tails are allocated.
 *
 * `from` is the number of slots already populated — the caller passes the old
 * capacity, because `indices` may already have been replaced before this runs.
 * A row's field values are **copied into** its slot by {@link collectRows}, so
 * growing keeps whatever was already copied: the slots are destinations, not
 * aliases of a store-owned row.
 */
function growScout(scout: Scout, capacity: number, from: number): void {
  if (capacity <= from) return;
  const indices = new Int32Array(capacity);
  indices.set(scout.indices.subarray(0, from));
  scout.indices = indices;
  for (let i = from; i < capacity; i += 1) scout.rows[i] = { x: 0, y: 0, z: 0, rotY: 0 };
}

/**
 * Fill the scout with a **copy** of the current rows in the order `forEachRow`
 * yields (ascending index, `R-2.11`) and return the row count.
 *
 * The store hands the same scratch object to every callback and documents that
 * it must not be retained past the callback, so each row's fields are copied
 * into the scout's own preallocated slot (`AGENTS.md` §1: the store contract is
 * correct, the consumer conforms to it). Only the four lanes the read site packs
 * are copied. Reuses the scratch arrays; the only allocation is when the row
 * count exceeds the scratch capacity, reported through `growthEvents`.
 */
function collectRows(transform: TransformReadStore | undefined, scout: Scout): number {
  let count = 0;
  if (transform?.forEachRow !== undefined) {
    transform.forEachRow((index, row) => {
      if (count >= scout.indices.length) growScout(scout, scout.indices.length * 2, count);
      scout.indices[count] = index;
      const slot = scout.rows[count]!;
      slot.x = row.x ?? 0;
      slot.y = row.y ?? 0;
      slot.z = row.z ?? 0;
      slot.rotY = row.rotY ?? 0;
      count += 1;
    });
  }
  return count;
}

/** Swap in larger buffers when a batch exceeds capacity (rare; reported by `growthEvents`). */
function grow(state: RenderSnapshotState, count: number): void {
  let capacity = state.capacity;
  while (capacity < count) capacity *= 2;
  for (const buffer of state.buffers) {
    buffer.entities = new Float32Array(capacity * LANES_PER_ENTITY);
    buffer.entityHandles = new Float64Array(capacity);
    buffer.rows = -1;
    buffer.entitiesView = buffer.entities.subarray(0, 0);
    buffer.handlesView = buffer.entityHandles.subarray(0, 0);
  }
  state.capacity = capacity;
  state.growthEvents += 1;
}

/**
 * Build the per-sim double-buffered state: two buffers and two `RenderSnapshot`
 * objects allocated once (`02` §9.1 "buffers allocated once and reused").
 */
function createSnapshotState(capacity: number): RenderSnapshotState {
  const makeBuffer = (): SnapshotBuffer => {
    const entities = new Float32Array(capacity * LANES_PER_ENTITY);
    const entityHandles = new Float64Array(capacity);
    return {
      entities,
      entityHandles,
      rows: 0,
      entitiesView: entities.subarray(0, 0),
      handlesView: entityHandles.subarray(0, 0),
    };
  };
  const emptySnapshot = (buffer: SnapshotBuffer): RenderSnapshot => ({
    tick: -1,
    alpha: 0,
    entities: buffer.entitiesView,
    entityHandles: buffer.handlesView,
    player: { handle: NULL_HANDLE, x: 0, y: 0, z: 0, rotY: 0, grounded: true },
    lockOnHandle: null,
    bosses: [],
  });
  const bufferA = makeBuffer();
  const bufferB = makeBuffer();
  return {
    buffers: [bufferA, bufferB],
    front: 0,
    snapshots: [emptySnapshot(bufferA), emptySnapshot(bufferB)],
    capacity,
    growthEvents: 0,
  };
}
