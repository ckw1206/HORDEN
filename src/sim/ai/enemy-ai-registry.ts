/**
 * `sim/ai/enemy-ai-registry` — **the AI record table and its attach/detach
 * lifecycle**, split out of `enemy-movement-system` so that `sim/spawn` can reach
 * it without closing an `IR-8` import cycle.
 *
 * **Why this module exists (the boundary fix, not a call-site fix).**
 * The spawn drain must call `attachEnemy` — it is the only
 * path to `createAiRecord`. Written naively, `sim/spawn/spawn-drain` importing
 * `sim/ai/enemy-movement-system` creates a cycle the linter reports as two
 * `no-circular` errors:
 *
 * ```
 * src/sim/ai/enemy-movement-system.ts → src/sim/systems/system-def.ts →
 * src/sim/bootstrap.ts → src/sim/spawn/index.ts → src/sim/spawn/spawn-drain.ts →
 * src/sim/ai/enemy-movement-system.ts
 * ```
 *
 * The `SystemDef`/`Sim` coupling is what closes it: `enemy-movement-system` is a
 * *system* — it declares an order and a phase mask and its `run` takes a `Sim` —
 * while the table it reads is plain per-world state that needs neither.
 *
 * **Where the table lives.** On the world, as `World.enemyAi` (`02` §2.2), built
 * by `bootstrap` with {@link createEnemyAiTable}. A table held off to the side —
 * a per-world `WeakMap` here — would be invisible to the `R-16.5` fold, so two
 * runs could diverge in an enemy's damage, speed or timers while the replay hash
 * compared equal. On the world, `WORLD_FIELD_PLACEMENT.enemyAi` folds it.
 *
 * `enemy-movement-system` **re-exports** the lifecycle functions, so every
 * existing consumer reaches them by the same name.
 *
 * **Determinism (`AGENTS.md` §4).** The arrays are addressed by entity **index**
 * and walked in ascending order (`R-2.11`) — no `Map`/`Set` iteration order is
 * consulted. No clock, no RNG.
 */

import { idx, type EntityHandle } from "@/core/ecs";
import { createAiRecord, type EnemyAiRecord } from "./enemy-ai-core";
import { NO_UNSTICK_TICK } from "./steering";
import type { BehaviourFactory, BehaviourInstance } from "./behaviours/behaviour";

/** Re-exported so a consumer needs one import, not two. */
export type { EnemyAiRecord };

/**
 * The per-world AI table (`02` §2.2's `enemyAi` row): one `EnemyAiRecord` and one
 * behaviour instance per enemy, both addressed by entity **index** so iteration is
 * ascending (`R-2.11`) and no `Map`/`Set` ordering is involved (`AGENTS.md` §4).
 *
 * `records` is gameplay state and folds at `R-16.5` step 2b. `behaviours` holds
 * each enemy's module instance, which carries only spawn-time parameters and
 * output scratch: everything a later think reads is on the record (its `intent`
 * and `behaviourMemory`), so the instances add no input of their own.
 */
export interface EnemyAiTable {
  /** The AI record per slot, or `undefined` for a slot with none. */
  readonly records: (EnemyAiRecord | undefined)[];
  /** The behaviour instance per slot, paired with `records` by index. */
  readonly behaviours: (BehaviourInstance | undefined)[];
}

/** The world shape the table is read from: anything carrying `enemyAi`. */
export interface EnemyAiHost {
  /** `02` §2.2's `enemyAi` row. */
  readonly enemyAi: EnemyAiTable;
}

/** An empty table, built once per world by `bootstrap`. */
export function createEnemyAiTable(): EnemyAiTable {
  return { records: [], behaviours: [] };
}

/** The AI records of `world`, addressed by slot index. */
export function aiRecordsFor(world: EnemyAiHost): (EnemyAiRecord | undefined)[] {
  return world.enemyAi.records;
}

/** The behaviour instances of `world`, paired with {@link aiRecordsFor} by index. */
export function behaviourInstancesFor(world: EnemyAiHost): (BehaviourInstance | undefined)[] {
  return world.enemyAi.behaviours;
}

/**
 * Attach a spawned enemy to the AI (called by the **spawn drain** when an enemy
 * is realised, `R-11.15`'s placement providing the anchor).
 *
 * `factory` is resolved by the **caller** from the behaviour registry keyed on
 * the record's `behaviours[].key` (`06` §3.2, `R-18.16`) — this module never
 * branches on a behaviour kind, so adding a behaviour is a registry line and not
 * an edit here (`10` §7.2).
 *
 * **This is the only path to {@link createAiRecord}.** An enemy the drain
 * realises without it is live and damageable but immobile, and
 * `aiRecordsFor(world).filter(Boolean).length` stays `0` against a non-zero
 * population.
 */
export function attachEnemy(
  world: EnemyAiHost,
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
  world: EnemyAiHost,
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
export function aiRecordFor(world: EnemyAiHost, handle: EntityHandle): EnemyAiRecord | undefined {
  const record = aiRecordsFor(world)[idx(handle)];
  // A recycled slot must not answer for the previous generation (R-16.7).
  if (record === undefined || record.handle !== handle) return undefined;
  return record;
}

/**
 * Reset one record's recovery state after the placement owner has re-set a
 * released enemy (`06` §4.5 step 2): a fresh unstick window at the new
 * position, no nudge in flight, no stale probe verdict — the next think tick
 * re-probes the new surroundings (`R-11.7`) — and the release flag cleared.
 * The record itself survives: it is the same entity, so its `Enemy`/`Health`
 * rows, target state and the `R-11.14` concurrency count are untouched; the
 * mutation stays in place because `R-16.5` folds this object every tick.
 */
export function applyStuckPlacement(
  record: EnemyAiRecord,
  tick: number,
  x: number,
  z: number,
): void {
  record.unstick.windowStartTick = tick;
  record.unstick.windowStartX = x;
  record.unstick.windowStartZ = z;
  record.unstick.nudgeTicksLeft = 0;
  record.unstick.nudgeX = 0;
  record.unstick.nudgeZ = 0;
  record.unstick.stuckSinceTick = NO_UNSTICK_TICK;
  record.avoidBlocked = false;
  record.avoidX = 0;
  record.avoidZ = 0;
  record.stuckReleasePending = false;
}
