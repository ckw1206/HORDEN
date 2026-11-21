/**
 * `sim/ai/steering` — the `R-11.8` movement model and the `06` §4.1 steering
 * primitives (L2, `10` §3.1; `15` §5).
 *
 * **What this module is.** `06` §4 opens by fixing the pipeline: *"Enemy movement
 * is exactly the pipeline of `R-11.8`: `normalize(desired + separation +
 * avoidance) × moveSpeed`, integrated with the `moveTowards` accelerator at
 * `ENEMY_ACCEL_MPSS`"*. This file is that pipeline and nothing else — pure
 * functions over value inputs, no `World`, no stores, no entity table. The system
 * that owns integration calls in here; behaviour modules do not (`06` §3.4's
 * intent/application split is binding, and this module is on the **application**
 * side of it).
 *
 * **No pathfinding (`06` §4.6, `R-11.4` — BINDING).** `06.4.1` is explicit: *"No
 * pathfinding in the MVP… any addition requires a rulebook change first."* There
 * is no navmesh, no A*, no flow field, and no graph here, and there must never be
 * one: `15` §5 M4 lists pathfinding as a **non-goal**, so adding it implements
 * something the milestone forbids. `06` §4.6's permitted alternatives are the
 * ones implemented below — (a) ring/anchor spawn placement (`R-11.15`, the spawn
 * director's), (b) wall-slide + avoidance (`R-11.8`, {@link wallSlide} and
 * {@link avoidance}), and (c) the unstick nudge (§4.5, {@link stepUnstick}).
 *
 * **Determinism (`AGENTS.md` §4, `R-16.4`, `R-16.6`).**
 * - No unseeded random source (`R-16.1`), no clock, no `Map`/`Set`/object-key
 *   iteration: every
 *   function is a fold over a caller-supplied ascending-index array (`R-2.11`)
 *   or a scalar computation.
 * - No transcendentals. `R-16.6` leaves `sqrt` in sim (and `sin`/`cos`/`atan2`
 *   only through `core/math`'s platform-safe forms), and the only `sqrt` here is inside {@link normalizeXZ} for a
 *   normalisation length — never a selection key, tie-break or ordering. No
 *   `Array.sort` appears anywhere in this module.
 * - Summation order is the caller's: `06` §4.2 requires the sum to accumulate in
 *   **ascending neighbour index** so float accumulation is reproducible, which is
 *   why {@link separation} folds its input array in order rather than
 *   reordering it.
 *
 * **Hot path (`AGENTS.md` §4: "no allocation").** These functions run on the
 * fixed-timestep path. The primitives that produce a vector therefore write into
 * a **caller-owned scratch `Vec3`** (the `out` parameter) instead of returning a
 * fresh literal; the aggregate {@link steer} still returns one small result
 * object because it is called once per enemy per *think* tick (`R-11.7`'s
 * staggered cadence spreads that cost), and `06` §4.3's budget statement is what
 * bounds it.
 */

import type { Vec3 } from "@/core/math";
import type { Neighbour } from "./behaviours/behaviour";
import { EPS_NORM } from "@/core/math";
import { TICKS_PER_SECOND } from "@/core/time";

// ---------------------------------------------------------------------------
// Rulebook constants. Each is declared ONCE, here, cited by its ID — never
// restated at a use site (`AGENTS.md` §1).
// ---------------------------------------------------------------------------

/**
 * `R-11.8` — separation radius, in metres. Two enemies closer than this repel
 * each other. `06` §4.3 notes it is *under* `SPATIAL_HASH_CELL_M`, which is why
 * the neighbour candidate count stays small (O(k), not O(all enemies)).
 */
export const SEPARATION_RADIUS_M = 0.9;

/**
 * `R-11.8` — separation strength, the multiplier applied inside the repulsion
 * sum. `06` §4.2 records that this strength is *already inside the primitive*, so
 * the combination weight for separation stays at its default and does not
 * multiply it a second time.
 */
export const SEPARATION_STRENGTH = 2.5;

/** `R-11.8` — the forward avoidance probe length, in metres (`06` §4.3). */
export const AVOID_PROBE_M = 1.0;

/** `R-11.8` — enemy acceleration, m/s², used by the `moveTowards` integrator. */
export const ENEMY_ACCEL_MPSS = 24.0;

// ---------------------------------------------------------------------------
// `06` §4.5 unstick rules. `[06-M..Q]` defaults are the design's authored
// values, tagged with their owner, as every non-rulebook number must be.
// ---------------------------------------------------------------------------

/** `[06-M]` — the window over which horizontal displacement is measured. */
export const UNSTICK_WINDOW_TICKS = 30;

/** `[06-N]` — displacement below this over the window means "stuck", metres. */
export const UNSTICK_MIN_DIST_M = 0.1;

/** `[06-O]` — the tangential nudge applied on detecting stuck, m/s. */
export const UNSTICK_NUDGE_MPS = 1.5;

/** `[06-P]` — how long the nudge is applied, in ticks. */
export const UNSTICK_NUDGE_TICKS = 15;

/** `[06-Q]` — still stuck this long after the nudge, in seconds → release. */
export const UNSTICK_TIMEOUT_S = 1.5;

/** `[06-Q]` in ticks — the rulebook authors seconds; ticks are derived once. */
export const UNSTICK_TIMEOUT_TICKS = Math.round(UNSTICK_TIMEOUT_S * TICKS_PER_SECOND);

/**
 * `06` §4.2's default combination weights (`[06-*]`: `desired = 1.0`,
 * `separation = 1.0`, `avoidance = 1.0`). Named so a caller multiplies by a
 * weight rather than carrying a bare literal, and so a behaviour that wants a
 * different blend passes one explicitly.
 */
export const DEFAULT_STEER_WEIGHTS: SteerWeights = Object.freeze({
  desired: 1.0,
  separation: 1.0,
  avoidance: 1.0,
});

/** The per-term multipliers of `06` §4.2's weighted sum. */
export interface SteerWeights {
  /** Weight on the desired-velocity term. */
  readonly desired: number;
  /** Weight on the separation term (`SEPARATION_STRENGTH` is already inside it). */
  readonly separation: number;
  /** Weight on the local-avoidance term. */
  readonly avoidance: number;
}

/**
 * One neighbour as the behaviour contract provides it (`06` §3.1's `Neighbour`,
 * declared once in `behaviours/behaviour.ts` and **re-exported here**, never
 * re-declared). `AGENTS.md` §1: a shared shape has one owner, and a second
 * declaration site is the defect class this milestone has already caught twice
 * (`EnemyTier`, the spawn weights).
 */
export type { Neighbour };

/**
 * The steering inputs for one enemy on one think tick. Every field is a value:
 * the aggregate reads no global and no store, so the same input always produces
 * the same result (the purity the `15` §5 M4 test suite asserts directly).
 */
export interface SteerInput {
  /** Self XZ position, metres. */
  readonly selfX: number;
  /** Self Z position, metres. */
  readonly selfZ: number;
  /** The move speed `R-11.6` scaled for this enemy, m/s. */
  readonly moveSpeed: number;
  /** The desired direction from the behaviour intent, XZ unit-ish (may be zero). */
  readonly desiredX: number;
  /** The desired direction's Z component. */
  readonly desiredZ: number;
  /**
   * Neighbours from the spatial hash, **ascending entity index** (`R-2.11`).
   * The fold order is this array's order, so a caller that violated the ordering
   * would change the float accumulation — which is exactly why `06` §4.2 names
   * the ordering requirement.
   */
  readonly neighbours: readonly Neighbour[];
  /**
   * The blocked-forward flag from {@link avoidance}'s world probe: true when the
   * forward probe hit `LAYER_WORLD`. The tangential escape direction is carried
   * in `avoidX`/`avoidZ`.
   */
  readonly blocked: boolean;
  /** The avoidance tangent X, from {@link avoidance} (zero when unblocked). */
  readonly avoidX: number;
  /** The avoidance tangent Z. */
  readonly avoidZ: number;
  /** The weights to combine with (`06` §4.2). */
  readonly weights: SteerWeights;
}

/**
 * {@link SteerInput} with its fields writable, for the one caller that reuses a
 * single object across the per-tick enemy walk (`AGENTS.md` §4: no hot-path
 * allocation). The public `SteerInput` stays `readonly` so a caller cannot
 * accidentally treat `steer` as mutating its input; this alias exists only so
 * that reuse site can assign into it.
 */
export type MutableSteerInput = {
  -readonly [K in keyof SteerInput]: SteerInput[K];
};

/** The result of {@link steer}: a desired velocity plus the direction it came from. */
export interface SteerResult {
  /** The post-pipeline target velocity, m/s (`R-11.8`'s `dir × moveSpeed`). */
  readonly velX: number;
  /** The target velocity's Z component. */
  readonly velZ: number;
  /** The normalised desired direction before the speed multiply (zero if none). */
  readonly dirX: number;
  /** The desired direction's Z component. */
  readonly dirZ: number;
}

/**
 * {@link SteerResult} with its fields writable: the caller-owned output of
 * {@link steerWithSeparation}, reused across the per-tick enemy walk so the walk
 * allocates nothing (`AGENTS.md` §4).
 */
export type MutableSteerResult = {
  -readonly [K in keyof SteerResult]: SteerResult[K];
};

// ---------------------------------------------------------------------------
// `06` §4.1 steering primitives.
//
// Each writes into `out` and returns it, so a per-tick path reuses one scratch
// vector. The primitives are pure w.r.t. their arguments: they read `out` only
// to overwrite it.
// ---------------------------------------------------------------------------

/**
 * `06` §4.1 `seek(target)` — unit vector toward the target, in XZ:
 * `normalize(target - pos)`. Writes into `out`.
 *
 * Y is never touched: `06` §4.1's table heads every formula "(XZ)", and enemy
 * movement is ground-plane (R-3's gravity/ground-snap belongs to the player
 * capsule, not to an enemy, `06` §4.4).
 */
export function seek(
  selfX: number,
  selfZ: number,
  targetX: number,
  targetZ: number,
  out: Vec3,
): Vec3 {
  return normalizeXZ(targetX - selfX, targetZ - selfZ, out);
}

/**
 * `06` §4.1 `arrive(target, slowRadius)` — scaled seek, decelerating near the
 * target: `seek × clamp(dist / slowRadius, 0, 1)`.
 *
 * Used by `kite_ranged` and `strafe` *"to hold a band without oscillation"*
 * (`06` §4.1); `pursue_melee` uses plain {@link seek} because melee wants to
 * close hard. A `slowRadius` of zero (or less) is treated as "no band" and
 * degrades to a full-speed seek, so the function has no division-by-zero branch
 * and no NaN path.
 */
export function arrive(
  selfX: number,
  selfZ: number,
  targetX: number,
  targetZ: number,
  slowRadius: number,
  out: Vec3,
): Vec3 {
  const dx = targetX - selfX;
  const dz = targetZ - selfZ;
  const dist = Math.sqrt(dx * dx + dz * dz);
  // R-18.18: below EPS_NORM the direction is undefined, so it is zero.
  if (dist < EPS_NORM) {
    out.x = 0;
    out.y = 0;
    out.z = 0;
    return out;
  }
  let scale = 1;
  if (slowRadius > EPS_NORM) {
    scale = dist < slowRadius ? dist / slowRadius : 1;
  }
  out.x = (dx / dist) * scale;
  out.y = 0;
  out.z = (dz / dist) * scale;
  return out;
}

/**
 * `06` §4.1 `flee(target)` — the inverse of {@link seek}: `-seek(target)`.
 * Writes into `out`.
 */
export function flee(
  selfX: number,
  selfZ: number,
  targetX: number,
  targetZ: number,
  out: Vec3,
): Vec3 {
  seek(selfX, selfZ, targetX, targetZ, out);
  out.x = -out.x;
  out.y = -out.y;
  out.z = -out.z;
  return out;
}

/**
 * `06` §4.1 `separation(neighbours)` — the repulsion sum:
 * `Σ normalize(pos - n.pos) × SEPARATION_STRENGTH` for every `n` within
 * `SEPARATION_RADIUS_M` (`R-11.8`). Writes into `out`.
 *
 * **Order.** The fold walks `neighbours` in the order given, which `R-2.11`
 * requires to be ascending entity index — `06` §4.2 states the summation order
 * is what makes float accumulation reproducible, so re-ordering here would break
 * it. A neighbour at (numerically) the same XZ point contributes nothing: its
 * repulsion direction is undefined (`R-18.18`), and treating "exactly coincident"
 * as "no push" keeps the result finite.
 *
 * The distance test uses squared distance against `radius²`, so no `sqrt` enters
 * the *acceptance* decision (`R-16.6`'s "no tie-break, ordering or selection
 * decision may be derived from a transcendental's low bits").
 */
export function separation(
  selfX: number,
  selfZ: number,
  neighbours: readonly Neighbour[],
  out: Vec3,
): Vec3 {
  out.x = 0;
  out.y = 0;
  out.z = 0;

  const r2 = SEPARATION_RADIUS_M * SEPARATION_RADIUS_M;
  for (let i = 0; i < neighbours.length; i += 1) {
    const n = neighbours[i]!;
    const dx = selfX - n.position.x;
    const dz = selfZ - n.position.z;
    const d2 = dx * dx + dz * dz;
    // Strictly-inside test, matching `06` §4.1's "for n within
    // SEPARATION_RADIUS_M". Squared, so no sqrt decides membership.
    if (d2 >= r2 || d2 < EPS_NORM * EPS_NORM) continue;
    // normalize(pos - n.pos) × SEPARATION_STRENGTH, accumulated in order. The
    // divisor is computed once per accepted neighbour; there is no separate
    // distance binding because only the normalised direction is used.
    const invDist = 1 / Math.sqrt(d2);
    out.x += dx * invDist * SEPARATION_STRENGTH;
    out.z += dz * invDist * SEPARATION_STRENGTH;
  }
  return out;
}

/**
 * `06` §4.1 `wallSlide(normal)` — the tangential component after a collision,
 * `d - normal × dot(d, normal)` (`R-3.10`'s shared slide model). Writes into
 * `out`.
 *
 * The design's row is 2-D ("(XZ)"); the normal is taken in XZ too, and the Y
 * component is passed through untouched, so a caller sliding a velocity along a
 * vertical wall keeps its own vertical motion.
 */
export function wallSlide(
  dirX: number,
  dirY: number,
  dirZ: number,
  normalX: number,
  normalZ: number,
  out: Vec3,
): Vec3 {
  const dot = dirX * normalX + dirZ * normalZ;
  out.x = dirX - normalX * dot;
  out.y = dirY;
  out.z = dirZ - normalZ * dot;
  return out;
}

/**
 * `06` §4.1 `wander(facing, jitterRad)` — low-magnitude drift, IDLE only:
 * `rotate(facing, jitter)`.
 *
 * The angle is supplied by the **caller** from `STREAM_SIM` (`06` §4.1's
 * "`STREAM_SIM` angle jitter", `R-16.1`). This function therefore draws nothing
 * itself: the RNG stays owned by the caller that holds the stream, which is what
 * keeps a draw count auditable and a replay reproducible.
 *
 * The rotation is written against precomputed `sin`/`cos` of the *supplied*
 * angle, which a caller takes from `core/math`'s platform-safe `sinCosOf`
 * (`R-16.6`, D-581); the result feeds a *velocity magnitude*, never a selection
 * or ordering key.
 */
export function wander(
  facingX: number,
  facingZ: number,
  cosJitter: number,
  sinJitter: number,
  out: Vec3,
): Vec3 {
  out.x = facingX * cosJitter - facingZ * sinJitter;
  out.y = 0;
  out.z = facingX * sinJitter + facingZ * cosJitter;
  return out;
}

// ---------------------------------------------------------------------------
// `06` §4.3 local avoidance (world probe) and §4.2 combination.
// ---------------------------------------------------------------------------

/**
 * `06` §4.3's **local avoidance**: one forward probe of `AVOID_PROBE_M` at the
 * enemy's radius; if blocked, a tangential component toward the freer side.
 *
 * **The probe result is an input, not a query here.** `06` §4.3 budgets this at
 * *"O(1) per enemy per think tick — one ray/probe against `LAYER_WORLD`"*, and
 * the raycast belongs to the physics/collision layer the caller owns
 * (`DESIGN-CHARTER.md` §6.4: the physics engine serves the player and environment). This
 * function is the direction arithmetic: given that the forward probe hit and
 * which lateral probe was freer, produce the tangent to add.
 *
 * The freer side is a **boolean** (`leftFree`) rather than a signed magnitude,
 * so the choice is comparison-derived and no float low-bits decide it (`R-16.6`).
 * With neither side free, the tangent is the perpendicular of the blocked
 * direction — the minimal escape, and the state §4.5's unstick exists to recover
 * from.
 */
export function avoidance(
  dirX: number,
  dirZ: number,
  leftFree: boolean,
  rightFree: boolean,
  out: Vec3,
): Vec3 {
  // The left/right perpendiculars of the blocked direction in XZ. Chosen by the
  // probe booleans, never by a transcendental-derived comparison.
  const leftX = -dirZ;
  const leftZ = dirX;
  const rightX = dirZ;
  const rightZ = -dirX;

  if (leftFree && !rightFree) {
    out.x = leftX;
    out.y = 0;
    out.z = leftZ;
    return out;
  }
  if (rightFree && !leftFree) {
    out.x = rightX;
    out.y = 0;
    out.z = rightZ;
    return out;
  }
  if (leftFree && rightFree) return normalizeXZ(leftX, leftZ, out);
  return normalizeXZ(leftX, leftZ, out);
}

/**
 * `R-11.8` + `06` §4.2 — **the movement model**: the normalised weighted sum of
 * the desired, separation and avoidance terms, scaled by `moveSpeed`.
 *
 * This is the normative pipeline, quoted from `06` §4.2:
 *
 * ```text
 * steer     = Σ_i w_i × v_i
 * dir       = steer.magnitude < EPS_NORM ? zero : normalize(steer)   // R-18.18
 * velTarget = dir × moveSpeed
 * ```
 *
 * **Separation is computed here, not passed in**, because the term is defined
 * over the neighbour set and `06` §4.2 fixes the accumulation order — computing
 * it inside keeps the `R-2.11` ordering guarantee in one place rather than
 * trusting every caller to fold in the same sequence. The `avoidance` term is
 * likewise derived from the `blocked`/`leftFree`/`rightFree` inputs.
 *
 * `06` §4.2's note is honoured literally: the separation **weight** multiplies
 * the primitive's output, which already carries `SEPARATION_STRENGTH` — the two
 * are not the same number and neither is applied twice.
 *
 * Returns a fresh small result object, so it is the form for a caller that steers
 * once; the per-tick walk computes {@link separation} into its own scratch and
 * calls {@link steerWithSeparation} with a caller-owned result.
 */
export function steer(input: SteerInput, scratch: Vec3): SteerResult {
  // Term 2: separation over the ascending-index neighbour array (`R-2.11`).
  separation(input.selfX, input.selfZ, input.neighbours, scratch);
  return steerWithSeparation(input, scratch.x, scratch.z, {
    velX: 0,
    velZ: 0,
    dirX: 0,
    dirZ: 0,
  });
}

/**
 * `06` §4.2's combination with the separation term already computed:
 * `steer = desired × w.desired + (sepX, sepZ) × w.separation (+ avoidance)`,
 * normalised and scaled by `moveSpeed`. Writes into `out` and returns it.
 *
 * `06` §4.3 puts the neighbour query on the **think tick** (`R-11.7`); the
 * movement system keeps each enemy's last-think neighbours on its own AI record
 * and sums separation over them on every tick, so it splits the two halves to
 * write both into its per-sim scratch. `input.neighbours` is not read: the
 * separation arrives as `sepX`/`sepZ`.
 *
 * The arithmetic is {@link steer}'s, term for term and in the same order, so the
 * two forms produce bit-identical results for the same separation.
 */
export function steerWithSeparation(
  input: SteerInput,
  sepX: number,
  sepZ: number,
  out: MutableSteerResult,
): SteerResult {
  const w = input.weights;

  // Term 1: the behaviour intent's desired direction, already unit-ish.
  let sx = input.desiredX * w.desired;
  let sz = input.desiredZ * w.desired;

  // Term 2: separation, computed over the ascending-index neighbour set (`R-2.11`).
  sx += sepX * w.separation;
  sz += sepZ * w.separation;

  // Term 3: local avoidance, present only when the forward probe was blocked.
  if (input.blocked) {
    sx += input.avoidX * w.avoidance;
    sz += input.avoidZ * w.avoidance;
  }

  // R-18.18's guard: a sub-epsilon sum is zero, not a NaN direction.
  const magnitude = Math.sqrt(sx * sx + sz * sz);
  if (magnitude < EPS_NORM) {
    out.velX = 0;
    out.velZ = 0;
    out.dirX = 0;
    out.dirZ = 0;
    return out;
  }
  const dirX = sx / magnitude;
  const dirZ = sz / magnitude;
  out.velX = dirX * input.moveSpeed;
  out.velZ = dirZ * input.moveSpeed;
  out.dirX = dirX;
  out.dirZ = dirZ;
  return out;
}

/**
 * `R-11.8`'s integrator: accelerate `current` toward `target` by at most
 * `ENEMY_ACCEL_MPSS × dt`, per axis, using `core/math`'s `moveTowards`.
 *
 * `06` §4.3 draws the line this function sits on: *"Integration (`moveTowards`,
 * `R-11.8`) runs every tick but is branch-free arithmetic with no neighbour
 * queries."* So this is the only steering function a per-tick path calls, and it
 * takes no neighbours and allocates nothing.
 */
export function integrateAxis(current: number, target: number, dtS: number): number {
  const maxDelta = ENEMY_ACCEL_MPSS * dtS;
  const delta = target - current;
  if (delta > 0) return current + Math.min(delta, maxDelta);
  if (delta < 0) return current - Math.min(-delta, maxDelta);
  return target;
}

// ---------------------------------------------------------------------------
// `06` §4.5 unstick.
// ---------------------------------------------------------------------------

/**
 * The per-entity unstick state (`06` §4.5). *"Unstick state is per-entity and
 * hashed, so a replay reproduces it"* — every field is a plain number so the
 * `R-16.5` fold can read it with no object identity involved.
 *
 * It is a **value**, not a class: the movement system holds one per enemy in its
 * own store and passes it in and out, which keeps this module free of the entity
 * table.
 */
export interface UnstickState {
  /** Tick the current displacement window opened. */
  windowStartTick: number;
  /** Position when the window opened, X. */
  windowStartX: number;
  /** Position when the window opened, Z. */
  windowStartZ: number;
  /** Ticks of nudge remaining (`UNSTICK_NUDGE_TICKS`). */
  nudgeTicksLeft: number;
  /** The nudge direction, X (unit). */
  nudgeX: number;
  /** The nudge direction, Z (unit). */
  nudgeZ: number;
  /** Tick at which "stuck" was first detected, or `NO_UNSTICK_TICK`. */
  stuckSinceTick: number;
}

/** Sentinel for "not currently stuck" — `-1` is not a valid tick (`R-1.1`). */
export const NO_UNSTICK_TICK = -1;

/** A fresh, not-stuck unstick state for an entity spawned at `(x, z)`. */
export function createUnstickState(tick: number, x: number, z: number): UnstickState {
  return {
    windowStartTick: tick,
    windowStartX: x,
    windowStartZ: z,
    nudgeTicksLeft: 0,
    nudgeX: 0,
    nudgeZ: 0,
    stuckSinceTick: NO_UNSTICK_TICK,
  };
}

/** What {@link stepUnstick} decided this tick. */
export type UnstickOutcome =
  /** Moving normally; no recovery active. */
  | "moving"
  /** A nudge is being applied (`06` §4.5 step 1). */
  | "nudging"
  /** Stuck past `UNSTICK_TIMEOUT_S`; the caller must place or despawn it (§4.5 step 2). */
  | "release";

/**
 * `06` §4.5's unstick rules, advanced one tick. Mutates `state` in place and
 * returns the outcome, so the caller owns the entity and this owns only the
 * arithmetic.
 *
 * The rule as written: an enemy is **stuck** when its horizontal displacement
 * over the last `UNSTICK_WINDOW_TICKS` is below `UNSTICK_MIN_DIST_M` **while its
 * desired velocity magnitude exceeds `EPS_NORM`**. Both halves are checked — an
 * enemy standing still because it was told to is not stuck, and treating it as
 * stuck would nudge a deliberately idle enemy.
 *
 * On detection: a tangential nudge of `UNSTICK_NUDGE_MPS` for
 * `UNSTICK_NUDGE_TICKS` in *"the direction of the freer avoidance side"*, which
 * the caller supplies as the unit `nudgeX`/`nudgeZ` from {@link avoidance}. If
 * still stuck after `UNSTICK_TIMEOUT_TICKS`, the outcome is `"release"` and the
 * caller does §4.5 step 2 (teleport-respawn at a valid ring position per
 * `R-11.15`, else despawn without reward). **This function does not place
 * anything**: placement needs the arena, and `R-11.15` is the spawn director's.
 *
 * `dtS` is accepted for signature symmetry with the integrator but the window is
 * **tick-counted** (`09` §8.1: *"Telegraph timing is tick-counted, never frame
 * time"* — the same rule applies to every other timer in the AI).
 */
export function stepUnstick(
  state: UnstickState,
  tick: number,
  x: number,
  z: number,
  desiredMagnitude: number,
  nudgeX: number,
  nudgeZ: number,
): UnstickOutcome {
  const elapsed = tick - state.windowStartTick;

  // A nudge in flight is reported while it lasts; it is not interrupted by a
  // further stuck detection, so one recovery attempt completes before the next.
  if (state.nudgeTicksLeft > 0) {
    state.nudgeTicksLeft -= 1;
    if (state.nudgeTicksLeft === 0) {
      // The nudge finished: reopen the window so the next measurement is fresh.
      state.windowStartTick = tick;
      state.windowStartX = x;
      state.windowStartZ = z;
    }
    return "nudging";
  }

  // The window has not closed yet: nothing to measure.
  if (elapsed < UNSTICK_WINDOW_TICKS) return "moving";

  const dx = x - state.windowStartX;
  const dz = z - state.windowStartZ;
  const moved = Math.sqrt(dx * dx + dz * dz);
  const wantsToMove = desiredMagnitude > EPS_NORM;

  if (moved < UNSTICK_MIN_DIST_M && wantsToMove) {
    // Stuck. First detection starts the timeout clock; otherwise check it.
    if (state.stuckSinceTick === NO_UNSTICK_TICK) {
      state.stuckSinceTick = tick;
    } else if (tick - state.stuckSinceTick >= UNSTICK_TIMEOUT_TICKS) {
      // §4.5 step 2 — the caller places or despawns. State is left "stuck" so a
      // caller that ignores the outcome cannot silently resume as healthy.
      return "release";
    }

    // §4.5 step 1 — begin the tangential nudge in the freer direction.
    state.nudgeTicksLeft = UNSTICK_NUDGE_TICKS;
    state.nudgeX = nudgeX;
    state.nudgeZ = nudgeZ;
    // Reopen the window so the nudge's effect is measured on its own.
    state.windowStartTick = tick;
    state.windowStartX = x;
    state.windowStartZ = z;
    return "nudging";
  }

  // Moving again: clear the stuck clock and reopen the window.
  state.stuckSinceTick = NO_UNSTICK_TICK;
  state.windowStartTick = tick;
  state.windowStartX = x;
  state.windowStartZ = z;
  return "moving";
}

/**
 * The nudge velocity {@link stepUnstick} decided, or zero when none is active.
 * Kept separate from the state walk so the movement system can add it without
 * re-reading the flags.
 */
export function unstickVelocity(state: UnstickState, out: Vec3): Vec3 {
  if (state.nudgeTicksLeft <= 0) {
    out.x = 0;
    out.y = 0;
    out.z = 0;
    return out;
  }
  out.x = state.nudgeX * UNSTICK_NUDGE_MPS;
  out.y = 0;
  out.z = state.nudgeZ * UNSTICK_NUDGE_MPS;
  return out;
}

// ---------------------------------------------------------------------------
// Local helper.
// ---------------------------------------------------------------------------

/**
 * Normalise an XZ vector into `out`, zeroing below `R-18.18`'s `EPS_NORM`.
 * Y is set to zero — this module is XZ-only (`06` §4.1's "(XZ)" column head),
 * and leaving a caller's stale Y in a direction vector is how a vertical
 * component leaks into ground movement.
 */
function normalizeXZ(x: number, z: number, out: Vec3): Vec3 {
  const magnitude = Math.sqrt(x * x + z * z);
  if (magnitude < EPS_NORM) {
    out.x = 0;
    out.y = 0;
    out.z = 0;
    return out;
  }
  out.x = x / magnitude;
  out.y = 0;
  out.z = z / magnitude;
  return out;
}
