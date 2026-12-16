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
 * (There is no per-frame `new Float32Array`, per-row array, snapshot object or
 * `player` object.)
 *
 * **The handle is lossless (`R-16.7`).** `entities` lane 0 is the slot index
 * (binary32 cannot hold a handle's generation); `entityHandles` is a
 * `Float64Array` of the full packed handle per row, exact for the 48-bit value.
 * `02` §9.1 names the entity block `Float32Array`/`Uint32Array`, neither of which
 * can carry 48 bits in one lane, so the lossless handle is published as a
 * parallel `Float64Array` lane — the smallest reversible option (`AGENTS.md` §8).
 *
 * **What it reads.** The `Transform` store's rows (enemies, bosses), the
 * `Player` store, the `Projectile` pool and the run's orb pool, plus the optional
 * `RenderReference` store, all reached structurally through `world.stores.byName`
 * and `world.progression` — never a module-global, never a second store. The
 * player's position is `progression.playerX/Y/Z` and its facing the latched aim
 * yaw. Projectiles and orbs are not entity-table rows, so their rows carry a pseudo
 * slot above every entity slot and no handle. Each row's `meshKind` lane comes from
 * `mesh-kind-lanes`, unless a `RenderReference` row names one. A world with nothing
 * positioned publishes an empty `entities` block and a player at the origin; it
 * invents no entity.
 *
 * **Determinism (`AGENTS.md` §4).** The entity block is filled in ascending slot
 * index (`R-2.11`), the order the SoA store's `forEachRow` already yields — no
 * `Map`/`Set` iteration decides an outcome and no `Array.sort` is used. `alpha`
 * is copied through unchanged and never written back into sim state (R-2.12).
 */

import { atan2Of } from "@/core/math";
import {
  ATTACK_ROW,
  ATTACK_ROW_FLOATS,
  type DefenseRenderView,
  type RenderSnapshot,
} from "@/core/contracts";
import { GODDESS, roundPlan } from "@/content/defense";
import { MAX_MARKS, fillMarks } from "../defense";
import type { EntityHandle } from "@/core/ids";
import { NULL_HANDLE, idx } from "@/core/ecs";
import { secondsToTicks } from "@/core/time";
import { abilityRowOf } from "@/content/abilities";
import { roundEventDefById } from "@/content/events";
import { loadRegion, requireRegion } from "@/content/maps";
import { ENEMY_DEFS, ARCHETYPE_STATS } from "@/content/enemies";
import { bossMoveEffectFor } from "@/content/bosses";
import { groundFor, sampleGroundHeight, terrainLiftAt, type GroundSurface } from "../world";
import type { Sim } from "../bootstrap";
import { activeArrowAttribute } from "../abilities";
import type { BossStore } from "../boss";
import { BOSS_TRANSITION_TICKS, introTicksFor, phaseAt } from "../boss";
import { aiRecordsFor, type EnemyAiHost } from "../ai/enemy-ai-registry";
import type { EnemyAiRecord } from "../ai/enemy-ai-core";
import {
  createSkillTelegraph,
  eliteLeapLift,
  eliteSkillTelegraph,
  skillCodeAt,
} from "../ai/elite-skills";
import { bossLeapLift } from "../boss/boss-move-motion";
import { baseArchetypeCode } from "../combat";
import { POOL_CAPACITIES } from "../ecs/pools";
import { PORTAL_TOTAL_TICKS } from "../stage";
import { boltRangeM } from "../defense";
import { isPlayerDown } from "../player";
import type { Projectile } from "../combat";
import type { OrbState } from "../progression";
import type { LootPickup } from "../loot";
import {
  LANE_FOR_HEAL_GLOBE,
  LANE_FOR_ORB,
  LANE_FOR_HOSTILE_PROJECTILE,
  LANE_FOR_PROJECTILE,
  laneForEntity,
  laneForLoot,
} from "./mesh-kind-lanes";

/** The floats of one telegraph row: `[x, z, radius, startTick, endTick]` (`09` §8.1). */
const TELEGRAPH_ROW_FLOATS = 5;

/** The most telegraph rows published: the zone pool's capacity (`13` §5.5). */
const TELEGRAPH_CAP = POOL_CAPACITIES.zone;

/** `R-30.1` `TELEGRAPH_ATTACK_ROWS_MAX`: the most attack rows published. */
const ATTACK_CAP = 32;

/** `R-30.1` `TELEGRAPH_ENEMY_RANGE_M`: an enemy wind-up farther than this from the player is not published. */
const ATTACK_ENEMY_RANGE_M = 16;

const NO_RECORDS: readonly (EnemyAiRecord | undefined)[] = [];

/** The key of a boss phase transition's telegraph (`R-30.1`); the render registry holds its entry. */
const PHASE_TRANSITION_KEY = "boss_phase_transition";

/** The key of a ground telegraph row (`telegraphs`) that is a boss `slamZone` (`R-12.8`). */
const SLAM_ZONE_KEY = "slam_zone";

/** The key of the Star Fall ground telegraph row (`R-19.7`). */
const STAR_FALL_KEY = "starfall";

/**
 * Each enemy archetype's telegraph key and sizes, projected once at load (`R-30.1`): the
 * `telegraphStyle` of its record, and the reach and detonation radius `R-11.2` and `R-11.10`
 * give it. Indexed by the catalogue's archetype code, like the attack driver's own rows.
 */
const ENEMY_ATTACK_LOOKS: readonly {
  readonly key: string;
  readonly reachM: number;
}[] = ENEMY_DEFS.map((def) => {
  const attack = def.attack;
  const range = ARCHETYPE_STATS.get(def.id)?.attackRangeM ?? 0;
  return {
    key: attack === null ? "" : (def.presentation.telegraphStyle ?? ""),
    reachM: attack !== null && "radius" in attack ? attack.radius : range,
  };
});

type PortalBlock = NonNullable<RenderSnapshot["portal"]>;
type IntroBlock = RenderSnapshot["bossIntro"];
type BossRowBlock = RenderSnapshot["bosses"][number];
type BossEntry = NonNullable<ReturnType<BossStore["entryAtRank"]>>;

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
 * One scout slot: the **copied** fields for a single published row.
 *
 * **Why a copy and not the row itself.** `SoAStore.forEachRow` hands the *same*
 * scratch object to every callback and documents "do not retain it past the
 * callback" (`ecs/stores`). Retaining that reference makes every published row
 * alias one object, so the whole snapshot collapses onto the last row's
 * position. A scout slot is therefore a *destination* the callback copies into,
 * never a place a store-owned row is stored.
 *
 * It is mutable and reused in place: `collectRows` writes every field into the
 * slot it already holds, so a steady population allocates nothing per frame
 * (`AGENTS.md` §4, `13` §5.4).
 */
interface ScoutRow {
  /** The row's slot lane: an entity slot, or a pseudo slot for a pooled kind. */
  slot: number;
  /** The packed `R-16.7` handle lane (`0` for a pooled kind, which has none). */
  handle: number;
  x: number;
  y: number;
  z: number;
  rotY: number;
  meshKind: number;
  tint: number;
  /**
   * An XP orb's value at spawn (R-9.1), or a loot pickup's current amount (R-23.12; a gold
   * pickup's changes on a merge, R-23.19); `0` for every other row (`02` §9.1, R-24.5).
   */
  value: number;
}

/** The store shapes this producer reads, structurally (never a concrete class). */
interface TransformReadStore {
  forEachRow?(fn: (index: number, row: TransformRow) => void): void;
  get?(index: number): TransformRow | undefined;
}

interface RenderRefReadStore {
  get?(index: number): { meshKind?: number; tint?: number } | undefined;
}

/** The projectile store's iteration surface, structurally. */
interface ProjectileReadStore {
  forEachLive?(visitor: (projectile: Projectile, slotIndex: number) => void): void;
}

/** The `Player` store's membership test, structurally. */
interface PlayerReadStore {
  has?(index: number): boolean;
  getField?(index: number, field: "stunTicksLeft"): number | undefined;
}

/** The run state the producer reads: the player's position and the live orbs. */
interface RunReadState {
  readonly playerX: number;
  readonly playerY: number;
  readonly playerZ: number;
  readonly orbPool: {
    readonly pool: {
      forEachLive(visitor: (orb: OrbState, slotIndex: number) => void): void;
    };
  };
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
  /** Packed telegraph rows, `TELEGRAPH_CAP` rows of `TELEGRAPH_ROW_FLOATS`; render reads `[0, telegraphCount)`. */
  telegraphs: Float32Array;
  /** The key of each `telegraphs` row's registry entry (`R-30.1`), parallel to `telegraphs`. */
  telegraphKeys: string[];
  /** Attack rows, `ATTACK_CAP` rows of `ATTACK_ROW_FLOATS` (`R-30.1`), and the key of each row's registry entry. */
  attackRows: Float32Array;
  attackKeys: string[];
  /** The portal and intro blocks this buffer's snapshot points at while they are live. */
  portal: PortalBlock;
  bossIntro: IntroBlock;
  /** Reused boss rows; the snapshot's `bosses` array points at the first `size` of them. */
  bossRows: BossRowBlock[];
  entities: Float32Array;
  entityHandles: Float64Array;
  orbValues: Float32Array;
  /**
   * The exact-count views handed to render. `subarray` allocates a small view
   * object, so it is cached here and rebuilt only when the row count changes —
   * a stable population (the common steady state) allocates nothing per frame
   * (`AGENTS.md` §4).
   */
  rows: number;
  entitiesView: Float32Array;
  handlesView: Float64Array;
  valuesView: Float32Array;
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
 * `rows` is a **preallocated** array of per-slot copies; every entry is created
 * once by {@link growScout} and only its fields are written afterwards. The
 * per-publish inputs (`stores`, `renderRef`, `handles`) are held here for the
 * duration of one `collectRows`, so the two row callbacks are created once per sim
 * instead of one closure per frame.
 */
interface Scout {
  rows: ScoutRow[];
  count: number;
  /** The loaded region's walkable surface, which lifts a drawn enemy onto a platform or ramp. */
  ground: GroundSurface | undefined;
  stores: ReadonlyMap<string, unknown> | undefined;
  renderRef: RenderRefReadStore | undefined;
  /** The run's ability slots, whose ultimate names the player's creature lane. */
  slots: Sim["world"]["slots"] | undefined;
  /** The Star Fall telegraph entity's slot this publish, or `-1`; `onTransformRow` captures its position. */
  starIndex: number;
  starX: number;
  starZ: number;
  starFound: boolean;
  /** The boss intro's length as first seen, held for the intro's duration; `0` outside it. */
  introTotal: number;
  handles: HandlesReadStore | undefined;
  readonly onTransformRow: (index: number, row: TransformRow) => void;
  readonly onProjectile: (projectile: Projectile, slotIndex: number) => void;
  readonly onOrb: (orb: OrbState, slotIndex: number) => void;
  readonly onLoot: (pickup: LootPickup) => void;
}

const SCOUTS = new WeakMap<object, Scout>();

/**
 * Pseudo slots for the kinds that are not entity-table rows. The block is ascending
 * by slot (`R-2.11`) and the renderer matches rows across ticks by merging on it,
 * so these sit above any entity slot (the entity table is bounded by the `R-11.14`
 * caps) and are disjoint from each other: the projectile pool holds at most
 * `MAX_PROJECTILES_ALIVE` (900) and the orb pool `POOL_CAPACITIES.orb` (768) slots,
 * both under 1024. All stay exact in a binary32 lane.
 */
const PROJECTILE_SLOT_BASE = 1 << 20;
const ORB_SLOT_BASE = PROJECTILE_SLOT_BASE + (1 << 10);
/**
 * Loot pickups key by their drop index (`LootDropped.lootIndex`, a 16-bit counter), which is
 * stable for a pickup's whole life, so the renderer matches a pickup across ticks. The block
 * sits above the orb pool's 1024 slots; the slot is also the row's handle lane value.
 */
const LOOT_SLOT_BASE = ORB_SLOT_BASE + (1 << 10);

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
  const handles = world.handles as HandlesReadStore | undefined;

  const scout = scoutFor(sim);
  scout.stores = world.stores.byName;
  scout.slots = world.slots;
  scout.renderRef = world.stores.byName.get("RenderReference") as RenderRefReadStore | undefined;
  scout.handles = handles;
  scout.starIndex = starTelegraphIndex(world.round);
  scout.starFound = false;
  const count = collectRows(world, transform, scout);
  if (count > state.capacity) grow(state, count);
  liftLeapers(sim, scout, count);

  // Write into the BACK buffer; the FRONT buffer is what a reader holds.
  const back = state.buffers[state.front ^ 1]!;
  const backSnapshot = state.snapshots[state.front ^ 1]!;
  const entities = back.entities;
  const entityHandles = back.entityHandles;
  const orbValues = back.orbValues;

  for (let i = 0; i < count; i += 1) {
    // A preallocated per-slot copy: distinct per row, never the store's reused
    // scratch object (`collectRows`).
    const row = scout.rows[i]!;
    const base = i * LANES_PER_ENTITY;
    entities[base + 0] = row.slot;
    entities[base + 1] = row.x;
    entities[base + 2] = row.y;
    entities[base + 3] = row.z;
    entities[base + 4] = row.rotY;
    entities[base + 5] = row.meshKind;
    entities[base + 6] = row.tint;
    // Lossless `R-16.7` handle: index (low 32) plus the slot's generation, read
    // from the handle table so a recycled slot carries its bumped generation.
    entityHandles[i] = row.handle;
    orbValues[i] = row.value;
  }

  // Expose exactly the row count: a longer view would hand render stale rows
  // from a previous, larger batch. The views are cached and rebuilt only when
  // `count` changes, so a stable population allocates nothing here.
  if (back.rows !== count) {
    back.entitiesView = entities.subarray(0, count * LANES_PER_ENTITY);
    back.handlesView = entityHandles.subarray(0, count);
    back.valuesView = orbValues.subarray(0, count);
    back.rows = count;
  }
  const liveEntities = back.entitiesView;
  const liveHandles = back.handlesView;

  refreshPerfCounters(sim);

  backSnapshot.tick = world.tick;
  backSnapshot.alpha = alpha;
  backSnapshot.entities = liveEntities;
  backSnapshot.entityHandles = liveHandles;
  backSnapshot.orbValues = back.valuesView;
  // Reuse the snapshot's existing `player` object and write its fields in place:
  // replacing it with a fresh literal would allocate one object per frame, and
  // this path is reached from the render loop (`AGENTS.md` §4: no allocation on
  // the hot path). The object was allocated once in `createSnapshotState`.
  const player = backSnapshot.player;
  // The `Player` store gates both reads: a freed player slot can be recycled by
  // another entity (`R-7.6`, `R-16.7`), and that entity's handle and `Transform`
  // row must not be published as the player.
  const playerBound = playerSlotBound(world.stores.byName);
  player.handle = (
    playerBound ? handleAt(handles, PLAYER_SLOT_INDEX) : NULL_HANDLE
  ) as EntityHandle;
  writePlayerPose(world, playerBound ? transform : undefined, player);
  player.grounded =
    (world.progression as { readonly playerGrounded?: boolean } | undefined)?.playerGrounded ??
    true;
  player.stunned =
    playerBound &&
    ((world.stores.byName.get("Player") as PlayerReadStore | undefined)?.getField?.(
      PLAYER_SLOT_INDEX,
      "stunTicksLeft",
    ) ?? 0) > 0;
  backSnapshot.lockOnHandle = readLockOnHandle(world.stores.byName);
  fillWorldFields(sim, scout, back, backSnapshot);

  // The swap, at the documented moment: only after the back buffer is fully
  // written does it become the front. A reader holding the previous snapshot
  // therefore never observed a partial batch (`02` §9.1).
  state.front = (state.front ^ 1) as 0 | 1;
  return backSnapshot;
}

/**
 * The player is entity slot 1 in every `createSim` world: slot 0 is the reserved
 * `NULL_HANDLE` (`sim/ecs/entity`) and the player is the first entity allocated.
 */
const PLAYER_SLOT_INDEX = 1;

/** Whether the `Player` store holds the player slot, i.e. the slot is still the player's. */
function playerSlotBound(stores: ReadonlyMap<string, unknown>): boolean {
  return (stores.get("Player") as PlayerReadStore | undefined)?.has?.(PLAYER_SLOT_INDEX) === true;
}

/**
 * Write the player's pose into `out`, in place. The player's position is the run's
 * `progression.playerX/Y/Z`, the one value `PlayerMovementSystem` writes, and its
 * facing is the latched aim yaw (`R-14.7`: the aim direction is `(sin yaw, 0, cos
 * yaw)`). A world whose player carries a `Transform` row (the lab fixtures, which
 * place the player as an ordinary positioned entity) publishes that row instead.
 * A world with neither publishes the origin.
 */
function writePlayerPose(
  world: Sim["world"],
  transform: TransformReadStore | undefined,
  out: RenderSnapshot["player"],
): void {
  const row = transform?.get?.(PLAYER_SLOT_INDEX);
  const run = world.progression as RunReadState | undefined;
  const input = world.input as { readonly aimYaw: number } | undefined;
  out.x = row?.x ?? run?.playerX ?? 0;
  out.z = row?.z ?? run?.playerZ ?? 0;
  const ground = groundOf(world.stage as { readonly regionId?: string } | undefined);
  // D-672: the player is drawn on the terrain under it (publish-only).
  out.y =
    (row?.y ?? run?.playerY ?? 0) +
    (ground === undefined ? 0 : terrainLiftAt(ground, out.x, out.z));
  out.rotY = row?.rotY ?? input?.aimYaw ?? 0;
}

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
 * which owns both (`R-11.14`, `R-18.4`). `poolGrowthEvents` is the damage queue's
 * doubling count: the damage-instance lane is the only one that grows (`13` §5.3,
 * gate A10); every other pool drops at capacity.
 *
 * **There is no `hotPathAllocs` counter here** (`AGENTS.md` §5): a field that is
 * always `0` would report a constant as though it were a measurement. Gate A9 is
 * asserted at the primitive by the per-surface allocation guards (`13` §6.3),
 * not by a counter on this path.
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
  const queues = (sim.world as { queues?: { damage?: { growthEvents?: number } } }).queues;
  perf.setPoolGrowthEvents(queues?.damage?.growthEvents ?? 0);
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

/**
 * The walkable surface of the stage's region (terrain, platforms and ramps), or `undefined`. The
 * sim's own `groundFor`, so a drawn body stands on the same ground the sim settles loot on.
 */
function groundOf(stage: { readonly regionId?: string } | undefined): GroundSurface | undefined {
  if (stage?.regionId === undefined) return undefined;
  const region = loadRegion(stage.regionId as Parameters<typeof loadRegion>[0]);
  return region === undefined ? undefined : groundFor(region);
}

/** Get or create the per-sim row scratch, reused so `collectRows` allocates nothing. */
function scoutFor(sim: Sim): Scout {
  let scout = SCOUTS.get(sim);
  if (scout === undefined) {
    const made: Scout = {
      rows: [],
      count: 0,
      ground: undefined,
      stores: undefined,
      renderRef: undefined,
      slots: undefined,
      starIndex: -1,
      starX: 0,
      starZ: 0,
      starFound: false,
      introTotal: 0,
      handles: undefined,
      onTransformRow: (index, row) => {
        if (index === made.starIndex) {
          made.starX = row.x ?? 0;
          made.starZ = row.z ?? 0;
          made.starFound = true;
        }
        const ref = made.renderRef?.get?.(index);
        const kind =
          ref?.meshKind ??
          (made.stores === undefined
            ? LANE_FOR_PROJECTILE
            : laneForEntity(made.stores, index, made.slots));
        const slot = nextRow(made);
        slot.slot = index;
        slot.handle = handleAt(made.handles, index);
        slot.x = row.x ?? 0;
        slot.y = row.y ?? 0;
        slot.z = row.z ?? 0;
        // An enemy's simulated height stays on the floor (it never blocks on a platform, `07`
        // §4.4), so it is drawn at the surface under it: a walker crossing a raised platform or
        // ramp is on it, not buried inside it. Publish-only; the hash never sees this value.
        if (made.ground !== undefined) {
          const boss =
            (made.stores?.get("Boss") as { has?(i: number): boolean } | undefined)?.has?.(index) ===
            true;
          if (
            !boss &&
            (made.stores?.get("Enemy") as { has?(i: number): boolean } | undefined)?.has?.(
              index,
            ) === true
          ) {
            slot.y = sampleGroundHeight(made.ground, slot.x, slot.z);
          } else if (
            boss ||
            (made.stores?.get("Player") as { has?(i: number): boolean } | undefined)?.has?.(
              index,
            ) === true
          ) {
            // D-672: a boss or a player keeps its own height (a jump, a platform) and stands on
            // the terrain under it, not inside a hill.
            slot.y += terrainLiftAt(made.ground, slot.x, slot.z);
          }
        }
        slot.rotY = row.rotY ?? 0;
        slot.meshKind = kind;
        slot.tint = ref?.tint ?? 0;
      },
      onProjectile: (projectile, slotIndex) => {
        const slot = nextRow(made);
        slot.slot = PROJECTILE_SLOT_BASE + slotIndex;
        slot.handle = 0;
        slot.x = projectile.position.x;
        slot.y = projectile.position.y;
        slot.z = projectile.position.z;
        slot.rotY = 0;
        // An enemy's shot is drawn as the hostile bolt, a player's as the friendly one; the
        // lane is publish-only and never reaches the hash.
        slot.meshKind =
          projectile.ownerFaction === "enemy" ? LANE_FOR_HOSTILE_PROJECTILE : LANE_FOR_PROJECTILE;
        // The emitting skill's row in the ability table plus one (`0`: none or unknown); the
        // renderer maps it to the skill's colour.
        slot.tint = projectile.abilityId === null ? 0 : abilityRowOf(projectile.abilityId) + 1;
      },
      onOrb: (orb, slotIndex) => {
        const slot = nextRow(made);
        slot.slot = ORB_SLOT_BASE + slotIndex;
        slot.handle = 0;
        slot.x = orb.x;
        slot.y = orb.y;
        slot.z = orb.z;
        slot.rotY = 0;
        slot.meshKind = (orb.healAmount ?? 0) > 0 ? LANE_FOR_HEAL_GLOBE : LANE_FOR_ORB;
        slot.tint = 0;
        slot.value = orb.value;
      },
      onLoot: (pickup) => {
        const slot = nextRow(made);
        slot.slot = LOOT_SLOT_BASE + pickup.index;
        slot.handle = slot.slot;
        slot.x = pickup.x;
        slot.y = pickup.y;
        slot.z = pickup.z;
        slot.rotY = 0;
        slot.meshKind = laneForLoot(pickup.lootKind, pickup.rarity, pickup.amount);
        slot.tint = 0;
        slot.value = pickup.amount;
      },
    };
    growScout(made, DEFAULT_SNAPSHOT_CAPACITY);
    scout = made;
    SCOUTS.set(sim, scout);
  }
  return scout;
}

/**
 * Grow the scout to hold `capacity` rows: a matching array of fresh
 * {@link ScoutRow} destinations. Existing slots and their values are kept; only
 * the newly added tails are allocated.
 */
function growScout(scout: Scout, capacity: number): void {
  for (let i = scout.rows.length; i < capacity; i += 1) {
    scout.rows[i] = {
      slot: 0,
      handle: 0,
      x: 0,
      y: 0,
      z: 0,
      rotY: 0,
      meshKind: 0,
      tint: 0,
      value: 0,
    };
  }
}

/** The next destination row, growing the scout when the block is larger than it. */
function nextRow(scout: Scout): ScoutRow {
  if (scout.count >= scout.rows.length) growScout(scout, scout.rows.length * 2);
  const row = scout.rows[scout.count]!;
  row.value = 0;
  scout.count += 1;
  return row;
}

/**
 * Fill the scout with a **copy** of every published row and return the row count.
 * The block is ascending by slot (`R-2.11`):
 *
 * 1. the player, when it has no `Transform` row of its own (its position is the
 *    run's `progression.playerX/Y/Z`); slot 1 is the lowest a row can have;
 * 2. the `Transform` rows in the order `forEachRow` yields (ascending index):
 *    enemies and bosses;
 * 3. live projectiles, by pool slot;
 * 4. live XP orbs, by orb-pool slot (`R-9.2`);
 * 5. live loot pickups, in drop order (`R-23.12`).
 *
 * Each row carries the lane its kind is drawn with (`mesh-kind-lanes`). The store
 * hands the same scratch object to every `forEachRow` callback and documents that
 * it must not be retained past the callback, so each row's fields are copied into
 * the scout's own preallocated slot (`AGENTS.md` §1: the store contract is
 * correct, the consumer conforms to it). Reuses the scratch rows; the only
 * allocation is when the row count exceeds their capacity.
 */
function collectRows(
  world: Sim["world"],
  transform: TransformReadStore | undefined,
  scout: Scout,
): number {
  scout.count = 0;
  scout.ground = groundOf(world.stage as { readonly regionId?: string } | undefined);
  const stores = scout.stores;

  if (
    stores !== undefined &&
    transform?.get?.(PLAYER_SLOT_INDEX) === undefined &&
    (stores.get("Player") as PlayerReadStore | undefined)?.has?.(PLAYER_SLOT_INDEX) === true
  ) {
    const run = world.progression as RunReadState | undefined;
    const ref = scout.renderRef?.get?.(PLAYER_SLOT_INDEX);
    const row = nextRow(scout);
    row.slot = PLAYER_SLOT_INDEX;
    row.handle = handleAt(scout.handles, PLAYER_SLOT_INDEX);
    row.x = run?.playerX ?? 0;
    row.z = run?.playerZ ?? 0;
    // D-672: the player is drawn on the terrain under it; the sim height stays on the floor.
    row.y =
      (run?.playerY ?? 0) +
      (scout.ground === undefined ? 0 : terrainLiftAt(scout.ground, row.x, row.z));
    row.rotY = (world.input as { readonly aimYaw: number } | undefined)?.aimYaw ?? 0;
    row.meshKind = ref?.meshKind ?? laneForEntity(stores, PLAYER_SLOT_INDEX, scout.slots);
    row.tint = ref?.tint ?? 0;
  }

  transform?.forEachRow?.(scout.onTransformRow);

  (stores?.get("Projectile") as ProjectileReadStore | undefined)?.forEachLive?.(scout.onProjectile);

  (world.progression as RunReadState | undefined)?.orbPool?.pool.forEachLive(scout.onOrb);

  const pickups = (world as { loot?: { readonly pickups: readonly LootPickup[] } }).loot?.pickups;
  if (pickups !== undefined) {
    for (let i = 0; i < pickups.length; i += 1) scout.onLoot(pickups[i]!);
  }
  return scout.count;
}

/** Swap in larger buffers when a batch exceeds capacity (rare; reported by `growthEvents`). */
function grow(state: RenderSnapshotState, count: number): void {
  let capacity = state.capacity;
  while (capacity < count) capacity *= 2;
  for (const buffer of state.buffers) {
    buffer.entities = new Float32Array(capacity * LANES_PER_ENTITY);
    buffer.entityHandles = new Float64Array(capacity);
    buffer.orbValues = new Float32Array(capacity);
    buffer.rows = -1;
    buffer.entitiesView = buffer.entities.subarray(0, 0);
    buffer.handlesView = buffer.entityHandles.subarray(0, 0);
    buffer.valuesView = buffer.orbValues.subarray(0, 0);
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
    const orbValues = new Float32Array(capacity);
    return {
      entities,
      entityHandles,
      orbValues,
      valuesView: orbValues.subarray(0, 0),
      rows: 0,
      entitiesView: entities.subarray(0, 0),
      handlesView: entityHandles.subarray(0, 0),
      telegraphs: new Float32Array(TELEGRAPH_CAP * TELEGRAPH_ROW_FLOATS),
      telegraphKeys: new Array<string>(TELEGRAPH_CAP).fill(""),
      attackRows: new Float32Array(ATTACK_CAP * ATTACK_ROW_FLOATS),
      attackKeys: new Array<string>(ATTACK_CAP).fill(""),
      portal: { x: 0, y: 0, z: 0, chargeTicks: 0, chargeTicksMax: PORTAL_TOTAL_TICKS },
      bossIntro: { handle: NULL_HANDLE, ticksLeft: 0, ticksTotal: 0 },
      bossRows: [],
    };
  };
  const emptySnapshot = (buffer: SnapshotBuffer): RenderSnapshot => ({
    tick: -1,
    alpha: 0,
    entities: buffer.entitiesView,
    entityHandles: buffer.handlesView,
    orbValues: buffer.valuesView,
    player: { handle: NULL_HANDLE, x: 0, y: 0, z: 0, rotY: 0, grounded: true, stunned: false },
    lockOnHandle: null,
    bosses: [],
    regionIndex: 0,
    portal: buffer.portal,
    portalLive: false,
    telegraphs: buffer.telegraphs,
    telegraphCount: 0,
    telegraphKeys: buffer.telegraphKeys,
    attackRows: buffer.attackRows,
    attackKeys: buffer.attackKeys,
    attackCount: 0,
    bossIntro: buffer.bossIntro,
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

/** The entity slot of the live Star Fall telegraph, or `-1` when none is in flight. */
function starTelegraphIndex(round: Sim["world"]["round"] | undefined): number {
  const handle = round?.eventTelegraphHandle ?? null;
  return handle === null ? -1 : idx(handle);
}

/** Append one telegraph row; returns the new row count, or the old one at the cap. */
function pushTelegraph(
  rows: Float32Array,
  keys: string[],
  key: string,
  count: number,
  x: number,
  z: number,
  radius: number,
  startTick: number,
  endTick: number,
): number {
  if (count >= TELEGRAPH_CAP) return count;
  const base = count * TELEGRAPH_ROW_FLOATS;
  keys[count] = key;
  rows[base + 0] = x;
  rows[base + 1] = z;
  rows[base + 2] = radius;
  rows[base + 3] = startTick;
  rows[base + 4] = endTick;
  return count + 1;
}

/** Write one attack row at `count`; returns the new count, or the old one at the cap. */
function pushAttack(
  back: SnapshotBuffer,
  count: number,
  key: string,
  entityRow: number,
  startTick: number,
  endTick: number,
  x: number,
  z: number,
  yaw: number,
  reachM: number,
  shape: number,
): number {
  if (count >= ATTACK_CAP) return count;
  const rows = back.attackRows;
  const at = count * ATTACK_ROW_FLOATS;
  back.attackKeys[count] = key;
  rows[at + ATTACK_ROW.ENTITY_ROW] = entityRow;
  rows[at + ATTACK_ROW.START_TICK] = startTick;
  rows[at + ATTACK_ROW.END_TICK] = endTick;
  rows[at + ATTACK_ROW.X] = x;
  rows[at + ATTACK_ROW.Z] = z;
  rows[at + ATTACK_ROW.YAW] = yaw;
  rows[at + ATTACK_ROW.REACH_M] = reachM;
  rows[at + ATTACK_ROW.SHAPE] = shape;
  return count + 1;
}

/**
 * The attack rows (`R-30.1`): every attack in its wind-up, read from state the sim already
 * holds, written into `back`'s reused block, in the order
 * 1. each bound boss's phase transition or move wind-up, bosses in ascending slot order
 *    (`R-2.11`); a move that raises a `slamZone` hazard publishes a row with no reach (its ground
 *    row draws the shape, this one drives the attacker's tell);
 * 2. enemy wind-ups within `TELEGRAPH_ENEMY_RANGE_M` of the player, in ascending slot order,
 *    at most `TELEGRAPH_ATTACK_ROWS_MAX` rows in all.
 * An enemy faces the player for the whole of its committed wind-up (`R-11.10`), so its row's yaw is
 * NaN: the renderer reads that as the bearing to the player. Nothing here writes sim state or enters the hash.
 */
const skillScratch = createSkillTelegraph();

/**
 * D-685: a boss or an elite in the air of a leap is drawn on its arc. Publish-only: the sim's
 * height stays on the floor and the hash never sees this value.
 */
function liftLeapers(sim: Sim, scout: Scout, count: number): void {
  const world = sim.world;
  const bossStore = world.stores.byName.get("Boss") as BossStore | undefined;
  const bossCount = bossStore?.size ?? 0;
  const enemyStore = world.stores.byName.get("Enemy") as
    { archetypeCodeAt?(index: number): number | undefined } | undefined;
  const records =
    (world as Partial<EnemyAiHost>).enemyAi === undefined ? NO_RECORDS : aiRecordsFor(world);
  for (let i = 0; i < count; i += 1) {
    const row = scout.rows[i]!;
    let lift = 0;
    for (let b = 0; b < bossCount && lift === 0; b += 1) {
      const entry = bossStore!.entryAtRank(b)!;
      if (idx(entry.handle) === row.slot) lift = bossLeapLift(entry.encounter);
    }
    if (lift === 0 && row.slot < records.length) {
      const record = records[row.slot];
      if (record !== undefined && record.behaviourMemory >= 20_000_000) {
        lift = eliteLeapLift(
          record,
          skillCodeAt(sim, row.slot, enemyStore?.archetypeCodeAt?.(row.slot) ?? -1),
        );
      }
    }
    row.y += lift;
  }
}

function fillAttackRows(sim: Sim, scout: Scout, back: SnapshotBuffer, out: RenderSnapshot): void {
  const world = sim.world;
  let count = 0;
  const bossStore = world.stores.byName.get("Boss") as BossStore | undefined;
  const bossCount = bossStore?.size ?? 0;
  const transformStore = world.stores.byName.get("Transform") as TransformReadStore | undefined;
  for (let b = 0; b < bossCount; b += 1) {
    const entry = bossStore!.entryAtRank(b)!;
    const fsm = entry.encounter.fsm;
    const slot = idx(entry.handle);
    let rowIndex = -1;
    for (let r = 0; r < scout.count; r += 1) {
      if (scout.rows[r]!.slot === slot) {
        rowIndex = r;
        break;
      }
    }
    if (rowIndex < 0) continue;
    const row = scout.rows[rowIndex]!;
    if (fsm.state === "PHASE_TRANSITION") {
      const end = world.tick + fsm.stateTicksLeft;
      count = pushAttack(
        back,
        count,
        PHASE_TRANSITION_KEY,
        rowIndex,
        end - BOSS_TRANSITION_TICKS,
        end,
        row.x,
        row.z,
        row.rotY,
        0,
        0,
      );
      continue;
    }
    if (fsm.state !== "ACTIVE" || fsm.movePhase !== "windup" || fsm.currentMoveId === null)
      continue;
    const phase = phaseAt(entry.encounter.def, fsm.phaseIndex);
    if (phase === undefined) continue;
    for (let m = 0; m < phase.moves.length; m += 1) {
      const move = phase.moves[m]!;
      if (move.id !== fsm.currentMoveId) continue;
      const effect = bossMoveEffectFor(move.abilityRef);
      let reach = 0;
      let shape = 0;
      if (effect !== undefined && effect.reachM > 0) {
        // A line carries a width, an arc a half-angle cosine, a circle neither.
        reach = effect.reachM;
        shape = effect.widthM > 0 ? effect.widthM : effect.arcCosHalf;
      } else if (move.summons !== undefined) {
        reach = move.summons.spread;
      }
      const end = world.tick + fsm.moveTicksLeft;
      // The sim never writes a boss row's `rotY`; the strike is aimed along the row's
      // `facingX/Z` (the wind-up aim), so the tell must be drawn along that too, else it
      // always points the same way while the damage lands elsewhere. NaN: toward the player.
      const faced = (transformStore?.get?.(slot) ?? undefined) as
        { readonly facingX?: number; readonly facingZ?: number } | undefined;
      const fx = faced?.facingX ?? 0;
      const fz = faced?.facingZ ?? 0;
      const yaw = fx * fx + fz * fz > 0 ? atan2Of(fx, fz) : Number.NaN;
      // D-685: a leap's circle is drawn where it will land, the point it marked.
      const motion = entry.encounter.motion;
      const marked = effect?.landing === true && motion !== undefined && motion.hasLand;
      count = pushAttack(
        back,
        count,
        move.id,
        rowIndex,
        end - fsm.moveTicksTotal,
        end,
        marked ? motion.landX : row.x,
        marked ? motion.landZ : row.z,
        yaw,
        reach,
        shape,
      );
      break;
    }
  }

  // A world without an AI table (a stub) has no enemy wind-ups.
  const records =
    (world as Partial<EnemyAiHost>).enemyAi === undefined ? NO_RECORDS : aiRecordsFor(world);
  const enemyStore = world.stores.byName.get("Enemy") as
    { archetypeCodeAt?(index: number): number | undefined } | undefined;
  const px = out.player.x;
  const pz = out.player.z;
  const rangeSq = ATTACK_ENEMY_RANGE_M * ATTACK_ENEMY_RANGE_M;
  for (let r = 0; r < scout.count && count < ATTACK_CAP; r += 1) {
    const row = scout.rows[r]!;
    if (row.slot >= records.length) continue;
    const record = records[row.slot];
    if (record === undefined || idx(record.handle) !== row.slot) continue;
    // D-685: an elite winding a skill up draws that skill's telegraph.
    if (record.fuseTicksLeft > 0) {
      const skillCode = skillCodeAt(sim, row.slot, enemyStore?.archetypeCodeAt?.(row.slot) ?? -1);
      if (eliteSkillTelegraph(sim, record, skillCode, row.x, row.z, skillScratch)) {
        const sdx = px - skillScratch.x;
        const sdz = pz - skillScratch.z;
        if (sdx * sdx + sdz * sdz <= rangeSq) {
          count = pushAttack(
            back,
            count,
            skillScratch.key,
            r,
            skillScratch.startTick,
            skillScratch.endTick,
            skillScratch.x,
            skillScratch.z,
            atan2Of(skillScratch.dirX, skillScratch.dirZ),
            skillScratch.reachM,
            skillScratch.shape,
          );
        }
        continue;
      }
    }
    if (record.windupTicksLeft <= 0) continue;
    const dx = px - row.x;
    const dz = pz - row.z;
    if (dx * dx + dz * dz > rangeSq) continue;
    const look =
      ENEMY_ATTACK_LOOKS[baseArchetypeCode(enemyStore?.archetypeCodeAt?.(row.slot) ?? -1)];
    if (look === undefined || look.key === "") continue;
    const end = world.tick + record.windupTicksLeft;
    count = pushAttack(
      back,
      count,
      look.key,
      r,
      end - record.windupTicksTotal,
      end,
      row.x,
      row.z,
      Number.NaN,
      look.reachM,
      0,
    );
  }
  out.attackRows = back.attackRows;
  out.attackKeys = back.attackKeys;
  out.attackCount = count;
}

/** A numeric effect parameter of the active round event, or `0` when it is not a number. */
function eventParam(params: Readonly<Record<string, number | string>>, name: string): number {
  const value = params[name];
  return typeof value === "number" ? value : 0;
}

/**
 * The world's fields of the snapshot (`02` §9.1): every bound boss, the region, the portal,
 * the packed telegraphs and the boss intro, all read from sim state and written into
 * `back`'s reused blocks. Nothing here writes sim state.
 *
 * Telegraph rows, in this order, capped at the zone pool's capacity (`13` §5.5):
 * 1. every bound boss's `slamZone` hazards still in their wind-up (`R-12.8`), bosses in
 *    ascending slot order (`R-2.11`): the end
 *    tick is the current tick plus the wind-up left, the start the end minus the wind-up
 *    the hazard began with;
 * 2. the Star Fall telegraph in flight (`R-19.7`): it lands one `telegraphS` after the
 *    placement, and the next placement is one `intervalS` after it, so the impact tick is
 *    `eventNextStarTick - intervalS + telegraphS`.
 */
/** D-682: the goddess defense view for render, written into one reused object per snapshot. */
/** Bit mask of the lanes open in `round`. */
function defenseLanesMask(round: number, players: number): number {
  let mask = 0;
  for (const lane of roundPlan(round, players).lanes) mask |= 1 << lane;
  return mask;
}
const GODDESS_SANCTUARY_R = GODDESS.sanctuaryRadiusM;

function fillDefenseView(sim: Sim, out: RenderSnapshot): void {
  const d = sim.defense;
  if (d === undefined) {
    out.defense = undefined;
    return;
  }
  const prev = out.defense as
    { -readonly [K in keyof DefenseRenderView]: DefenseRenderView[K] } | undefined;
  const view =
    prev ??
    ({
      x: 0,
      z: 0,
      hpFrac: 1,
      wardFrac: 0,
      phase: 0,
      round: 1,
      boltSeq: 0,
      boltX: 0,
      boltZ: 0,
      pulseSeq: 0,
      starfallSeq: 0,
      hurtSeq: 0,
      domeOn: false,
      tiers: [0, 0, 0, 0],
      sanctuaryR: 6,
      boltRangeM: 0,
      gateR: 50,
      lanesMask: 1,
      marks: new Float32Array(MAX_MARKS * 4),
      markCount: 0,
      watching: -1,
      watchX: 0,
      watchY: 0,
      watchZ: 0,
    } as { -readonly [K in keyof DefenseRenderView]: DefenseRenderView[K] });
  view.x = d.gx;
  view.z = d.gz;
  view.hpFrac = d.goddessMaxHp > 0 ? d.goddessHp / d.goddessMaxHp : 0;
  view.wardFrac = d.wardMax > 0 ? d.ward / d.wardMax : 0;
  view.phase = d.phase === "PREP" ? 0 : d.phase === "ASSAULT" ? 1 : d.phase === "KINDLE" ? 2 : 3;
  view.round = d.round;
  view.boltSeq = d.boltSeq;
  view.boltX = d.boltX;
  view.boltZ = d.boltZ;
  view.pulseSeq = d.pulseSeq;
  view.starfallSeq = d.starfallSeq;
  view.hurtSeq = d.hurtSeq;
  view.domeOn = sim.world.tick < d.domeUntil;
  view.tiers = d.tiers;
  view.sanctuaryR = GODDESS_SANCTUARY_R;
  view.boltRangeM = boltRangeM(d);
  view.gateR = d.gateR;
  view.lanesMask = defenseLanesMask(d.round, d.players);
  view.markCount = fillMarks(d, sim.world.tick, view.marks);
  // D-706: a fallen hero watches the first teammate still up.
  const run = sim.world.progression;
  view.watching = -1;
  if (isPlayerDown(run, 0)) {
    for (let k = 1; k < run.coDown.length; k += 1) {
      if (isPlayerDown(run, k)) continue;
      const mate = run.coPlayers[k - 1]!;
      view.watching = k;
      view.watchX = mate.playerX;
      view.watchY = mate.playerY;
      view.watchZ = mate.playerZ;
      break;
    }
  }
  out.defense = view;
}

function fillWorldFields(sim: Sim, scout: Scout, back: SnapshotBuffer, out: RenderSnapshot): void {
  const world = sim.world;
  const stage = world.stage as Sim["world"]["stage"] | undefined;
  out.regionIndex = stage?.regionIndex ?? 0;
  if (stage !== undefined) out.mapId = requireRegion(stage.regionId).mapId;
  // R-21.14: the active arrow attribute; render glows the basic attack's body in its colour.
  const run = world.progression as Sim["world"]["progression"] | undefined;
  const attribute = run === undefined ? null : activeArrowAttribute(run.appliedCounts);
  // Assigned on every publish, never deleted, so the object keeps one shape.
  out.arrowAttribute = attribute === null ? undefined : attribute.id;

  if (stage?.portalLive === true) {
    const anchor = requireRegion(stage.regionId).portalAnchors[0];
    const portal = back.portal;
    portal.x = anchor?.x ?? 0;
    portal.y = anchor?.y ?? 0;
    portal.z = anchor?.z ?? 0;
    portal.chargeTicks = stage.portalChargeTicks;
    portal.chargeTicksMax = PORTAL_TOTAL_TICKS;
    out.portalLive = true;
  } else {
    out.portalLive = false;
  }

  fillDefenseView(sim, out);

  const rows = back.telegraphs;
  let count = 0;
  const bossStore = world.stores.byName.get("Boss") as BossStore | undefined;
  const bossCount = bossStore?.size ?? 0;
  const bossRows = back.bossRows;
  // A boss row object is allocated only the first time this many bosses are bound at
  // once; the steady state reuses them (`AGENTS.md` §4).
  while (bossRows.length < bossCount) {
    bossRows.push({ handle: NULL_HANDLE, hp: 0, hpMax: 0, phase: 0 });
  }
  const bosses = out.bosses;
  bosses.length = 0;
  let introBoss: BossEntry | undefined;
  for (let b = 0; b < bossCount; b += 1) {
    const entry = bossStore!.entryAtRank(b)!;
    const fsm = entry.encounter.fsm;
    const row = bossRows[b]!;
    row.handle = entry.handle;
    row.hp = fsm.health; // R-7.1
    row.hpMax = fsm.maxHealth; // R-12.11
    row.phase = fsm.phaseIndex; // R-12.3
    bosses.push(row);
    if (introBoss === undefined && fsm.state === "INTRO") introBoss = entry;
    const hazards = entry.encounter.arena.hazards;
    for (let i = 0; i < hazards.length; i += 1) {
      const hazard = hazards[i]!;
      if (hazard.erupted) continue;
      const end = world.tick + hazard.windupTicksLeft;
      const start = end - hazard.windupTicksTotal;
      count = pushTelegraph(
        rows,
        back.telegraphKeys,
        SLAM_ZONE_KEY,
        count,
        hazard.x,
        hazard.z,
        hazard.radiusM,
        start,
        end,
      );
    }
  }
  const round = world.round as Sim["world"]["round"] | undefined;
  if (scout.starFound && round?.eventId != null) {
    const params = roundEventDefById(round.eventId)?.effect.params;
    if (params !== undefined) {
      const windup = secondsToTicks(eventParam(params, "telegraphS"));
      const interval = secondsToTicks(eventParam(params, "intervalS"));
      const end = round.eventNextStarTick - interval + windup;
      const radius = eventParam(params, "impactRadiusM");
      count = pushTelegraph(
        rows,
        back.telegraphKeys,
        STAR_FALL_KEY,
        count,
        scout.starX,
        scout.starZ,
        radius,
        end - windup,
        end,
      );
    }
  }
  out.telegraphs = rows;
  out.telegraphCount = count;
  out.telegraphKeys = back.telegraphKeys;
  fillAttackRows(sim, scout, back, out);

  const intro = back.bossIntro;
  if (introBoss !== undefined) {
    const fsm = introBoss.encounter.fsm;
    intro.handle = introBoss.handle;
    intro.ticksLeft = fsm.stateTicksLeft;
    // The length the FSM started the intro with (`R-4.6`, `R-12.9`): the sim keeps no run config, so
    // it is read off the first published frame of the intro, which lies within a few ticks of
    // its start. A frame at or under half of a whole intro means the halved (reduce-motion) one.
    const whole = introTicksFor(false);
    if (scout.introTotal === 0) {
      scout.introTotal = fsm.stateTicksLeft > whole / 2 ? whole : introTicksFor(true);
    }
    intro.ticksTotal = scout.introTotal;
  } else {
    // The reused clock lives on the snapshot on every frame, so outside INTRO it must read
    // as finished: the FSM leaves INTRO on the tick its counter reaches zero, which would
    // otherwise leave the last INTRO value in place, read as an intro that never ends.
    intro.handle = NULL_HANDLE as EntityHandle;
    intro.ticksLeft = 0;
    scout.introTotal = 0;
  }
}
