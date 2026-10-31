/**
 * `sim/combat/projectile-store` — the per-world projectile store: the pool plus
 * the `R-11.14` spawn surface and the drop counter (`03-combat.md` §7, `R-11.14`,
 * `R-18.4`; task 25).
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
    return projectile;
  }

  /** Return a despawned projectile to the free-list. */
  despawn(projectile: Projectile): void {
    projectile.state = "despawning";
    this.pool.release(projectile);
  }

  /** Visit live projectiles in ascending slot index (`R-2.11`). */
  forEachLive(visitor: (projectile: Projectile) => void): void {
    this.pool.forEachLive(visitor);
  }
}
