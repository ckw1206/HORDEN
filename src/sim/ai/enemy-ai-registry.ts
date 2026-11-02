/**
 * `sim/ai/enemy-ai-registry` — **the AI record registry and its attach/detach
 * lifecycle**, split out of `enemy-movement-system` so that `sim/spawn` can reach
 * it without closing an `IR-8` import cycle.
 *
 * **Why this module exists (the boundary fix, not a call-site fix).**
 * `task-15` Seam 2 requires the spawn drain to call `attachEnemy` — it is the only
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
 * while the registry it also hosts is plain per-world state that needs neither.
 *
 * `AGENTS.md` §3 requires the fix at the boundary: *"If a change forces edits
 * scattered across unrelated modules, the boundary is wrong — fix the boundary,
 * not the call sites."* This is the same remedy `spawn-drain`'s own
 * `SpawnDrainWorld` already applies to the identical problem in the opposite
 * direction (`spawn-drain.ts:87`: *"Why a structural host rather than `Sim`
 * (`AGENTS.md` §3, `10` §5 IR-8)"*), so this is a second instance of an existing
 * pattern rather than a new mechanism.
 *
 * **What moved, and what did not.** The two `WeakMap` registries and the four
 * lifecycle functions ({@link attachEnemy}, {@link detachEnemy},
 * {@link aiRecordFor}, {@link aiRecordsFor}, {@link behaviourInstancesFor}) live
 * here now. `enemy-movement-system` **re-exports** them, so every existing
 * consumer is unchanged and the AI system's public surface is identical — a
 * caller cannot tell the difference, which is what makes this a boundary fix
 * rather than an API break.
 *
 * **Determinism (`AGENTS.md` §4).** Registry arrays are addressed by entity
 * **index** and walked in ascending order (`R-2.11`) — no `Map`/`Set` iteration
 * order is consulted, and both `WeakMap`s are keyed by the world object, never
 * iterated. No clock, no RNG.
 */

import { idx, type EntityHandle } from "@/core/ecs";
import { createAiRecord, type EnemyAiRecord } from "./enemy-ai-core";
import type { BehaviourFactory, BehaviourInstance } from "./behaviours/behaviour";

/** Re-exported so a consumer needs one import, not two. */
export type { EnemyAiRecord };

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
 * Attach a spawned enemy to the AI (called by the **spawn drain** when an enemy
 * is realised, `R-11.15`'s placement providing the anchor).
 *
 * `factory` is resolved by the **caller** from the behaviour registry keyed on
 * the record's `behaviours[].key` (`06` §3.2, `R-18.16`) — this module never
 * branches on a behaviour kind, so adding a behaviour is a registry line and not
 * an edit here (`10` §7.2).
 *
 * **This is the only path to {@link createAiRecord}.** Until `task-15` Seam 2 it
 * had no production caller at all, so every enemy the drain realised was live,
 * damageable and immobile, and `aiRecordsFor(world).filter(Boolean).length`
 * stayed `0` against a non-zero population.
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
