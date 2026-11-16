/**
 * `sim/combat/projectile-store` — the per-world projectile store: the pool plus
 * the `R-11.14` spawn surface and the drop counter (`03-combat.md` §7, `R-11.14`,
 * `R-18.4`).
 *
 * **Why a store, not the pool alone.** `R-11.14` is not "the pool is full": it is
 * a policy layer over the pool — at the live cap, a **new spawn is dropped** (the
 * oldest live projectile is *not* recycled) and the drop is **counted for
 * profiling** (`R-18.4`: "new projectile spawns are dropped silently and counted
 * for profiling. Neither condition is an error."). Keeping the counter and the
 * drop decision here, next to the pool, is what makes "dropped" distinguishable
 * from "recycled" — and the test asserts the oldest projectile is still alive.
 *
 * **Determinism (`AGENTS.md` §4).** The store holds no `Map`/`Set`; free-list and
 * iteration order live in the pool (`sim/ecs/pools`), which is ascending slot
 * index. The drop counter is a plain integer.
 */

import type { EntityHandle } from "@/core/ids";
import { NULL_HANDLE } from "@/core/ecs";
import type { BehaviorKey } from "@/content/keys";
import type { Vec3 } from "@/core/math";
import {
  MAX_PROJECTILES_ALIVE,
  PROJECTILE_PROBE_RADIUS_M,
  ProjectilePool,
  type Projectile,
  type ProjectileDamage,
} from "./projectiles";

/** The inputs `spawnProjectile` needs to initialise one record. */
export interface ProjectileSpawn {
  readonly ownerHandle: EntityHandle;
  readonly ownerFaction: "player" | "enemy";
  readonly behaviorKind: BehaviorKey;
  readonly position: Vec3;
  readonly velocity: Vec3;
  /** Ticks before the soft despawn (`R-5.9`); the hard cap still applies. */
  readonly lifetimeTicks: number;
  /** `R-5.11`: unit hits allowed, from the ability's `piercing`. */
  readonly pierceRemaining: number;
  readonly homingTarget: EntityHandle | null;
  readonly ballistic: boolean;
  readonly damage: ProjectileDamage;
  /** `R-21.6`: bounces the projectile may spend. */
  readonly bounceRemaining?: number;
  /** `R-21.7`: the distance flown before a `returning` projectile turns, metres. */
  readonly returnRangeM?: number;
}

/**
 * A **mutable** {@link ProjectileSpawn}: the caller-owned template an emitter
 * reuses across a `R-5.10` fan so a fire allocates nothing
 * (`AGENTS.md` §4's hot-path rule).
 *
 * **Why this is declared here rather than at the emitter.** `spawn` copies every
 * field it needs into a pooled record and **retains no reference** to the spec —
 * that is what makes reusing one template safe — but `ProjectileSpawn`'s fields
 * are `readonly`, so a caller cannot legally fill one in place. Widening the
 * spawn surface itself to mutable would be wrong: a caller building a one-shot
 * spec should not be handed a mutable type it never needs. So the mutable form is
 * declared next to the immutable one it mirrors, in the module that owns the
 * spawn surface, and the two are kept in step by construction
 * ({@link createSpawnTemplate} is the only factory, and the `satisfies` below
 * fails to compile if a field is added to one and not the other).
 *
 * The store never reads a template after `spawn` returns, so one template may be
 * reused for every projectile of every fire, and across fires.
 */
export interface MutableProjectileSpawn {
  ownerHandle: EntityHandle;
  ownerFaction: "player" | "enemy";
  behaviorKind: BehaviorKey;
  position: Vec3;
  velocity: Vec3;
  lifetimeTicks: number;
  pierceRemaining: number;
  homingTarget: EntityHandle | null;
  ballistic: boolean;
  damage: ProjectileDamage;
  bounceRemaining: number;
  returnRangeM: number;
}

/**
 * Create one reusable, zeroed {@link MutableProjectileSpawn} template. Called
 * once per emitter (run start / system construction), never per tick.
 *
 * The returned object is structurally a `ProjectileSpawn`, so it passes to
 * `spawn` with no cast.
 */
export function createSpawnTemplate(): MutableProjectileSpawn {
  return {
    ownerHandle: NULL_HANDLE,
    ownerFaction: "player",
    behaviorKind: "straight",
    position: { x: 0, y: 0, z: 0 },
    velocity: { x: 0, y: 0, z: 0 },
    lifetimeTicks: 0,
    pierceRemaining: 0,
    homingTarget: null,
    ballistic: false,
    damage: { baseDamage: 0, element: "Physical", critEligible: false, bypassShield: false },
    bounceRemaining: 0,
    returnRangeM: 0,
  } satisfies ProjectileSpawn & MutableProjectileSpawn;
}

/**
 * The per-world projectile store. Owns the pool and the `R-11.14` drop counter;
 * a caller drives motion by iterating `forEachLive` and releasing the records
 * whose `stepProjectile` returned a despawn reason.
 */
export class ProjectileStore {
  private readonly pool: ProjectilePool;
  /** `R-11.14`/`R-18.4`: how many spawns have been dropped at the cap. */
  private droppedSpawns = 0;

  constructor(capacity: number = MAX_PROJECTILES_ALIVE) {
    this.pool = new ProjectilePool(capacity);
  }

  /** The pool's fixed capacity (`R-11.14`). */
  get capacity(): number {
    return this.pool.capacity;
  }

  /** Live projectiles, the value compared against `MAX_PROJECTILES_ALIVE`. */
  get liveCount(): number {
    return this.pool.liveCount;
  }

  /** `R-18.4`: the profiling count of spawns dropped at the cap. */
  get droppedSpawnCount(): number {
    return this.droppedSpawns;
  }

  /**
   * Spawn one projectile. At the cap, `R-11.14` says the **new spawn is dropped**
   * and counted — never a recycle of the oldest — so this returns `null` and
   * increments `droppedSpawnCount`. Otherwise it takes a reset pool slot, fills
   * it, and returns it.
   */
  spawn(spec: ProjectileSpawn): Projectile | null {
    const projectile = this.pool.acquire();
    if (projectile === null) {
      this.droppedSpawns += 1;
      return null;
    }
    projectile.ownerHandle = spec.ownerHandle;
    projectile.ownerFaction = spec.ownerFaction;
    projectile.behaviorKind = spec.behaviorKind;
    projectile.position.x = spec.position.x;
    projectile.position.y = spec.position.y;
    projectile.position.z = spec.position.z;
    projectile.velocity.x = spec.velocity.x;
    projectile.velocity.y = spec.velocity.y;
    projectile.velocity.z = spec.velocity.z;
    projectile.probeRadius = PROJECTILE_PROBE_RADIUS_M;
    projectile.lifetimeTicks = spec.lifetimeTicks;
    projectile.pierceRemaining = spec.pierceRemaining;
    projectile.homingTarget = spec.homingTarget;
    projectile.ballistic = spec.ballistic;
    projectile.damage.baseDamage = spec.damage.baseDamage;
    projectile.damage.element = spec.damage.element;
    projectile.damage.critEligible = spec.damage.critEligible;
    projectile.damage.bypassShield = spec.damage.bypassShield;
    projectile.bounceRemaining = spec.bounceRemaining ?? 0;
    projectile.originX = spec.position.x;
    projectile.originZ = spec.position.z;
    projectile.returnRangeM = spec.returnRangeM ?? 0;
    return projectile;
  }

  /** Return a despawned projectile to the free-list. */
  despawn(projectile: Projectile): void {
    projectile.state = "despawning";
    this.pool.release(projectile);
  }

  /** Visit live projectiles in ascending slot index (`R-2.11`). */
  forEachLive(visitor: (projectile: Projectile, slotIndex: number) => void): void {
    this.pool.forEachLive(visitor);
  }
}
