/**
 * `sim/ai/enemy-movement-system` — the registered `EnemyAISystem` (`02` §5.3
 * row 4; `10` §3.2's `sim/systems/enemy-ai-system.ts` row; `15` §5 M4's T4).
 *
 * One `SystemDef` that owns the enemy think cadence (`R-11.7`), the aggro FSM,
 * and the **application** half of the `06` §3.4 split: it reads each enemy's
 * stored behaviour intent, runs it through `steering.ts`'s `R-11.8` pipeline, and
 * writes the resulting transform. Behaviour modules never touch a transform;
 * this system is what does (`06.3.1`, binding).
 *
 * **Order.** `02` §5.3 numbers it 4 — after `PlayerMovementSystem` (3) and before
 * `SpawnSystem` (5), `TargetingSystem` (6) and `AbilitySystem` (7). With
 * `ORDER_GAP = 100` the key is `200`: strictly below `TargetingSystem`'s `600`,
 * as the milestone requires, so the tick's targets are resolved from positions
 * this system has already written. `PlayerMovementSystem` (row 3) does not exist
 * yet, so 200 is currently below every registered system — which is the correct
 * place for it regardless, because the order key is the design's row number and
 * not a function of what happens to be registered today.
 *
 * **Phase.** `02` §5.4's R-14.3 matrix gives the enemy AI `RUN_ACTIVE` only,
 * matching every other gameplay system.
 *
 * **No per-enemy physics (`AGENTS.md` §4, `06` §4.4).** Enemy collision goes
 * through the **spatial hash** and the shared XZ narrow-phase tests in
 * `sim/combat/collision` — never a Rapier body per enemy. `06` §4.4 additionally
 * records that enemies are **not** blocked by the player capsule: they may
 * overlap the player so a swarm cannot body-block the survivor loop. Enemy-vs-
 * enemy contact resolves through separation (`06` §4.1), not hard blocking, so
 * crowds flow instead of jamming.
 *
 * **No pathfinding (`06` §4.6`, `R-11.4`, BINDING).** This system steers,
 * pursues directly and avoids locally. There is no navmesh, no A* and no graph —
 * `15` §5 M4 lists pathfinding as a non-goal, so adding one implements something
 * the milestone forbids.
 *
 * **Hot-path discipline (`AGENTS.md` §4).** The per-tick body walks one array
 * ascending and allocates nothing: the scratch vectors are hoisted out of the
 * loop, the neighbour buffer is created once per system call, and the steering
 * primitives write into the hoisted scratch rather than returning literals. The
 * expensive half — the neighbour query and the behaviour `think` — runs only on
 * the staggered think tick (`R-11.7`, `06` §4.3), so per-tick cost is
 * ≈`aliveEnemies / AI_THINK_INTERVAL_TICKS`, not `aliveEnemies`.
 */

import type { EntityHandle } from "@/core/ecs";
import { idx } from "@/core/ecs";
import type { Vec3 } from "@/core/math";
import { TICKS_PER_SECOND } from "@/core/time";
import type { Sim } from "../bootstrap";
import { createCandidateBuffer } from "../spatial";
import { isActive, type HealthRecord } from "../combat";
import type { BehaviourFactory, BehaviourInput, BehaviourInstance } from "./behaviours/behaviour";
import {
  AI_THINK_INTERVAL_TICKS,
  advanceAggro,
  createAiRecord,
  motionIntentXZ,
  shouldThinkThisTick,
  tickAttackTimers,
  type EnemyAiRecord,
} from "./enemy-ai-core";
import {
  DEFAULT_STEER_WEIGHTS,
  integrateAxis,
  steer,
  stepUnstick,
  unstickVelocity,
  type Neighbour,
  type MutableSteerInput,
} from "./steering";
import { phaseMask, type SystemDef } from "../systems/system-def";

/** One fixed timestep in seconds (`R-1.1`). */
const DT_S = 1 / TICKS_PER_SECOND;

/**
 * The `EnemyAISystem` descriptor (`02` §5.1/§5.3 row 4).
 *
 * Its `run` advances every enemy's timers, performs the staggered think on the
 * tick each enemy's index selects, and applies the resulting intent through
 * `R-11.8`'s steering pipeline.
 */
export const EnemyAISystem: SystemDef = {
  id: "EnemyAISystem",
  order: 200,
  phaseMask: phaseMask("RUN_ACTIVE"), // 02 §5.4: RUN_ACTIVE only
  needsRender: false,
  run(sim: Sim): void {
    runEnemyAi(sim);
  },
};

/**
 * The per-world AI registry: one `EnemyAiRecord` per living enemy, addressed by
 * entity **index** so iteration is ascending (`R-2.11`) and no `Map`/`Set`
 * ordering is involved (`AGENTS.md` §4).
 *
 * Held per world in a `WeakMap` for the same reason `sim/systems/health-system`
 * holds its store that way: the AI record is a parallel array keyed by the
 * entity table's index, and a module global would let two sims in one process
 * interfere (`02` §2.3). Unlike the hashed component stores this is not part of
 * the `R-16.5` fold — `02` §4.4 owns the hashed store set and an AI record is
 * registered there when its store row lands; until then it is the honest
 * "AI bookkeeping exists but is not yet a declared store" state.
 */
const aiRecords = new WeakMap<object, (EnemyAiRecord | undefined)[]>();

/** The AI records for `world`, creating the array on first use. */
export function aiRecordsFor(world: object): (EnemyAiRecord | undefined)[] {
  let records = aiRecords.get(world);
  if (records === undefined) {
    records = [];
    aiRecords.set(world, records);
  }
  return records;
}

/**
 * The behaviour instance attached to an entity, or `undefined`. A parallel array
 * again, so the pairing with `EnemyAiRecord` is by index and never by a map key.
 */
const behaviourInstances = new WeakMap<object, (BehaviourInstance | undefined)[]>();

/** The behaviour instances for `world`, creating the array on first use. */
export function behaviourInstancesFor(world: object): (BehaviourInstance | undefined)[] {
  let instances = behaviourInstances.get(world);
  if (instances === undefined) {
    instances = [];
    behaviourInstances.set(world, instances);
  }
  return instances;
}

/**
 * Attach a spawned enemy to the AI (called by the spawn director when an enemy
 * is created, `R-11.15`'s placement provides the anchor).
 *
 * `factory` is resolved by the **caller** from the behaviour registry keyed on
 * the record's `behaviours[].key` (`06` §3.2, `R-18.16`) — this system never
 * branches on a behaviour kind, so adding a behaviour is a registry line and not
 * an edit here (`10` §7.2).
 */
export function attachEnemy(
  world: object,
  handle: EntityHandle,
  x: number,
  z: number,
  moveSpeed: number,
  factory: BehaviourFactory | undefined,
  spawnCtx: Parameters<BehaviourFactory>[0] | undefined,
): EnemyAiRecord {
  const records = aiRecordsFor(world);
  const record = createAiRecord(handle, x, z, moveSpeed);
  records[idx(handle)] = record;

  const instances = behaviourInstancesFor(world);
  const instance = factory !== undefined && spawnCtx !== undefined ? factory(spawnCtx) : undefined;
  if (instance !== undefined) instance.init(handle);
  instances[idx(handle)] = instance;

  return record;
}

/**
 * Detach an enemy from the AI on despawn or death (`06` §3.1's `exit`). The
 * behaviour instance is told why, so a module holding per-entity state releases
 * it (`AGENTS.md` §4: pool-invariant discipline).
 */
export function detachEnemy(
  world: object,
  handle: EntityHandle,
  reason: "despawn" | "death" | "detonate",
): void {
  const index = idx(handle);
  const instances = behaviourInstancesFor(world);
  const instance = instances[index];
  if (instance !== undefined) {
    instance.exit(handle, reason);
    instances[index] = undefined;
  }
  // The record itself is cleared by slot so a recycled index cannot inherit the
  // previous occupant's aggro state.
  const records = aiRecordsFor(world);
  const record = records[index];
  if (record !== undefined && record.handle === handle) records[index] = undefined;
}

/** The AI record for `handle`, or `undefined` when it has none. */
export function aiRecordFor(world: object, handle: EntityHandle): EnemyAiRecord | undefined {
  const record = aiRecordsFor(world)[idx(handle)];
  // A recycled slot must not answer for the previous generation (R-16.7).
  if (record === undefined || record.handle !== handle) return undefined;
  return record;
}

// ---------------------------------------------------------------------------
// The per-tick body.
// ---------------------------------------------------------------------------

// Hoisted scratch (`AGENTS.md` §4: no allocation on the hot path). These are
// module-level because `steer` writes into them and a per-call allocation would
// be one per enemy per tick. They hold no state across a call.
const scratchSeparation: Vec3 = { x: 0, y: 0, z: 0 };
const scratchNudge: Vec3 = { x: 0, y: 0, z: 0 };
const scratchSteerInput: MutableSteerInput = {
  selfX: 0,
  selfZ: 0,
  moveSpeed: 0,
  desiredX: 0,
  desiredZ: 0,
  neighbours: [],
  blocked: false,
  avoidX: 0,
  avoidZ: 0,
  weights: DEFAULT_STEER_WEIGHTS,
};

/** The neighbours array the think step fills, reused across enemies and ticks. */
const neighbourScratch: Neighbour[] = [];

/**
 * Advance the enemy AI one tick: timers, the staggered think, and the movement
 * application.
 *
 * The three halves are ordered deliberately. Timers tick **every** tick, because
 * `R-11.10`'s wind-up and `R-11.9`'s cooldown are real durations — decrementing
 * them on the think cadence would make a 0.35 s telegraph six times too long.
 * The think runs only on the staggered tick (`R-11.7`). Movement application
 * also runs every tick (`06` §4.3: *"Integration (`moveTowards`, `R-11.8`) runs
 * every tick but is branch-free arithmetic with no neighbour queries"*), so an
 * enemy keeps accelerating toward the intent its last think produced.
 */
function runEnemyAi(sim: Sim): void {
  const world = sim.world;
  const records = aiRecordsFor(world);
  const instances = behaviourInstancesFor(world);
  const transform = transformStoreOf(world);
  const velocity = velocityStoreOf(world);
  if (transform === undefined) return;

  const tick = world.tick;
  const buffer = createCandidateBuffer();
  const health = healthStoreOf(world);

  // The `R-2.10` broad phase this system queries must hold **this tick's**
  // positions. `CollisionSystem` rebuilds it at order 900 — *after* this system
  // at 200 — so without a rebuild here the AI would steer against last tick's
  // neighbour set, which is a stale-state defect rather than a slowdown.
  // `projectile-system` (order 800) rebuilds it for the same reason before its
  // own query; this is the same pattern at the tick's first consumer.
  rebuildSpatialHash(world);

  // Ascending entity index (`R-2.11`). `records` is a sparse array; the walk is
  // by index so a hole is skipped without changing the order of the rest.
  for (let index = 0; index < records.length; index += 1) {
    const record = records[index];
    if (record === undefined) continue;
    // A stale record whose slot was recycled is dropped rather than moved on
    // behalf of a different entity (R-16.7).
    if (idx(record.handle) !== index) continue;

    // R-7.6: a dying or invulnerable entity does not move or act.
    if (health !== undefined && !isEntityActive(health, record.handle, tick)) continue;

    tickAttackTimers(record);

    const row = transform.get(index);
    if (row === undefined) continue;
    const selfX = row["x"] ?? 0;
    const selfZ = row["z"] ?? 0;

    // --- the staggered think (`R-11.7`) ---
    if (shouldThinkThisTick(index, tick)) {
      thinkEnemy(sim, record, instances[index], selfX, selfZ, buffer, neighbourScratch);
    }

    // --- application: `R-11.8`'s pipeline, every tick ---
    applyMovement(record, selfX, selfZ, neighbourScratch, transform, velocity, index);
    record.lastTick = tick;
  }

  // A nudge is a *velocity* contribution, so it is applied inside
  // `applyMovement`; nothing else here mutates state.
  void AI_THINK_INTERVAL_TICKS;
}

/**
 * One enemy's think tick (`R-11.7`): gather neighbours from the spatial hash,
 * build the `06` §3.1 `BehaviourInput`, call the module, and **store the intent**
 * (`06` §3.4 — the module returns intent; nothing here writes a transform).
 *
 * `06` §4.3's budget is what shapes this function: the neighbour query is one
 * `queryRadius` against the shared grid, and it happens here — once per enemy per
 * think tick — rather than per frame.
 */
function thinkEnemy(
  sim: Sim,
  record: EnemyAiRecord,
  instance: BehaviourInstance | undefined,
  selfX: number,
  selfZ: number,
  buffer: ReturnType<typeof createCandidateBuffer>,
  neighbours: Neighbour[],
): void {
  const world = sim.world;
  const playerPos = playerPositionOf(world);
  const dx = playerPos.x - selfX;
  const dz = playerPos.z - selfZ;
  const distance = Math.sqrt(dx * dx + dz * dz);
  const playerAlive = playerHandleOf(world) !== undefined;

  // The aggro FSM (`R-11.7`). The module's `stateChange` is applied on top by
  // `advanceAggro`, which also owns the leash return to IDLE.
  const moduleState = instance === undefined ? undefined : record.intent.stateChange;
  const wasEngaged = record.aggro !== "IDLE";
  record.aggro = advanceAggro(record.aggro, distance, playerAlive, moduleState);
  // `R-11.7`'s leash return: only a transition OUT of engagement sends the enemy
  // home. An enemy that was already IDLE stays under its module's control.
  if (wasEngaged && record.aggro === "IDLE") record.returningHome = true;

  neighbours.length = 0;
  if (instance !== undefined) {
    // `R-2.11`: candidates come back ascending by entity index, and the AI's own
    // separation fold preserves that order, so float accumulation is
    // reproducible.
    world.spatialHash.queryRadius(selfX, selfZ, NEIGHBOUR_QUERY_RADIUS_M, buffer);
    for (let i = 0; i < buffer.length; i += 1) {
      const entry = buffer.entries[i]!;
      // Self is excluded: an entity is never its own neighbour.
      if (entry.handle === record.handle) continue;
      neighbours.push({ handle: entry.handle, position: { x: entry.x, y: 0, z: entry.z } });
    }

    const velocity = velocityStoreOf(world);
    const row = velocity?.get(idx(record.handle));
    const input: BehaviourInput = {
      tick: world.tick,
      selfPos: { x: selfX, y: 0, z: selfZ },
      selfVel: { x: row?.["x"] ?? 0, y: 0, z: row?.["z"] ?? 0 },
      selfFacing: record.intent.facing,
      playerPos,
      playerAlive,
      distanceToPlayer: distance,
      // `06` §3.1: MVP always true unless in an obstacle shadow. There is no
      // obstacle-shadow model at M4, and inventing one would be scope the
      // milestone does not ask for, so this is the honest `true`.
      hasLineOfSight: true,
      attackCooldownRemainingTicks: record.cooldownTicksLeft,
      aggroState: record.aggro,
      neighbours,
    };

    const intent = instance.think(record.handle, input);
    record.intent = intent;
  }

  // The leash return (`R-11.7`): back to IDLE **and the spawn anchor**.
  //
  // This applies only on a *leash break* — a transition out of an engaged state
  // — which `returningHome` records. It must NOT apply to a merely-IDLE enemy:
  // `IDLE` is every enemy's initial state, and overriding the module's intent
  // there would silently discard what the module returned, so an unalerted enemy
  // would never do anything at all. That defect was invisible until a test drove
  // the real system and asserted the transform actually moved.
  //
  // Returning on foot rather than by teleport is deliberate: `06` §4.6 prefers
  // "ring/anchor spawn placement so enemies never start behind walls" over any
  // relocation, and a teleport here would be the despawn/re-spawn path §4.5
  // reserves for a genuinely stuck enemy.
  if (record.returningHome) {
    const homeDx = record.spawnAnchorX - selfX;
    const homeDz = record.spawnAnchorZ - selfZ;
    const homeDist = Math.sqrt(homeDx * homeDx + homeDz * homeDz);
    if (homeDist > ANCHOR_ARRIVE_RADIUS_M) {
      record.intent = {
        desiredVelocity: { x: homeDx / homeDist, y: 0, z: homeDz / homeDist },
        facing: record.intent.facing,
        attack: null,
      };
    } else {
      // Home again: stop returning and stand at the anchor.
      record.returningHome = false;
      record.intent = {
        desiredVelocity: { x: 0, y: 0, z: 0 },
        facing: record.intent.facing,
        attack: null,
      };
    }
  }
}

/**
 * Apply one enemy's stored intent through `R-11.8`'s pipeline and write the
 * resulting transform. This is the **application** half of `06.3.4`.
 *
 * `06` §5.1 step 2 is honoured before steering: a **committed** enemy (wind-up,
 * active frame, recovery, stagger or fuse) contributes no desired direction, so
 * `motionIntentXZ` returns zero. Separation and avoidance still apply, which is
 * what lets a swarm settle around a winding-up enemy instead of stacking on it.
 */
function applyMovement(
  record: EnemyAiRecord,
  selfX: number,
  selfZ: number,
  neighbours: Neighbour[],
  transform: StoreView,
  velocity: StoreView | undefined,
  index: number,
): void {
  const desired = motionIntentXZ(record);

  scratchSteerInput.selfX = selfX;
  scratchSteerInput.selfZ = selfZ;
  scratchSteerInput.moveSpeed = record.moveSpeed;
  scratchSteerInput.desiredX = desired.x;
  scratchSteerInput.desiredZ = desired.z;
  scratchSteerInput.neighbours = neighbours;
  // The world probe (`06` §4.3) is an O(1) raycast the physics layer owns; at
  // M4 there is no world-collider query wired into the AI, so the honest value
  // is "unblocked". Wall-slide still applies to whatever the collision system
  // resolves (`R-3.10`), and the unstick rules below recover a genuine stuck
  // state, so this is a declared limitation rather than a silent one.
  scratchSteerInput.blocked = false;
  scratchSteerInput.avoidX = 0;
  scratchSteerInput.avoidZ = 0;

  const result = steer(scratchSteerInput, scratchSeparation);

  const velRow = velocity?.get(index);
  const currentVX = velRow?.["x"] ?? 0;
  const currentVZ = velRow?.["z"] ?? 0;

  // `R-11.8`'s integrator: accelerate toward the target by at most
  // `ENEMY_ACCEL_MPSS × dt`, every tick, branch-free.
  let nextVX = integrateAxis(currentVX, result.velX, DT_S);
  let nextVZ = integrateAxis(currentVZ, result.velZ, DT_S);

  // `06` §4.5's unstick is measured against the **desired** magnitude: an enemy
  // that was told to move and did not is stuck, while one standing still on
  // purpose is not.
  const desiredMagnitude = Math.sqrt(desired.x * desired.x + desired.z * desired.z);
  const outcome = stepUnstick(
    record.unstick,
    record.lastTick,
    selfX,
    selfZ,
    desiredMagnitude,
    desired.x,
    desired.z,
  );
  if (outcome === "release") {
    // `06` §4.5 step 2: teleport-despawn and re-spawn at a valid ring position
    // (R-11.15) if one exists, else despawn without reward. Placement is the
    // spawn director's (`R-11.15`), so this records the request rather than
    // placing anything itself — the director drains it.
    record.stuckReleasePending = true;
  }

  // `06` §4.5's nudge is a velocity contribution, added after integration so it
  // is not smoothed away by the accelerator.
  unstickVelocity(record.unstick, scratchNudge);
  nextVX += scratchNudge.x;
  nextVZ += scratchNudge.z;

  const row = transform.get(index);
  if (row !== undefined) {
    row["x"] = selfX + nextVX * DT_S;
    row["z"] = selfZ + nextVZ * DT_S;
    // `R-11.7`'s aggro state is mirrored onto the transform row for the
    // renderer's read-only snapshot. This is a *write of state the sim owns*,
    // never a behaviour module writing a transform (06.3.1): the module's
    // output was the intent consumed above.
    row["facingX"] = record.intent.facing.x;
    row["facingZ"] = record.intent.facing.z;
  }

  if (velRow !== undefined) {
    velRow["x"] = nextVX;
    velRow["z"] = nextVZ;
  }
}

// ---------------------------------------------------------------------------
// Store access. Every lookup is defensive because the M4 stores land with their
// own tasks; a world without one is the honest "no such state yet" case rather
// than a crash (`02` §5.3's systems land incrementally).
// ---------------------------------------------------------------------------

/** The minimal SoA view this system needs. */
interface StoreView {
  get(index: number): Record<string, number> | undefined;
  forEachRow(fn: (index: number, row: Record<string, number>) => void): void;
}

function transformStoreOf(world: object): StoreView | undefined {
  return (world as { stores: { byName: ReadonlyMap<string, unknown> } }).stores.byName.get(
    "Transform",
  ) as StoreView | undefined;
}

/**
 * Clear and refill the world's `R-2.10` grid from the `Transform` store,
 * ascending slot index (`R-2.11`).
 *
 * This mirrors `sim/systems/collision-system`'s rebuild. It is reproduced here
 * rather than imported because `sim/ai` sits beside `sim/systems` rather than
 * above it, and `10` §3.1's dependency table gives `sim/ai/steering` exactly
 * `core/math` + `sim/spatial` — so the AI reaches the grid through
 * `sim/spatial`, never through another system's file (`AGENTS.md` §3's
 * downward-only rule). The **logic** is the same three lines; the alternative,
 * an `sim/ai → sim/systems` import, would be an upward edge between peers.
 *
 * `R-7.6`: a dying or invulnerable entity is not inserted, so no neighbour query
 * can find it — the same exclusion `collision-system` applies.
 */
function rebuildSpatialHash(world: object): void {
  const grid = (
    world as { spatialHash: { clear(): void; insert(h: EntityHandle, x: number, z: number): void } }
  ).spatialHash;
  grid.clear();
  const transform = transformStoreOf(world);
  if (transform === undefined) return;
  const health = healthStoreOf(world);
  const nowTick = (world as { tick: number }).tick;
  transform.forEachRow((index, row) => {
    const handle = index as EntityHandle;
    if (health !== undefined && !isEntityActive(health, handle, nowTick)) return;
    grid.insert(handle, row["x"] ?? 0, row["z"] ?? 0);
  });
}

function velocityStoreOf(world: object): StoreView | undefined {
  return (world as { stores: { byName: ReadonlyMap<string, unknown> } }).stores.byName.get(
    "Velocity",
  ) as StoreView | undefined;
}

/** The `Health` store view the activity gate needs (`R-7.6`). */
interface HealthView {
  peek(index: EntityHandle): HealthRecord | undefined;
}

function healthStoreOf(world: object): HealthView | undefined {
  return (world as { stores: { byName: ReadonlyMap<string, unknown> } }).stores.byName.get(
    "Health",
  ) as HealthView | undefined;
}

/**
 * `R-7.6`: an entity is active when it is not in its dying window or
 * invulnerable.
 *
 * This reuses `sim/combat`'s `isActive` rather than re-deriving the predicate. A
 * hand-rolled version here read `dyingUntilTick`'s `NO_TICK = -1` sentinel as
 * "already dying" and filtered out **every live entity** — the system ran, found
 * nothing to move, and silently did nothing. That is the class of off-by-sentinel
 * bug `R-7.6`'s single owner exists to prevent, and it was invisible until a test
 * drove the real system and asserted a transform actually moved.
 */
function isEntityActive(health: HealthView, handle: EntityHandle, tick: number): boolean {
  const record = health.peek(handle);
  // No health record: nothing declares it inactive, so it is active.
  if (record === undefined) return true;
  return isActive(record as never, tick);
}

/** The player's position, or the origin when the world has no player. */
function playerPositionOf(world: object): Vec3 {
  const handle = playerHandleOf(world);
  if (handle === undefined) return { x: 0, y: 0, z: 0 };
  const transform = transformStoreOf(world);
  const row = transform?.get(idx(handle));
  return { x: row?.["x"] ?? 0, y: 0, z: row?.["z"] ?? 0 };
}

/**
 * The player's handle, from the `Player` store's first row. One player in the
 * MVP (`10` §16's S1/S5 seam records that no player lane exists and none is
 * added), so "the first row" is the whole answer and no iteration order decides
 * anything.
 */
function playerHandleOf(world: object): EntityHandle | undefined {
  const store = (world as { stores: { byName: ReadonlyMap<string, unknown> } }).stores.byName.get(
    "Player",
  ) as { forEachRow(fn: (index: number, row: Record<string, number>) => void): void } | undefined;
  if (store === undefined) return undefined;
  let found: EntityHandle | undefined;
  store.forEachRow((index) => {
    if (found === undefined) found = index as EntityHandle;
  });
  return found;
}

/**
 * The neighbour query radius. `06` §4.3 bounds separation to
 * `SEPARATION_RADIUS_M` and notes the radius is under the grid cell so the
 * candidate count stays small; the query uses exactly that radius.
 */
const NEIGHBOUR_QUERY_RADIUS_M = 0.9;

/** The distance at which an idle enemy is considered to be home (`R-11.7`). */
const ANCHOR_ARRIVE_RADIUS_M = 0.5;
