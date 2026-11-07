/**
 * `sim/ai/behaviours/behaviour` — the enemy behaviour-module contract
 * (`06` §3.1, `R-11.3`, L2).
 *
 * A **behaviour module** is how one enemy archetype decides what to do. It is
 * created by a {@link BehaviourFactory} resolved from the record's
 * `behaviours[].key` through `sim/ai/behaviours/registry` — the single dispatch
 * table (`06` §3.2, `R-18.16`). No module outside that registry branches on a
 * behaviour kind, so a new behaviour is a new factory file plus one registry line
 * and never an edit to a system (`06` §3.5, `10` §7.2 step 4–5).
 *
 * The interface is declared here, apart from the registry, so a factory
 * implementation imports the contract without importing the table that imports it
 * (the `IR-8` cycle `sim/abilities/behaviors/behavior` avoids the same way).
 *
 * **06.3.1 — modules compute intent; the movement system applies it.** A module
 * **never** writes a transform, velocity or attack state directly. It returns a
 * {@link BehaviourIntent}; `EnemyMovementSystem` integrates the desired velocity
 * and `EnemyAttackExecutor` resolves the attack request (`06` §3.4). That split
 * is what makes behaviour unit-testable with no render context (charter §2.6).
 *
 * **Determinism** (`AGENTS.md` §4). A module never reads a wall clock and never
 * draws from an unseeded random source: every random draw names the `STREAM_SIM`
 * stream (`R-16.1`). `think` runs on the AI think tick (`AI_THINK_INTERVAL_TICKS`,
 * `R-11.7`), reached from the fixed-timestep update, so it allocates nothing.
 * Neighbour sets arrive in **ascending index order** (`R-2.11`, `R-16.4`) so sum
 * accumulation is reproducible.
 */

import type { Vec3 } from "@/core/math";
import type { AbilityDefId, EntityHandle } from "@/core/ids";
import type { EnemyDef } from "@/content/enemies";
import type { EnemyBehaviourId } from "@/content/keys";

/**
 * The read-only sim access a module receives at spawn (`06` §3.1). It is
 * deliberately opaque — the concrete spatial-hash and entity-store handles are
 * wired by the movement/attack systems — but it fixes the *shape* of the
 * contract so modules and their consumers agree on it.
 *
 * Every member is a **read**. A module that needs to change the world returns an
 * intent instead (`06` §3.1, charter §2.4).
 */
export interface WorldReadApi {
  /** Whether the entity is still alive and present. */
  isAlive(e: EntityHandle): boolean;
  /** The entity's current position. */
  positionOf(e: EntityHandle): Vec3;
  /** The world's current tick, for module-side cadence. */
  readonly tick: number;
}

/**
 * A deterministic random source (`R-16.1`). The concrete implementation is
 * `core/rng`'s `STREAM_SIM`; the contract is narrowed here to the two draws a
 * behaviour needs, so a module cannot reach for an unseeded source.
 */
export interface BehaviourRng {
  /** A uniform draw in `[0, 1)`, reproducible for a given seed and call order. */
  nextFloat(): number;
}

/** The immutable context a factory receives once per spawn (`06` §3.1). */
export interface BehaviourSpawnCtx {
  /** The resolved archetype record the instance was built from. */
  readonly def: EnemyDef;
  /** The authored, schema-validated module parameters (`06` §3.1, §3.3). */
  readonly params: Readonly<Record<string, number | string | boolean>>;
  /** Read-only sim access. */
  readonly world: WorldReadApi;
  /** The seeded `STREAM_SIM` source (`R-16.1`). */
  readonly rng: BehaviourRng;
}

/** One neighbour from the spatial hash, in ascending index order (`R-2.11`). */
export interface Neighbour {
  /** The neighbour's handle. */
  readonly handle: EntityHandle;
  /** The neighbour's current position. */
  readonly position: Vec3;
}

/**
 * The per-think input a module reads (`06` §3.1). It is pure data, computed once
 * per think tick by `EnemyAiSystem`, so a module performs no queries of its own
 * and its output is a function of its input alone.
 */
export interface BehaviourInput {
  /** The current tick. */
  readonly tick: number;
  /** The enemy's own position. */
  readonly selfPos: Vec3;
  /** The enemy's current velocity. */
  readonly selfVel: Vec3;
  /** The enemy's current facing. */
  readonly selfFacing: Vec3;
  /** The player's position. */
  readonly playerPos: Vec3;
  /** Whether the player is alive. */
  readonly playerAlive: boolean;
  /** Distance to the player, precomputed. */
  readonly distanceToPlayer: number;
  /**
   * The enemy's own `health / maxHealth`, in `[0, 1]`; absent reads as full health.
   * Read by `flee_low_hp` (`06` §3.3).
   */
  readonly selfHealthFraction?: number;
  /** Line of sight; MVP always true unless in an obstacle shadow (`06` §3.1). */
  readonly hasLineOfSight: boolean;
  /** Remaining attack cooldown, in ticks (`R-11.9`). */
  readonly attackCooldownRemainingTicks: number;
  /** The current aggro state (`R-11.7`). */
  readonly aggroState: AggroState;
  /** Neighbours within the separation radius, ascending index (`R-2.11`). */
  readonly neighbours: readonly Neighbour[];
  /**
   * The module's per-enemy memory, as its last intent left it (`0` at spawn).
   * It is held on the enemy's AI record and hashed (`R-16.5`), so a module keeps
   * **no** per-entity state of its own: anything a later think depends on (a
   * hysteresis deadline, a commit latch) is read here and written back through
   * {@link BehaviourIntent.memory}.
   */
  readonly memory: number;
}

/** The aggro states of `R-11.7`, plus the ranged module's `RANGED_KITE`. */
export type AggroState = "IDLE" | "ALERT" | "CHASE" | "ATTACK" | "RANGED_KITE";

/** Why an instance is exiting (`06` §3.1). */
export type ExitReason = "despawn" | "death" | "detonate";

/**
 * The per-think **output** of a module (`06` §3.1) — intent only, never a
 * mutation of transform. `desiredVelocity` is a pre-integration target in m/s;
 * `facing` is a unit XZ direction; `attack` is a *request* the executor resolves.
 */
export interface BehaviourIntent {
  /** The target velocity in m/s, before steering integration (`R-11.8`). */
  readonly desiredVelocity: Vec3;
  /** The unit XZ direction to face. */
  readonly facing: Vec3;
  /** An attack request resolved by `EnemyAttackExecutor` (`06` §5), or `null`. */
  readonly attack: AttackRequest | null;
  /** An optional aggro-state transition (`R-11.7`). */
  readonly stateChange?: AggroState;
  /** An optional special-ability activation hook (`06` §3.1). */
  readonly useSpecialAbilityId?: AbilityDefId;
  /**
   * The module's new per-enemy memory ({@link BehaviourInput.memory}); omitted
   * leaves it unchanged. The movement system stores it on the AI record — the
   * module returns it as intent and never writes state itself (`06` §3.4).
   */
  readonly memory?: number;
}

/**
 * An attack request (`06` §3.1): a reference plus an aim direction.
 *
 * `abilityRef` is **optional** because `06` §5.1 resolves a melee request as an
 * instantaneous damage instance read from the archetype record's `stats.damage`
 * (`R-11.10`) — there is no `AbilityDef` behind a melee swipe. It is present for
 * the attack kinds that genuinely resolve an ability: a ranged request names its
 * projectile (`R-5.8`), and a special-ability hook names the ability it fires.
 * Making it required would force a melee module to launder the archetype id into
 * an `AbilityDefId`, which is a lie the type system should not permit.
 */
export interface AttackRequest {
  /** The ability the executor should resolve, when the attack kind has one. */
  readonly abilityRef?: AbilityDefId;
  /** Where to aim, per the module's targeting strategy. */
  readonly aim: Vec3;
}

/**
 * The runtime behaviour of one living enemy (`06` §3.1), owned by
 * `EnemyAiSystem`. One instance per enemy.
 *
 * An instance holds its spawn-time parameters and its output scratch vectors and
 * nothing else: per-entity state that a later think reads lives in the hashed
 * {@link BehaviourInput.memory} slot, never in the instance (`R-16.5`).
 */
export interface BehaviourInstance {
  /** The module key this instance implements (`06` §3.1). */
  readonly kind: EnemyBehaviourId;
  /** Called once when the instance is attached to an entity. */
  init(e: EntityHandle): void;
  /** Called every AI think tick (`R-11.7`) — not every frame. */
  think(e: EntityHandle, input: BehaviourInput): BehaviourIntent;
  /** Called once on despawn, death or detonation. */
  exit(e: EntityHandle, reason: ExitReason): void;
}

/**
 * A behaviour factory, registered once and called per spawn (`06` §3.1). It
 * receives the immutable spawn context and returns a per-entity instance, so a
 * factory owns no cross-instance state.
 */
export type BehaviourFactory = (ctx: BehaviourSpawnCtx) => BehaviourInstance;

/** The intent that means "do nothing this tick", as a named constant. */
export const ZERO_INTENT: BehaviourIntent = Object.freeze({
  desiredVelocity: Object.freeze({ x: 0, y: 0, z: 0 }) as Vec3,
  facing: Object.freeze({ x: 0, y: 0, z: 1 }) as Vec3,
  attack: null,
});
