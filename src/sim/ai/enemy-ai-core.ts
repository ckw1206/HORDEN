/**
 * `sim/ai/enemy-ai-core` — the `R-11.7` think cadence, the aggro FSM, and the
 * per-enemy AI record the systems share (L2; `15` §5).
 *
 * **Why this file exists.** `06` §3.1 puts the think cadence and the FSM state
 * on the **movement system** (`EnemyAISystem`), while `06` §5 puts attack
 * resolution on `EnemyAttackExecutor`. Both need to agree on three things: when
 * an enemy is allowed to think, what its aggro state is, and where its
 * committed-attack window currently stands. Keeping that shared state and the
 * cadence arithmetic here — rather than in either system — is what stops the two
 * from growing private copies of the same rule (`AGENTS.md` §1).
 *
 * **Intent vs application (BINDING, `06` §3.4 / 06.3.1).** Nothing in this file
 * writes a transform, a velocity or an attack-damage result. It computes *when*
 * to think, *which* aggro state applies, and *stores* the intent a module
 * returned so the movement system can apply it. The application half lives in
 * `enemy-movement-system` and `enemy-attack-executor`.
 *
 * **Determinism (`AGENTS.md` §4, `R-2.11`, `R-16.4`).**
 * - The cadence is `tick % AI_THINK_INTERVAL_TICKS === entityIndex %
 *   AI_THINK_INTERVAL_TICKS` — integer arithmetic on the entity **index**, which
 *   is why `R-11.7` names `entityIndex % AI_THINK_INTERVAL_TICKS` rather than a
 *   random phase. No clock, no unseeded random source (`R-16.1`), no
 *   transcendentals.
 * - The record store is a plain array addressed by entity index, walked
 *   ascending; there is no `Map`/`Set` and no object-key iteration anywhere in
 *   this module's result path.
 * - Every timer here is **tick-counted**, never a millisecond (`09` §8.1:
 *   *"Telegraph timing is tick-counted, never frame time"*).
 */

import type { EntityHandle } from "@/core/ecs";
import { idx } from "@/core/ecs";
import { EPS_NORM, type Vec3 } from "@/core/math";
import { TICKS_PER_SECOND } from "@/core/time";
import type { AggroState, BehaviourIntent, Neighbour } from "./behaviours/behaviour";
import { createUnstickState, type UnstickState } from "./steering";

// ---------------------------------------------------------------------------
// `R-11.7` constants — declared once, cited by ID (`AGENTS.md` §1).
// ---------------------------------------------------------------------------

/**
 * `R-11.7` — an enemy re-evaluates aggro and thinks every
 * `AI_THINK_INTERVAL_TICKS` ticks, **staggered by
 * `entityIndex % AI_THINK_INTERVAL_TICKS`** so think cost spreads across ticks.
 *
 * `06` §4.3 states the payoff explicitly: per-tick think cost becomes
 * ≈`aliveEnemies / AI_THINK_INTERVAL_TICKS` rather than `aliveEnemies`.
 */
export const AI_THINK_INTERVAL_TICKS = 6;

/**
 * `R-11.7` — detection radius, in metres. Inside this an `IDLE` enemy notices
 * the player; detection ignores line of sight in the MVP (open arenas).
 */
export const ENEMY_DETECT_RADIUS_M = 30.0;

/**
 * `R-11.7` — the aggro leash, in metres. Once alerted, aggro persists until the
 * player leaves this radius, at which point the enemy returns to `IDLE` and to
 * its spawn anchor.
 */
export const ENEMY_AGGRO_LEASH_M = 70.0;

/** `R-11.9` — the epsilon added to `attackRange` for the in-range test. */
export const RANGE_EPSILON_M = 0.05;

/**
 * `R-11.10` — how far past `attackRange` a committed melee swing still lands. A target that has
 * stepped further away by the end of the wind-up is missed.
 */
export const ENEMY_MELEE_REACH_GRACE_M = 0.5;

/** One fixed timestep, in seconds (`R-1.1`). */
const DT_S = 1 / TICKS_PER_SECOND;

// ---------------------------------------------------------------------------
// The per-enemy AI record.
// ---------------------------------------------------------------------------

/** A {@link Neighbour} a record owns and a think rewrites in place. */
export interface PooledNeighbour {
  handle: EntityHandle;
  readonly position: Vec3;
}

/**
 * The per-enemy AI state `EnemyAISystem` owns, one record per living enemy
 * (L2). Every field is a plain number, a string from a closed union, or a small
 * value object, so the `R-16.5` fold reads it with no object identity involved —
 * `06` §4.5 requires unstick state to be hashed so a replay reproduces it, and the
 * same reasoning covers every timer here.
 *
 * **How it reaches the hash.** The records live on `World.enemyAi` (`02` §2.2)
 * and fold at `R-16.5` step 2b, one record per occupied slot in ascending slot
 * order, through `ENEMY_AI_RECORD_FOLD` (`sim/hash/record-folds`). That manifest
 * is keyed by this interface, so a field added here is a compile error until it is
 * classified there.
 *
 * `spawnAnchorX`/`spawnAnchorZ` are the `R-11.7` return point: on leash-break the
 * enemy goes back to `IDLE` *and its spawn anchor*, which is why the anchor is
 * stored per enemy rather than recomputed (the spawn director's `R-11.15`
 * placement owns choosing it; this only remembers it).
 */
export interface EnemyAiRecord {
  /** The entity's slot index — the `R-11.7` cadence phase and `R-2.11` order key. */
  readonly index: number;
  /** The entity handle this record belongs to (generation-checked on read). */
  handle: EntityHandle;
  /** The `R-11.7` aggro state. */
  aggro: AggroState;

  /** The spawn anchor, X, in metres (`R-11.7`'s return point, `R-11.15`). */
  spawnAnchorX: number;
  /** The spawn anchor, Z, in metres. */
  spawnAnchorZ: number;

  /**
   * `R-11.6`'s scaled move speed for this enemy, in m/s. Carried on the record
   * because the steering pipeline multiplies a **direction** by it (`06` §4.2's
   * `velTarget = dir × moveSpeed`) and the behaviour module already authored its
   * `desiredVelocity` at this same speed — so the speed must be applied once, by
   * the movement system, from one place.
   */
  moveSpeed: number;

  /**
   * `R-11.6`'s scaled per-hit damage for this enemy, written by the spawn drain
   * (`R-11.18`'s elite multiplier and `D` included). Absent for a record built
   * without the drain, which attacks for its archetype's base `R-11.2` damage.
   */
  damage?: number;

  /**
   * The authored `R-11.2` capsule radius, m — the shape the movement sweep inflates
   * authored boxes by (`06` §4.4). The spawn drain authors it from the archetype
   * record right after attach, beside the scaled damage; a record built without the
   * drain keeps `0`, a point the authored solids barely inflate. Static authored
   * geometry, not run state, so `R-16.5` does not fold it.
   */
  capsuleRadiusM: number;
  /** The authored `R-11.2` capsule height, m. Same authoring and folding story as `capsuleRadiusM`. */
  capsuleHeightM: number;

  /**
   * The think tick's forward-probe verdict (`06` §4.3, `R-11.8`): `true` when the
   * probe at `AVOID_PROBE_M` along the intent direction hit an authored solid.
   * Held here so every apply tick feeds steering its avoidance term; re-probed
   * on the next think tick (`R-11.7` budget). Read across ticks, so `R-16.5`
   * hashes it.
   */
  avoidBlocked: boolean;
  /** The `x` of the avoidance tangent toward the freer side, or `0` when unblocked. */
  avoidX: number;
  /** The `z` of the avoidance tangent, or `0` when unblocked. */
  avoidZ: number;
  /**
   * The side of the blocked direction the current slide commits to (`06` §4.3:
   * "move around it"). Chosen by the side probes at the think tick a fresh
   * block starts, and held while the block lasts — re-deriving it under contact
   * lets the wall tilt alternate the verdict and pins the enemy at the block
   * centre. A boolean so the choice stays comparison-derived (`R-16.6`); read
   * across ticks, so `R-16.5` hashes it.
   */
  avoidLeftSide: boolean;

  /** `06` §4.5's unstick state. Per-entity and hashed, so a replay reproduces it. */
  unstick: UnstickState;

  /**
   * The last tick this record was advanced. `06` §4.5 measures displacement
   * *"over the last `UNSTICK_WINDOW_TICKS` ticks"*, so the window needs a tick
   * origin; storing it here keeps the measurement independent of when the think
   * cadence happened to fire.
   */
  lastTick: number;

  /**
   * Set when `R-11.7`'s leash broke — the enemy was engaged and is now `IDLE`,
   * so it walks back to its spawn anchor. Distinct from merely being `IDLE`,
   * which is every enemy's initial state and must not override its module's
   * intent.
   */
  returningHome: boolean;

  /**
   * Set when `06` §4.5 step 2 released the enemy. Placement belongs to the
   * spawn side (`R-11.15`), so this record only raises the flag; the placement
   * owner drains it — `SpawnSystem` re-sets the entity through `placeSpawn`
   * and clears the flag via the AI's own leaf. The AI never places an enemy
   * itself, and `06` §4.6 prefers anchor placement over relocation for exactly
   * this reason.
   */
  stuckReleasePending: boolean;

  /** The last intent a behaviour module produced; applied by the movement system. */
  intent: BehaviourIntent;

  /**
   * The behaviour module's per-enemy memory (`06` §3.1): one number the module
   * reads as `BehaviourInput.memory` and replaces through
   * `BehaviourIntent.memory`. A module keeps no per-entity state in its instance,
   * so everything that decides its next think is here and hashed. `0` at spawn;
   * each module documents its own encoding.
   */
  behaviourMemory: number;

  /**
   * The neighbours this enemy's own last think found (`R-11.7`), ascending entity index
   * (`R-2.11`). Steering reads them on the ticks between thinks. They belong to the
   * record, not to a module-level buffer, so what an enemy steers against is a function
   * of this world alone and not of whichever enemy or world thought last.
   *
   * Read on every tick until the next think, so `R-16.5` folds them (each
   * neighbour's handle and position). The entries are views into
   * {@link neighbourPool}, so a think rewrites them in place.
   */
  neighbours: Neighbour[];

  /**
   * The neighbour objects this record has ever needed, reused by every think so a
   * think allocates a neighbour only when it sees more than any think before it
   * (`AGENTS.md` §4). Storage only: every live neighbour is folded through
   * {@link neighbours}, so the pool is not hashed.
   */
  readonly neighbourPool: PooledNeighbour[];

  // --- committed-attack window (`06` §5.1 steps 2–4, all tick-counted) ---
  /**
   * Ticks left in the current wind-up. `0` means no wind-up is in flight. While
   * positive the enemy is **committed** (`R-11.10`): movement intent is zeroed
   * for the wind-up's duration (`06` §5.1 step 2).
   */
  windupTicksLeft: number;
  /** Ticks the current wind-up started with, for the telegraph's full-duration emit. */
  windupTicksTotal: number;
  /**
   * Ticks left in the active damage frame. `R-11.11`: stagger **never** cancels
   * an already-active damage frame, so this is the one timer a stagger must not
   * clear.
   */
  activeTicksLeft: number;
  /** Ticks left in the recovery tail (`06` §5.1 step 4). */
  recoveryTicksLeft: number;

  /**
   * Ticks of hit-stagger remaining (`R-11.11`). While positive the enemy cannot
   * move or act; it interrupts a **wind-up** but never an active damage frame.
   */
  staggerTicksLeft: number;

  /** The attack cooldown, in ticks (`R-11.9`). Ticks down while live only. */
  cooldownTicksLeft: number;

  /**
   * Set once the `rush_detonate` fuse has begun (`R-11.10`). A fused enemy is
   * committed and does not re-decide; the executor detonates at zero.
   */
  fuseTicksLeft: number;

  /** Whether this enemy has already emitted its telegraph for the current wind-up. */
  telegraphEmitted: boolean;
}

/** A fresh AI record for an entity spawned at `(x, z)` (`R-11.7`). */
export function createAiRecord(
  handle: EntityHandle,
  x: number,
  z: number,
  moveSpeed = 0,
): EnemyAiRecord {
  return {
    index: idx(handle),
    handle,
    aggro: "IDLE",
    spawnAnchorX: x,
    spawnAnchorZ: z,
    moveSpeed,
    capsuleRadiusM: 0,
    capsuleHeightM: 0,
    avoidBlocked: false,
    avoidX: 0,
    avoidZ: 0,
    avoidLeftSide: true,
    unstick: createUnstickState(0, x, z),
    lastTick: 0,
    returningHome: false,
    stuckReleasePending: false,
    intent: {
      desiredVelocity: { x: 0, y: 0, z: 0 },
      facing: { x: 0, y: 0, z: 1 },
      attack: null,
    },
    behaviourMemory: 0,
    neighbours: [],
    neighbourPool: [],
    windupTicksLeft: 0,
    windupTicksTotal: 0,
    activeTicksLeft: 0,
    recoveryTicksLeft: 0,
    staggerTicksLeft: 0,
    cooldownTicksLeft: 0,
    fuseTicksLeft: 0,
    telegraphEmitted: false,
  };
}

// ---------------------------------------------------------------------------
// `R-11.7` cadence.
// ---------------------------------------------------------------------------

/**
 * `R-11.7` — whether this entity thinks on this tick.
 *
 * The rule: think every `AI_THINK_INTERVAL_TICKS`, **staggered by
 * `entityIndex % AI_THINK_INTERVAL_TICKS`**. The implementation is the direct
 * reading of that sentence — the entity's index chooses a phase, and the tick
 * must match it. Because both operands are non-negative integers the comparison
 * is exact, and two enemies always think on different ticks.
 *
 * **This is the function the `R-11.7` test drives in both directions**: on the
 * phased tick it must return `true`, and on the immediately following tick it
 * must return `false`. Testing only the positive direction cannot detect an
 * implementation that thinks every tick.
 */
export function shouldThinkThisTick(entityIndex: number, tick: number): boolean {
  return tick % AI_THINK_INTERVAL_TICKS === entityIndex % AI_THINK_INTERVAL_TICKS;
}

// ---------------------------------------------------------------------------
// Aggro FSM (`R-11.7`).
// ---------------------------------------------------------------------------

/**
 * `R-11.7`'s aggro transition, as a pure function of the current state and the
 * distance to the player. Returns the next state.
 *
 * The rule: `IDLE → ALERT → CHASE → ATTACK`, with `RANGED_KITE` for the ranged
 * module. **Detection** uses `ENEMY_DETECT_RADIUS_M`; **leash** uses
 * `ENEMY_AGGRO_LEASH_M`, and two radii rather than one is what makes the
 * transition hysteretic — an enemy that has noticed the player keeps coming
 * until the player is far past the detection edge, instead of flickering
 * between `IDLE` and `ALERT` at the boundary.
 *
 * The `RANGED_KITE` state is preserved rather than re-derived here: which
 * *movement* state a ranged enemy wants is its behaviour module's decision
 * (`06` §3.3's `kite_ranged`), and the FSM's job is only to decide whether the
 * enemy is engaged at all. A module's `stateChange` therefore wins for the
 * engaged states; this function owns the `IDLE`/leash boundary.
 *
 * Returns `"IDLE"` when the player is outside the leash, which is the caller's
 * cue to send the enemy back to `spawnAnchor` (`R-11.7`).
 */
export function nextAggroState(
  current: AggroState,
  distanceToPlayer: number,
  playerAlive: boolean,
): AggroState {
  // A dead player ends the engagement: nothing left to chase (`R-1.11`).
  if (!playerAlive) return "IDLE";

  const engaged = current !== "IDLE";

  if (!engaged) {
    return distanceToPlayer <= ENEMY_DETECT_RADIUS_M ? "ALERT" : "IDLE";
  }

  // Already engaged: hold until the leash breaks (`R-11.7`).
  if (distanceToPlayer > ENEMY_AGGRO_LEASH_M) return "IDLE";
  return current;
}

/**
 * Advance the FSM one think tick, applying `R-11.7`'s progression
 * `IDLE → ALERT → CHASE → ATTACK` on top of {@link nextAggroState}.
 *
 * `ALERT` is transient by design: it is the "has noticed, beginning to react"
 * state, so an alerted enemy that is still inside the leash becomes `CHASE` on
 * its next think. From `CHASE` the module's own `stateChange` promotes to
 * `ATTACK` (or `RANGED_KITE`), which is why this function does **not** invent an
 * attack transition of its own — the attack slot belongs to the module
 * (`06` §3.3: *"the first module that returns a non-null `attack` wins the
 * attack slot"*).
 *
 * `moduleStateChange` is the optional transition the module returned; it is
 * honoured only when the enemy is engaged, so a stale module state cannot drag a
 * leashed enemy back into `CHASE` in the same tick the leash broke.
 */
export function advanceAggro(
  current: AggroState,
  distanceToPlayer: number,
  playerAlive: boolean,
  moduleStateChange: AggroState | undefined,
): AggroState {
  const bounded = nextAggroState(current, distanceToPlayer, playerAlive);
  if (bounded === "IDLE") return "IDLE";
  if (bounded === "ALERT") return "CHASE";
  if (moduleStateChange !== undefined) return moduleStateChange;
  return bounded;
}

// ---------------------------------------------------------------------------
// Committed-attack window (`06` §5). Timers only — the executor resolves damage.
// ---------------------------------------------------------------------------

/**
 * Whether the enemy is **committed** and must therefore ignore its movement
 * intent (`06` §5.1 step 2, `R-11.10`): during a wind-up, during the active
 * damage frame, and during the recovery tail. `06` §5.1: *"During windup the
 * enemy is committed — movement intent is zeroed for the windup duration."*
 *
 * A staggered enemy is also stopped: `R-11.11`'s stagger interrupts action. But
 * staggering does **not** end an active frame — see {@link applyStagger}.
 */
export function isCommitted(record: EnemyAiRecord): boolean {
  return (
    record.windupTicksLeft > 0 ||
    record.activeTicksLeft > 0 ||
    record.recoveryTicksLeft > 0 ||
    record.staggerTicksLeft > 0 ||
    record.fuseTicksLeft > 0
  );
}

/**
 * Whether the enemy may begin a new attack this tick (`R-11.9`): it is engaged,
 * not already committed, and its cooldown is ready.
 *
 * `06` §5.1 step 1 states the gate as `distanceToPlayer ≤ attackRange +
 * RANGE_EPSILON_M` **and** cooldown ready **and** state in `CHASE`/`ATTACK`.
 * The distance half is the module's call — it is the module that reads its own
 * `stopRangeM` (`06` §3.3) — so this function owns the state and cooldown half
 * and the module's non-null `attack` request supplies the rest. Both halves are
 * required by the executor, which is what keeps the gate in one place.
 */
export function canStartAttack(record: EnemyAiRecord): boolean {
  if (record.aggro !== "CHASE" && record.aggro !== "RANGED_KITE" && record.aggro !== "ATTACK") {
    return false;
  }
  if (record.cooldownTicksLeft > 0) return false;
  return !isCommitted(record);
}

/**
 * Convert a duration in seconds to ticks, rounded — the single seconds→ticks
 * conversion the M4 AI uses, so a rulebook value authored in seconds
 * (`ENEMY_MELEE_WINDUP_S`, `EXPLOSIVE_FUSE_S`) becomes a tick count once.
 *
 * `09` §8.1 requires telegraph timing to be tick-counted, and `R-11.10` authors
 * both of the values above in seconds; rounding here is what bridges the two
 * without a float ever being compared against a tick counter.
 */
export function secondsToTicks(seconds: number): number {
  return Math.round(seconds * TICKS_PER_SECOND);
}

/**
 * Advance every committed-attack timer by one tick and decrement the attack
 * cooldown (`R-11.9`). Called once per tick per enemy — **not** on the think
 * cadence, because these are real durations: `R-11.10`'s wind-up is 0.35 s of
 * game time, and decrementing it six times slower than the clock would make the
 * telegraph six times too long.
 *
 * `R-11.11` is why the active frame is decremented here rather than cleared:
 * *"Stagger never cancels an already-active damage frame."*
 *
 * Cooldowns tick down only while the run is live (`R-14.3`, `R-5.17`); the
 * caller applies the phase gate, which is the same one `sim/abilities` uses via
 * `runTimerAdvances`.
 */
export function tickAttackTimers(record: EnemyAiRecord): void {
  if (record.windupTicksLeft > 0) record.windupTicksLeft -= 1;
  if (record.activeTicksLeft > 0) record.activeTicksLeft -= 1;
  if (record.recoveryTicksLeft > 0) record.recoveryTicksLeft -= 1;
  if (record.staggerTicksLeft > 0) record.staggerTicksLeft -= 1;
  if (record.fuseTicksLeft > 0) record.fuseTicksLeft -= 1;
  if (record.cooldownTicksLeft > 0) record.cooldownTicksLeft -= 1;
}

/**
 * Begin a wind-up of `windupTicks` (`06` §5.1 step 2, `R-11.10`). The enemy is
 * committed for its duration and the telegraph — when the attack requires one
 * (`06` §5.2) — is emitted for the **whole** window.
 */
export function beginWindup(record: EnemyAiRecord, windupTicks: number): void {
  record.windupTicksLeft = windupTicks;
  record.windupTicksTotal = windupTicks;
  record.telegraphEmitted = false;
  record.aggro = "ATTACK";
}

/**
 * Whether the telegraph still needs emitting for the current wind-up. `06` §5.2
 * requires it be visible for the entire window, so this reports `true` until the
 * caller records the emission — it is a one-shot latch per wind-up, not a
 * per-tick flag.
 */
export function shouldEmitTelegraph(record: EnemyAiRecord, requiresTelegraph: boolean): boolean {
  return requiresTelegraph && record.windupTicksLeft > 0 && !record.telegraphEmitted;
}

// ---------------------------------------------------------------------------
// Shared motion helper.
// ---------------------------------------------------------------------------

/**
 * The `R-11.8` desired direction a record's stored intent carries, as an XZ
 * pair, or zero when the enemy is committed.
 *
 * `06` §5.1 step 2 zeroes movement intent for the wind-up duration, and
 * `R-11.11` stops a staggered enemy; both are **intent** decisions, so they
 * belong before the steering pipeline rather than inside it. The steering module
 * then treats the zero direction as "no contribution", which with a zeroed
 * separation-only sum leaves the enemy in place.
 */
export function motionIntentXZ(record: EnemyAiRecord): { readonly x: number; readonly z: number } {
  return motionIntentXZInto(record, { x: 0, z: 0 });
}

/**
 * {@link motionIntentXZ} written into a caller-owned `out`, for the per-tick
 * enemy walk, which must not allocate (`AGENTS.md` §4). Returns `out`.
 */
export function motionIntentXZInto(
  record: EnemyAiRecord,
  out: { x: number; z: number },
): { readonly x: number; readonly z: number } {
  out.x = 0;
  out.z = 0;
  if (isCommitted(record)) return out;
  const v = record.intent.desiredVelocity;
  // Normalise to a direction: the module authors `desiredVelocity` at the
  // archetype's speed (`06` §3.3), while `R-11.8`'s model takes a *direction*
  // and multiplies by `moveSpeed` itself. Normalising here is what keeps the
  // speed applied exactly once.
  const magnitude = Math.sqrt(v.x * v.x + v.z * v.z);
  if (magnitude < EPS_NORM) return out;
  out.x = v.x / magnitude;
  out.z = v.z / magnitude;
  return out;
}

/**
 * Store a module's intent on the record (`06` §3.4). This is the **only** write
 * path from a behaviour module's output into AI state, and it writes intent —
 * never a transform (`06.3.1`, binding).
 */
export function setIntent(record: EnemyAiRecord, intent: BehaviourIntent): void {
  record.intent = intent;
}

/** Re-exported so callers of this module need not also import `behaviour`. */
export type { AggroState, BehaviourIntent };

/** The fixed timestep, re-exported for the systems that integrate with it. */
export { DT_S };
