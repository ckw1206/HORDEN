/**
 * `sim/combat/projectiles` — the projectile record, its pool, the `R-5.8` motion
 * order, the `R-5.9` lifetime/hard cap, the `R-5.10` spread fan and the `R-5.11`
 * collision/pierce bookkeeping (`03-combat.md` §6–§7, `10-modules.md` §3.1's
 * `sim/combat`).
 *
 * **One file, one job.** This module owns projectile lifecycle and the
 * per-projectile hit set. It reads the broad phase through `sim/spatial` (never
 * modifies it) and uses the narrow-phase sphere test `sim/combat/collision`
 * already owns; it never imports `sim/systems`, `render`, `ui` or `three`
 * (`AGENTS.md` §3, `sim` never imports those).
 *
 * **Motion order is normative (`R-5.8`).** Per tick, in this exact order:
 * (1) homing steer, (2) integrate `position += velocity × dt`, (3) resolve
 * collision, (4) decrement `lifetimeTicks` and despawn at zero. Steering
 * **before** integration means a projectile cannot turn and move in the same
 * tick using the post-move position — the order is pinned by a discriminating
 * test (`tests/unit/combat/projectiles.test.ts` asserts both values). Gravity
 * applies only when `ballistic` is true (`GRAVITY_MPSS`, `R-3.5`).
 *
 * **Determinism (`AGENTS.md` §4, R-2.11, R-16.4).**
 * - The hit set is a plain array of packed handles kept **ascending**, iterated
 *   in that order; no `Set`/`Map`/object-key iteration decides a result.
 * - Spread jitter is drawn from `STREAM_COMBAT` in ascending projectile-index
 *   order, so a count-`n` fan consumes exactly `n` draws in a fixed sequence.
 * - Nothing here reads wall-clock time or a non-seeded random source.
 *
 * **No hot-path allocation (`AGENTS.md` §4).** `ProjectilePool.acquire` pops off
 * a reused free-list of preallocated records, and the motion step mutates the
 * record in place. The narrow-phase candidate list is a caller-owned buffer the
 * caller reuses; the step allocates nothing per tick.
 */

import type { AbilityDefId, EntityHandle } from "@/core/ids";
import type { Element } from "@/core/content-enums";
import type { Rng } from "@/core/rng";
import type { Vec3 } from "@/core/math";
import { EPS_NORM, atan2Of, sinCosOf, type SinCos } from "@/core/math";
import { TICKS_PER_SECOND } from "@/core/time";
import type { BehaviorKey } from "@/content/keys";
import { BOUNCE_DAMAGE_FALLOFF, RETURN_CATCH_RADIUS_M } from "@/content/classes";
import { Pool } from "../ecs/pools/pool";
import { COLLISION_LAYER, sphereOverlapsCapsuleXZ, type CapsuleXZ } from "./collision";

/** `R-5.8` — the homing turn rate, in radians per second. */
export const HOMING_TURN_RATE_RAD_PER_S = 3.0;

/** `R-5.9` — the default `lifetimeS` when an ability omits it. */
export const DEFAULT_PROJECTILE_LIFETIME_S = 3.0;

/** `R-5.9` — the hard maximum lifetime; past this a projectile is despawned. */
export const DEFAULT_PROJECTILE_MAX_LIFETIME_S = 8.0;

/** `R-5.10` — the fan angle added per extra projectile, in degrees. */
export const SPREAD_PER_EXTRA_PROJECTILE_DEG = 8;

/** `R-5.10` — the per-projectile jitter bound, in degrees. */
export const SPREAD_JITTER_DEG = 2;

/** `R-3.5` — gravity, m/s², applied to a ballistic projectile each tick. */
export const GRAVITY_MPSS = -22.0;

/**
 * `R-2.7` — the sphere probe radius every projectile uses for its narrow phase.
 */
export const PROJECTILE_PROBE_RADIUS_M = 0.15;

/** `R-11.14` — the live-projectile cap; the pool's capacity is this bound. */
export const MAX_PROJECTILES_ALIVE = 900;

/** Degrees-to-radians, kept local so no transcendental enters a *decision*. */
const DEG_TO_RAD = Math.PI / 180;

/** One fixed timestep in seconds (`R-1.1`, `TICKS_PER_SECOND = 60`). */
const DT_S = 1 / TICKS_PER_SECOND;

/** The projectile lifecycle state (`03` §7). */
export type ProjectileState = "active" | "despawning";

/**
 * The damage packet a projectile carries (`03` §2's construction-only carries,
 * minus the defender fields the pipeline resolves). A hit constructs one
 * `DamageInstance` from these values (`R-6`).
 */
export interface ProjectileDamage {
  /** Step-1 input to the pipeline (`R-6.1`). */
  baseDamage: number;
  /** Exactly one element (`R-6.6`). */
  element: Element;
  /** `R-6.3` eligible-ness; false for a hazard-like deliverer. */
  critEligible: boolean;
  /** `R-7.3`; true for a damage-over-time deliverer. */
  bypassShield: boolean;
}

/**
 * One projectile record (`03` §7's `Projectile`). Field groups trace to `R-5.8`'s
 * required stores (`position`, `velocity`, `lifetimeTicks`, `pierceRemaining`,
 * `homingTarget`, `behaviorKind`) plus the packet and hit set `R-5.11`/`R-18.1`
 * need. `behaviorKind` is a `BehaviorKey` (`content/keys`), never a stringly
 * branch in another module (`AGENTS.md` §3).
 */
export interface Projectile {
  /** Owning entity, for provenance and cap accounting (`R-11.14`). */
  ownerHandle: EntityHandle;
  /** Which faction this projectile damages (`R-2.8`). */
  ownerFaction: "player" | "enemy";
  /** The ability that emitted it; `null` for a test/unknown emitter. */
  abilityId: AbilityDefId | null;
  /** `R-5.8`'s registry key. */
  behaviorKind: BehaviorKey;
  /** World position, metres. Mutated in place by the integrate step. */
  position: Vec3;
  /** World velocity, m/s. Mutated in place by steer/integrate. */
  velocity: Vec3;
  /** `R-2.7`'s probe radius. */
  probeRadius: number;
  /** Ticks left before the soft despawn (`R-5.9`). */
  lifetimeTicks: number;
  /** Ticks lived so far, for the `R-5.9` hard cap. */
  ageTicks: number;
  /** `R-5.11`: unit hits still allowed. Init = the ability's `piercing`. */
  pierceRemaining: number;
  /** `R-5.8`: the entity to steer toward, or `null` for straight/ballistic. */
  homingTarget: EntityHandle | null;
  /** True when gravity applies (`R-5.8`). */
  ballistic: boolean;
  /** `R-5.11`/`R-18.1`: packed handles already damaged, **ascending**. */
  hitHandles: EntityHandle[];
  /** `R-21.6`: bounces still available; `0` for a projectile that never bounces. */
  bounceRemaining: number;
  /** `R-21.6`, `R-21.16`: true once the projectile has bounced. */
  bounced: boolean;
  /** `R-21.7`: where the projectile started, metres on XZ (the `returning` motion's origin). */
  originX: number;
  originZ: number;
  /** `R-21.7`: the distance flown before the turn, metres. */
  returnRangeM: number;
  /** `R-21.7`: true once a `returning` projectile has turned back. */
  turned: boolean;
  /** The damage packet this projectile lands (`R-6`). */
  damage: ProjectileDamage;
  /** Lifecycle state (`03` §7). Not a gameplay input; a pool reset clears it. */
  state: ProjectileState;
}

/**
 * The `R-5.9` hard-cap tick count: a projectile past this many ticks is
 * hard-despawned regardless of its authored `lifetimeS`. Derived from the rule's
 * seconds so the number lives once.
 */
export const HARD_MAX_LIFETIME_TICKS = Math.round(
  DEFAULT_PROJECTILE_MAX_LIFETIME_S * TICKS_PER_SECOND,
);

/** Convert an authored `lifetimeS` into whole ticks (`R-1.1`). */
export function lifetimeSecondsToTicks(seconds: number): number {
  return Math.round(seconds * TICKS_PER_SECOND);
}

/**
 * The projectile factory the `sim/spatial` grid hands back. Builds a
 * fully-defaulted record; the pool calls this at construction, never per tick
 * (`13` §5.4).
 */
export function createProjectile(): Projectile {
  const projectile: Projectile = {
    ownerHandle: 0 as EntityHandle,
    ownerFaction: "player",
    abilityId: null,
    behaviorKind: "straight",
    position: { x: 0, y: 0, z: 0 },
    velocity: { x: 0, y: 0, z: 0 },
    probeRadius: PROJECTILE_PROBE_RADIUS_M,
    lifetimeTicks: 0,
    ageTicks: 0,
    pierceRemaining: 0,
    homingTarget: null,
    ballistic: false,
    hitHandles: [],
    bounceRemaining: 0,
    bounced: false,
    originX: 0,
    originZ: 0,
    returnRangeM: 0,
    turned: false,
    damage: { baseDamage: 0, element: "Physical", critEligible: true, bypassShield: false },
    state: "active",
  };
  resetProjectile(projectile);
  return projectile;
}

/**
 * Assign **every** working field of `projectile` its default (`13` §5.2). The
 * pool calls this on `acquire`, so a recycled slot never leaks a previous life's
 * steering target, hit set or pierce count. Totality is what the round-trip test
 * (`14` §9) asserts; a missing line here is the defect that test catches.
 */
export function resetProjectile(projectile: Projectile): void {
  projectile.ownerHandle = 0 as EntityHandle;
  projectile.ownerFaction = "player";
  projectile.abilityId = null;
  projectile.behaviorKind = "straight";
  projectile.position.x = 0;
  projectile.position.y = 0;
  projectile.position.z = 0;
  projectile.velocity.x = 0;
  projectile.velocity.y = 0;
  projectile.velocity.z = 0;
  projectile.probeRadius = PROJECTILE_PROBE_RADIUS_M;
  projectile.lifetimeTicks = 0;
  projectile.ageTicks = 0;
  projectile.pierceRemaining = 0;
  projectile.homingTarget = null;
  projectile.ballistic = false;
  projectile.hitHandles.length = 0;
  projectile.bounceRemaining = 0;
  projectile.bounced = false;
  projectile.originX = 0;
  projectile.originZ = 0;
  projectile.returnRangeM = 0;
  projectile.turned = false;
  projectile.damage.baseDamage = 0;
  projectile.damage.element = "Physical";
  projectile.damage.critEligible = true;
  projectile.damage.bypassShield = false;
  projectile.state = "active";
}

/**
 * The projectile pool (`R-11.14`, `R-18.17`). Capacity is the hard cap, so the
 * pool can never hand out more live projectiles than `MAX_PROJECTILES_ALIVE`;
 * `acquire` at capacity returns `null` and the caller applies the drop policy.
 */
export class ProjectilePool {
  private readonly pool: Pool<Projectile>;

  constructor(capacity: number = MAX_PROJECTILES_ALIVE) {
    this.pool = new Pool<Projectile>({
      capacity,
      create: createProjectile,
      reset: resetProjectile,
    });
  }

  /** Fixed capacity (`R-11.14`). */
  get capacity(): number {
    return this.pool.capacity;
  }

  /** Live count, the value `R-11.14` compares against the cap. */
  get liveCount(): number {
    return this.pool.liveCount;
  }

  /** Take a reset slot, or `null` at capacity (the drop case). */
  acquire(): Projectile | null {
    return this.pool.acquire();
  }

  /** Return a despawned slot for reuse. */
  release(projectile: Projectile): void {
    this.pool.release(projectile);
  }

  /**
   * Visit every live slot in ascending slot index (R-2.11). Ascending index is
   * the deterministic iteration order the update step relies on; no `Map`/`Set`
   * or key order is consulted (`R-16.4`).
   */
  forEachLive(visitor: (projectile: Projectile, slotIndex: number) => void): void {
    this.pool.forEachLive(visitor);
  }
}

/** The mutable per-tick context a projectile step reads (`R-5.8`, `R-5.11`). */
export interface ProjectileStepContext {
  /**
   * Resolve the capsule-centre of `handle` for a homing steer, or `null` when
   * the target is dead/despawned (`03` §7: a lost target clears homing and
   * continues straight). Supplied by the caller so this module never reaches a
   * component store directly.
   */
  readonly capsuleCentreOf: (handle: EntityHandle) => Vec3 | null;
  /**
   * The units the sphere probe overlaps this tick, in ascending entity-index
   * order (`R-2.11`). Gathered by the caller from `sim/spatial`.
   */
  readonly unitsInProbe: readonly { readonly handle: EntityHandle; readonly capsule: CapsuleXZ }[];
  /** Whether the probe overlaps a `LAYER_WORLD` blocker this tick (`R-5.11`). */
  readonly worldHit: boolean;
  /**
   * The arena rectangle (`R-2.4`): a projectile whose position leaves it hits the boundary wall
   * and despawns as a world hit (`R-5.11`). Absent in a world with no authored region.
   */
  readonly arenaBounds?:
    | {
        readonly minX: number;
        readonly maxX: number;
        readonly minZ: number;
        readonly maxZ: number;
      }
    | undefined;
  /**
   * Whether the sphere probe swept from `(ax, ay, az)` to `(bx, by, bz)` this tick enters a
   * volume that blocks projectiles (`R-5.11`). Absent in a world with no authored region.
   */
  readonly worldBlocks?:
    | ((
        ax: number,
        ay: number,
        az: number,
        bx: number,
        by: number,
        bz: number,
        radiusM: number,
      ) => boolean)
    | undefined;
  /** Queue one damage instance against a unit hit (`R-6`). */
  readonly applyDamage: (projectile: Projectile, target: EntityHandle) => void;
  /**
   * `R-21.6`: the nearest living enemy within `BOUNCE_RANGE_M` of the projectile that is
   * not in its hit set (lowest entity index on ties), or `null`. Absent when the caller
   * supplies no bounce.
   */
  readonly bounceTarget?: (projectile: Projectile) => EntityHandle | null;
  /**
   * `R-21.16`: the factor the projectile's first bounce applies to its base damage on top of
   * `R-21.6`'s falloff, so every later hop carries it too. Absent: 1.
   */
  readonly bounceDamageMult?: (projectile: Projectile) => number;
  /**
   * `R-21.7`: where the projectile's owner is now. The player has no `Transform` row, so the
   * caller reads it from the run's position; absent, `capsuleCentreOf(ownerHandle)` is used.
   */
  readonly ownerCentre?: (projectile: Projectile) => Vec3 | null;
}

/** Why a projectile stopped; the caller decides pool release. */
export type ProjectileDespawn = "lifetime" | "hard-cap" | "world" | "pierce" | "caught" | null;

/**
 * The `R-5.8` per-tick update, in the rule's written order. Returns the despawn
 * reason (`null` when the projectile lives on). This is a **pure step over one
 * record**: it does not iterate the pool, so the caller pins the order and this
 * function stays unit-testable without a world.
 *
 * Order (normative): (1) homing steer, (2) integrate, (3) collide, (4) decrement
 * lifetime. Gravity is added to `velocity.y` during integration and only when
 * `ballistic` (`R-5.8`).
 */
export function stepProjectile(
  projectile: Projectile,
  ctx: ProjectileStepContext,
): ProjectileDespawn {
  // (1) Homing steer — rotate velocity toward the target's capsule-centre by at
  //     most HOMING_TURN_RATE_RAD_PER_S × dt. Done BEFORE integrating, so the
  //     turn uses the pre-move position and the projectile cannot turn and move
  //     in the same tick on the post-move position (R-5.8).
  const caught = MOTIONS[projectile.behaviorKind].steer(projectile, ctx);
  if (caught !== null) return caught;

  // (2) Integrate.
  const fromX = projectile.position.x;
  const fromY = projectile.position.y;
  const fromZ = projectile.position.z;
  if (projectile.ballistic) {
    projectile.velocity.y += GRAVITY_MPSS * DT_S;
  }
  projectile.position.x += projectile.velocity.x * DT_S;
  projectile.position.y += projectile.velocity.y * DT_S;
  projectile.position.z += projectile.velocity.z * DT_S;

  // (3) Resolve collision (R-5.11). World hit despawns; unit hit damages once,
  //     decrements pierce and despawns when it goes negative.
  if (ctx.worldHit) return "world";
  if (
    ctx.worldBlocks !== undefined &&
    ctx.worldBlocks(
      fromX,
      fromY,
      fromZ,
      projectile.position.x,
      projectile.position.y,
      projectile.position.z,
      projectile.probeRadius,
    )
  ) {
    return "world";
  }
  const arena = ctx.arenaBounds;
  if (
    arena !== undefined &&
    (projectile.position.x < arena.minX ||
      projectile.position.x > arena.maxX ||
      projectile.position.z < arena.minZ ||
      projectile.position.z > arena.maxZ)
  ) {
    return "world";
  }
  const pierceReason = resolveUnitHits(projectile, ctx);
  if (pierceReason !== null) return pierceReason;

  // (4) Lifetime. R-5.9's hard cap is checked first and wins over the soft
  //     lifetime: a projectile past DEFAULT_PROJECTILE_MAX_LIFETIME_S is gone
  //     regardless of its authored lifetimeS.
  projectile.ageTicks += 1;
  if (projectile.ageTicks >= HARD_MAX_LIFETIME_TICKS) return "hard-cap";
  projectile.lifetimeTicks -= 1;
  if (projectile.lifetimeTicks <= 0) return "lifetime";
  return null;
}

/** Scratch for `sinCosOf`, written and read inside one call (`R-16.6`'s platform-safe set). */
const trig: SinCos = { sin: 0, cos: 0 };

/**
 * Rotate `projectile.velocity` toward `target` by at most the turn rate × dt
 * (`R-5.8`). A `null` target (lost/dead) clears homing and leaves velocity
 * straight; a degenerate direction also leaves velocity unchanged rather than
 * producing NaN (`R-18.18`, `EPS_NORM`).
 *
 * A target directly behind the heading (the angle's sine at most `EPS_NORM` with
 * the angle past the cap, so antiparallel) has no great circle to slerp along: the heading turns by
 * exactly the `R-5.8` cap about a fixed perpendicular, `(cz, 0, -cx)` normalised, or
 * `+X` for a vertical heading. That keeps the turn within the cap (`R-5.8`) and the
 * velocity finite (`R-18.18`), and it is the same on every run, since the choice reads
 * no float's low bits (`R-16.6`).
 */
function steerToward(projectile: Projectile, target: Vec3 | null): void {
  if (target === null) {
    projectile.homingTarget = null;
    return;
  }
  const toX = target.x - projectile.position.x;
  const toY = target.y - projectile.position.y;
  const toZ = target.z - projectile.position.z;
  const toLen = Math.sqrt(toX * toX + toY * toY + toZ * toZ); // R-16.6: sqrt, not hypot
  const vLen = Math.sqrt(
    projectile.velocity.x * projectile.velocity.x +
      projectile.velocity.y * projectile.velocity.y +
      projectile.velocity.z * projectile.velocity.z,
  ); // R-16.6: sqrt, not hypot
  if (toLen < EPS_NORM || vLen < EPS_NORM) return;
  const desiredX = toX / toLen;
  const desiredY = toY / toLen;
  const desiredZ = toZ / toLen;
  const dot =
    (projectile.velocity.x / vLen) * desiredX +
    (projectile.velocity.y / vLen) * desiredY +
    (projectile.velocity.z / vLen) * desiredZ;
  // Angle from current heading to the desired heading, clamped to [0, π].
  // `R-16.6`: `acos` is forbidden, so the angle is recovered as `atan2(‖a×b‖, a·b)`
  // over the cross/dot pair, through `atan2Of` and `sinCosOf` (the platform-safe
  // set, D-581) rather than `Math.atan2` and `Math.sin`.
  const cx0 = projectile.velocity.x / vLen;
  const cy0 = projectile.velocity.y / vLen;
  const cz0 = projectile.velocity.z / vLen;
  const crX = cy0 * desiredZ - cz0 * desiredY;
  const crY = cz0 * desiredX - cx0 * desiredZ;
  const crZ = cx0 * desiredY - cy0 * desiredX;
  const crLen = Math.sqrt(crX * crX + crY * crY + crZ * crZ);
  const dotClamped = Math.max(-1, Math.min(1, dot));
  const angle = atan2Of(crLen, dotClamped);
  const maxTurn = HOMING_TURN_RATE_RAD_PER_S * DT_S;
  if (angle <= maxTurn || angle < EPS_NORM) {
    projectile.velocity.x = desiredX * vLen;
    projectile.velocity.y = desiredY * vLen;
    projectile.velocity.z = desiredZ * vLen;
    return;
  }
  // Move the unit direction along the great circle from current to desired by
  // the clamped fraction. This is a slerp; no gameplay result depends on a
  // transcendental *key*, only on the resulting direction.
  const t = maxTurn / angle;
  const denom = sinCosOf(angle, trig).sin;
  const cx = projectile.velocity.x / vLen;
  const cy = projectile.velocity.y / vLen;
  const cz = projectile.velocity.z / vLen;
  if (!(denom > EPS_NORM)) {
    turnAboutFixedPerpendicular(projectile, cx, cy, cz, vLen, maxTurn);
    return;
  }
  const s0 = sinCosOf((1 - t) * angle, trig).sin / denom;
  const s1 = sinCosOf(t * angle, trig).sin / denom;
  const nx = s0 * cx + s1 * desiredX;
  const ny = s0 * cy + s1 * desiredY;
  const nz = s0 * cz + s1 * desiredZ;
  const nLen = Math.sqrt(nx * nx + ny * ny + nz * nz); // R-16.6: sqrt, not hypot
  // `!(>=)` rather than `<`, so a NaN length also leaves the velocity unchanged (`R-18.18`).
  if (!(nLen >= EPS_NORM)) return;
  projectile.velocity.x = (nx / nLen) * vLen;
  projectile.velocity.y = (ny / nLen) * vLen;
  projectile.velocity.z = (nz / nLen) * vLen;
}

/**
 * Turn the unit heading `(cx, cy, cz)` by about `turn` radians toward the fixed perpendicular
 * `(cz, 0, -cx)` normalised, or toward `+X` when that has a length below `EPS_NORM`, and write
 * `cos·heading + sin·perpendicular` scaled by `vLen`. The normalised perpendicular is orthogonal
 * to the heading up to rounding; the `+X` fallback is not exactly orthogonal to a heading that is
 * only nearly vertical. The result is not renormalised, so its length is `vLen` only up to those
 * errors and `sinCosOf`'s; it is always finite (`R-18.18`).
 */
function turnAboutFixedPerpendicular(
  projectile: Projectile,
  cx: number,
  cy: number,
  cz: number,
  vLen: number,
  turn: number,
): void {
  const pLen = Math.sqrt(cz * cz + cx * cx); // R-16.6: sqrt, not hypot
  const px = pLen >= EPS_NORM ? cz / pLen : 1;
  const pz = pLen >= EPS_NORM ? -cx / pLen : 0;
  sinCosOf(turn, trig);
  projectile.velocity.x = (trig.cos * cx + trig.sin * px) * vLen;
  projectile.velocity.y = trig.cos * cy * vLen;
  projectile.velocity.z = (trig.cos * cz + trig.sin * pz) * vLen;
}

/**
 * Apply the `R-5.11` unit hits for this tick. A unit whose handle is already in
 * the hit set is skipped (a single projectile instance damages a given unit at
 * most once, `R-18.1`); a new hit applies damage, records the handle ascending,
 * and decrements `pierceRemaining`. Returns `"pierce"` when pierce goes
 * negative (despawn), else `null`.
 *
 * `unitsInProbe` is caller-ordered ascending by handle (`R-2.11`), and the
 * hit-set insertion keeps the array ascending, so iteration never depends on a
 * `Map`/`Set` or insertion order (`R-16.4`).
 */
function resolveUnitHits(projectile: Projectile, ctx: ProjectileStepContext): ProjectileDespawn {
  for (const unit of ctx.unitsInProbe) {
    if (containsHandle(projectile.hitHandles, unit.handle)) continue;
    if (
      !sphereOverlapsCapsuleXZ(
        projectile.position.x,
        projectile.position.z,
        projectile.probeRadius,
        unit.capsule,
      )
    ) {
      continue;
    }
    ctx.applyDamage(projectile, unit.handle);
    insertHandleAscending(projectile.hitHandles, unit.handle);
    if (MOTIONS[projectile.behaviorKind].ignoresPierce) continue;
    projectile.pierceRemaining -= 1;
    if (projectile.pierceRemaining < 0) {
      // `R-21.6`: a projectile that would despawn here bounces on while it can.
      if (tryBounce(projectile, ctx)) return null;
      return "pierce";
    }
  }
  return null;
}

/**
 * `R-21.6` — retarget `projectile` to the nearest unhit enemy within range: turn its
 * velocity toward that enemy's capsule centre at unchanged speed, spend one bounce, scale
 * its base damage by `BOUNCE_DAMAGE_FALLOFF` (and, on the first bounce, by `R-21.16`'s
 * factor) and restart its pierce count. Returns false
 * (the projectile despawns) with no bounce left or no candidate.
 */
function tryBounce(projectile: Projectile, ctx: ProjectileStepContext): boolean {
  if (projectile.bounceRemaining <= 0 || ctx.bounceTarget === undefined) return false;
  const next = ctx.bounceTarget(projectile);
  if (next === null) return false;
  const centre = ctx.capsuleCentreOf(next);
  if (centre === null) return false;
  const toX = centre.x - projectile.position.x;
  const toY = centre.y - projectile.position.y;
  const toZ = centre.z - projectile.position.z;
  const toLen = Math.sqrt(toX * toX + toY * toY + toZ * toZ); // R-16.6: sqrt, not hypot
  const speed = Math.sqrt(
    projectile.velocity.x * projectile.velocity.x +
      projectile.velocity.y * projectile.velocity.y +
      projectile.velocity.z * projectile.velocity.z,
  ); // R-16.6: sqrt, not hypot
  if (toLen < EPS_NORM) return false;
  projectile.velocity.x = (toX / toLen) * speed;
  projectile.velocity.y = (toY / toLen) * speed;
  projectile.velocity.z = (toZ / toLen) * speed;
  projectile.bounceRemaining -= 1;
  projectile.damage.baseDamage *= BOUNCE_DAMAGE_FALLOFF;
  if (!projectile.bounced && ctx.bounceDamageMult !== undefined) {
    projectile.damage.baseDamage *= ctx.bounceDamageMult(projectile);
  }
  projectile.bounced = true;
  projectile.pierceRemaining = 0;
  return true;
}

/**
 * `R-21.7` — the `returning` steer. Until the projectile has flown `returnRangeM` from its
 * origin it goes straight; at that tick it turns, its hit set is cleared once, and every
 * tick after it points at the player's current position at unchanged speed. It is caught
 * (despawns) within `RETURN_CATCH_RADIUS_M` of the player. A missing player keeps the
 * heading. Distances are on the XZ plane and the flight stays level.
 */
function steerReturning(projectile: Projectile, ctx: ProjectileStepContext): ProjectileDespawn {
  if (!projectile.turned) {
    const dx = projectile.position.x - projectile.originX;
    const dz = projectile.position.z - projectile.originZ;
    if (dx * dx + dz * dz < projectile.returnRangeM * projectile.returnRangeM) return null;
    projectile.turned = true;
    projectile.hitHandles.length = 0;
  }
  const player =
    ctx.ownerCentre === undefined
      ? ctx.capsuleCentreOf(projectile.ownerHandle)
      : ctx.ownerCentre(projectile);
  if (player === null) return null;
  const toX = player.x - projectile.position.x;
  const toZ = player.z - projectile.position.z;
  const toLen = Math.sqrt(toX * toX + toZ * toZ); // R-16.6: sqrt, not hypot
  if (toLen <= RETURN_CATCH_RADIUS_M) return "caught";
  const speed = Math.sqrt(
    projectile.velocity.x * projectile.velocity.x +
      projectile.velocity.y * projectile.velocity.y +
      projectile.velocity.z * projectile.velocity.z,
  ); // R-16.6: sqrt, not hypot
  projectile.velocity.x = (toX / toLen) * speed;
  projectile.velocity.y = 0;
  projectile.velocity.z = (toZ / toLen) * speed;
  return null;
}

/** The `R-5.8` homing steer shared by the straight, homing and ballistic keys. */
function steerHoming(projectile: Projectile, ctx: ProjectileStepContext): ProjectileDespawn {
  if (projectile.homingTarget !== null) {
    steerToward(projectile, ctx.capsuleCentreOf(projectile.homingTarget));
  }
  return null;
}

/** What differs between motion keys: the pre-move steer, and whether a unit hit spends pierce. */
interface MotionTraits {
  readonly steer: (projectile: Projectile, ctx: ProjectileStepContext) => ProjectileDespawn;
  readonly ignoresPierce: boolean;
}

/**
 * `R-5.8`'s motion family as a keyed table (`AGENTS.md` §3: no `switch` on a motion key).
 * Total over `BehaviorKey`, so a new key is a compile error until it has a row.
 */
const MOTIONS: Readonly<Record<BehaviorKey, MotionTraits>> = {
  straight: { steer: steerHoming, ignoresPierce: false },
  homing: { steer: steerHoming, ignoresPierce: false },
  ballistic: { steer: steerHoming, ignoresPierce: false },
  returning: { steer: steerReturning, ignoresPierce: true },
};

/** Whether `handles` (ascending) holds `handle`; the bounce search skips such units. */
export function hitSetHas(handles: readonly EntityHandle[], handle: EntityHandle): boolean {
  return containsHandle(handles, handle);
}

/** Whether `handles` (ascending) contains `handle`, by binary search. */
function containsHandle(handles: readonly EntityHandle[], handle: EntityHandle): boolean {
  let lo = 0;
  let hi = handles.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const at = handles[mid]!;
    if (at === handle) return true;
    if (at < handle) lo = mid + 1;
    else hi = mid - 1;
  }
  return false;
}

/** Insert `handle` into the ascending `handles` array, keeping it sorted. */
function insertHandleAscending(handles: EntityHandle[], handle: EntityHandle): void {
  let at = handles.length;
  while (at > 0 && handles[at - 1]! > handle) {
    handles[at] = handles[at - 1]!;
    at -= 1;
  }
  handles[at] = handle;
}

/**
 * Compute the `R-5.10` fan angles for a `projectileCount`-projectile emission,
 * centred on `aimRad`, writing them into `out` in **ascending projectile index**
 * order. Jitter of up to `SPREAD_JITTER_DEG` per projectile is drawn from
 * `stream` (the `STREAM_COMBAT` RNG) in that same ascending order, so a count-`n`
 * fan consumes exactly `n` draws in a fixed sequence (determinism, `AGENTS.md`
 * §4). Returns how many angles were written (== `count` when `count ≤ out.length`).
 *
 * For `count = 5` the outermost projectiles sit at `aim ± 2 × 8° = ±16°`, and
 * every projectile's angle stays within the fan span plus the ±2° jitter bound.
 */
export function emitSpread(aimRad: number, count: number, stream: Rng, out: number[]): number {
  out.length = 0;
  if (count <= 0) return 0;
  const halfSpan = ((count - 1) * SPREAD_PER_EXTRA_PROJECTILE_DEG * DEG_TO_RAD) / 2;
  const step = SPREAD_PER_EXTRA_PROJECTILE_DEG * DEG_TO_RAD;
  const jitterSpan = SPREAD_JITTER_DEG * DEG_TO_RAD;
  for (let index = 0; index < count; index += 1) {
    // Fan offset by ascending index: index 0 is the most-negative angle, the
    // last index the most-positive (03 §7: emission order by ascending index).
    const fan = -halfSpan + index * step;
    // nextFloat ∈ [0, 1) → jitter ∈ [-jitterSpan, +jitterSpan).
    const jitter = (stream.nextFloat() * 2 - 1) * jitterSpan;
    out.push(aimRad + fan + jitter);
  }
  return count;
}

/** `R-2.8`'s layer a projectile of `faction` belongs to (for broad-phase setup). */
export function projectileLayer(owner: "player" | "enemy"): number {
  return owner === "player" ? COLLISION_LAYER.PROJECTILE_PLAYER : COLLISION_LAYER.PROJECTILE_ENEMY;
}
