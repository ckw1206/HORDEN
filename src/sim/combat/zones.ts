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
