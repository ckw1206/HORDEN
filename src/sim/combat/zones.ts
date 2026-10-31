/**
 * `sim/combat/zones` — the persistent-zone record and its pool (`03-combat.md`
 * §8, `10-modules.md` §3.3's `sim/combat/zones` row, `R-5.13`; task 25).
 *
 * A zone is an entity that **re-applies on a cadence** (unlike an instantaneous
 * AoE, resolved within the tick it triggers). Zones are **not projectiles**: the
 * per-projectile hit set and the at-most-once rule (`R-18.1`) do **not** apply —
 * a zone may damage the same unit on every tick by design (`R-5.13`, `03` §8).
 * Zones apply no pierce (`R-5.13`).
 *
 * **Membership and ordering.** `members` holds the current intersecting handles
 * **ascending by entity index** (`R-2.11`), recomputed each tick from the grid;
 * the previous set is diffed to emit enter/exit (`03` §8). The pool iterates in
 * ascending slot index, so no `Map`/`Set`/key order decides a result (`R-16.4`).
 *
 * **Pool exhaustion (`03` §8, `R-18.17`).** The rulebook sets no zone-specific
 * cap; the pool is fixed-capacity, exhaustion releases nothing and **drops the
 * spawn with a counted profiling event** — the same policy as the projectile cap
 * (`R-18.4`). The exact capacity is a `13` tunable; this module names a default
 * and lets a caller override it.
 *
 * **No hot-path allocation (`AGENTS.md` §4).** `acquire` pops a preallocated
 * record off the free-list; membership recomputation writes into the record's
 * reused `members` array.
 */

import type { EntityHandle } from "@/core/ids";
import type { Vec3 } from "@/core/math";
import { Pool } from "../ecs/pools/pool";

/**
 * The default zone-pool capacity. `03` §8 fixes the mechanism, not the number
 * ("The exact capacity is `[DEFAULT — see Deferred]`", a `13-performance.md`
 * tunable); this named default is the size a caller gets when it reads no value.
 */
export const ZONE_POOL_CAPACITY = 64;

/** A zone's shape (`R-5.13`): a circle on XZ, or a sphere in 3D. */
export type ZoneShape = "circle" | "sphere";

/**
 * `R-5.13` — the intersection tolerance, in metres. The boundary is inclusive
 * ("intersects"), so a capsule exactly touching the shape is inside; this
 * epsilon only keeps the `<=` comparison stable against float representation.
 */
export const AO_EPSILON_M = 1e-9;

/**
 * `R-5.13`'s AoE shape: a `circle` (a horizontal disc — radius on XZ, living in
 * the plane `y = center.y`) or a `sphere` (radius in 3D), centred on the ability
 * origin or the ground-targeted point.
 */
export interface AoeShape {
  readonly shape: ZoneShape;
  /** Shape centre, metres. */
  readonly center: Vec3;
  /** Radius, metres. On XZ for `circle`; in 3D for `sphere`. */
  readonly radius: number;
}

/**
 * A vertical capsule (`R-2.7`): radius + height, its vertical segment from
 * `(x, y, z)` (the feet) to `(x, y + height, z)`. The body every mobile unit
 * presents to an AoE shape (`R-5.13`).
 */
export interface Capsule3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radius: number;
  readonly height: number;
}

/**
 * The vertical distance from `y` to the segment `[bottom, top]`, zero when `y`
 * lies within it. Used by both the disc (`circle`) and the capsule (`sphere`)
 * tests; no `Math.abs` on the hot path beyond the two subtraction branches.
 */
function distanceToSegmentY(y: number, bottom: number, top: number): number {
  if (y < bottom) return bottom - y;
  if (y > top) return y - top;
  return 0;
}

/**
 * `R-5.13` — whether a raw point is inside the AoE shape. A `circle` is a
 * horizontal disc at `center.y`: the point must lie in that plane (within
 * `AO_EPSILON_M`) and within `radius` on XZ. A `sphere` tests the full 3D
 * offset. The boundary is inclusive (`<=`), so a point exactly on it is inside.
 *
 * `R-16.6`: squared comparisons for the XZ reach, and `Math.sqrt` for the
 * sphere's 3D length — no `hypot`/`pow`/transcendental.
 */
export function aoePointInside(shape: AoeShape, point: Vec3): boolean {
  const dx = point.x - shape.center.x;
  const dz = point.z - shape.center.z;
  const r2 = shape.radius * shape.radius;
  if (shape.shape === "circle") {
    if (point.y < shape.center.y - AO_EPSILON_M || point.y > shape.center.y + AO_EPSILON_M) {
      return false;
    }
    return dx * dx + dz * dz <= r2 + AO_EPSILON_M;
  }
  const dy = point.y - shape.center.y;
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  return d <= shape.radius + AO_EPSILON_M;
}

/**
 * `R-5.13` — whether a unit's vertical capsule intersects the AoE shape. The
 * capsule is the swept sphere around its vertical segment.
 *
 * - A `sphere` intersects when the 3D distance from its centre to the capsule's
 *   segment is at most `radius + capsuleRadius`.
 * - A `circle` (horizontal disc at `center.y`) intersects when the disc's plane
 *   reaches the capsule — the vertical distance from `center.y` to the segment
 *   is at most `capsuleRadius` — **and** the XZ distance is at most
 *   `radius + capsuleRadius`. A capsule wholly offset in Y away from the disc
 *   therefore misses it, while a sphere of the same radius reaches it.
 *
 * "Intersects" is inclusive: a capsule exactly touching the shape is inside.
 */
export function aoeIntersectsCapsule(shape: AoeShape, capsule: Capsule3): boolean {
  const dx = capsule.x - shape.center.x;
  const dz = capsule.z - shape.center.z;
  const reach = shape.radius + capsule.radius;
  const xz2 = dx * dx + dz * dz;
  if (shape.shape === "circle") {
    const dy = distanceToSegmentY(shape.center.y, capsule.y, capsule.y + capsule.height);
    return dy <= capsule.radius + AO_EPSILON_M && xz2 <= reach * reach + AO_EPSILON_M;
  }
  const dy = distanceToSegmentY(shape.center.y, capsule.y, capsule.y + capsule.height);
  const d = Math.sqrt(xz2 + dy * dy);
  return d <= reach + AO_EPSILON_M;
}

/**
 * `R-5.13`'s explicit exception — *"AoE hits do not apply pierce."* Returns
 * whether a hit applies pierce: **never** for an AoE hit (it neither consumes
 * nor honours pierce, whatever the weapon's pierce count), and for a non-AoE
 * hit only while pierce remains. The one place the exception is decided, so the
 * caller never branches on AoE-ness itself.
 */
export function aoeHitAppliesPierce(isAoe: boolean, pierceRemaining: number): boolean {
  if (isAoe) return false;
  return pierceRemaining > 0;
}

/** One persistent zone (`03` §8's `Zone`). */
export interface Zone {
  /** The owning entity (`LAYER_TRIGGER`). */
  ownerHandle: EntityHandle;
  /** Which faction this zone damages (`R-2.8`). */
  ownerFaction: "player" | "enemy";
  /** `R-5.13`'s shape. */
  shape: ZoneShape;
  /** Shape radius, metres. */
  radius: number;
  /** Shape centre, metres (`03` §8: AoE is origin-centred). */
  center: Vec3;
  /** Damage cadence in ticks (`R-1.1` ticks, converted at load). */
  tickIntervalTicks: number;
  /** The sim tick at which the next tick is due. */
  nextTickAt: number;
  /** The tick the zone expires at (`03` §8's `expiresAtTick`). */
  expiresAtTick: number;
  /** Current intersecting handles, **ascending by entity index** (`R-2.11`). */
  members: EntityHandle[];
}

/** Build a fully-defaulted zone record (the pool's `create`, `13` §5.4). */
export function createZone(): Zone {
  const zone: Zone = {
    ownerHandle: 0 as EntityHandle,
    ownerFaction: "player",
    shape: "circle",
    radius: 0,
    center: { x: 0, y: 0, z: 0 },
    tickIntervalTicks: 0,
    nextTickAt: 0,
    expiresAtTick: 0,
    members: [],
  };
  resetZone(zone);
  return zone;
}

/**
 * Assign **every** working field of `zone` its default (`13` §5.2), called on
 * `acquire`. Totality is what the round-trip test asserts (`14` §9): a recycled
 * zone must not leak a previous life's members or expiry.
 */
export function resetZone(zone: Zone): void {
  zone.ownerHandle = 0 as EntityHandle;
  zone.ownerFaction = "player";
  zone.shape = "circle";
  zone.radius = 0;
  zone.center.x = 0;
  zone.center.y = 0;
  zone.center.z = 0;
  zone.tickIntervalTicks = 0;
  zone.nextTickAt = 0;
  zone.expiresAtTick = 0;
  zone.members.length = 0;
}

/**
 * `R-5.13` — whether the zone is due for a damage tick at `tick`. A zone
 * constructs **one** damage instance per intersecting unit on each due tick, so
 * a unit in range for `N` due ticks takes exactly `N` instances (`03` §8).
 */
export function zoneTickDue(zone: Zone, tick: number): boolean {
  return zone.nextTickAt <= tick;
}

/**
 * `R-5.13` / `03` §8 — advance the zone's cadence by exactly one interval after
 * a due tick. Called **once** per due tick, which is what makes the emission
 * one per tick rather than one per intersection.
 */
export function advanceZoneCadence(zone: Zone): void {
  zone.nextTickAt += zone.tickIntervalTicks;
}

/**
 * The zone pool (fixed capacity, `03` §8). `acquire` resets on the way out;
 * `release` returns a consumed slot. Exhaustion returns `null`, and the caller
 * drops the spawn with a counted profiling event (`R-18.17`).
 */
export class ZonePool {
  private readonly pool: Pool<Zone>;
  /** `R-18.17`: spawns dropped because the pool was exhausted. */
  private droppedSpawns = 0;

  constructor(capacity: number = ZONE_POOL_CAPACITY) {
    this.pool = new Pool<Zone>({ capacity, create: createZone, reset: resetZone });
  }

  /** Fixed capacity (`13` §5.5). */
  get capacity(): number {
    return this.pool.capacity;
  }

  /** Slots currently held (`13` §11.1). */
  get liveCount(): number {
    return this.pool.liveCount;
  }

  /** `R-18.17`: spawns dropped because the pool was exhausted (not an error). */
  get droppedSpawnCount(): number {
    return this.droppedSpawns;
  }

  /** Take a reset slot (dropping and counting when exhausted). */
  acquire(): Zone | null {
    const zone = this.pool.acquire();
    if (zone === null) this.droppedSpawns += 1;
    return zone;
  }

  /** Return a consumed slot for reuse. */
  release(zone: Zone): void {
    this.pool.release(zone);
  }

  /** Visit live zones in ascending slot index (`R-2.11`). */
  forEachLive(visitor: (zone: Zone) => void): void {
    this.pool.forEachLive(visitor);
  }
}
