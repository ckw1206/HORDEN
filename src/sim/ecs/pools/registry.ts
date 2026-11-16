/**
 * `sim/ecs/pools/registry` — the per-world pool registry (`13` §5.1/§5.5,
 * `02` §2.2's `pools` row, R-18.17; `15` §5). L2.
 *
 * The `World` holds *one* `PoolRegistry` so pools are per-world and never a
 * module global (`02` §2.3: two sims in one process must not interfere). The
 * registry owns named pools and exposes the `kinds` list the world's `pools`
 * row publishes.
 *
 * **Pools are retained across region transitions** (R-13.5: "entities
 * despawned, pools retained"): the registry is built once in `BOOTSTRAP`
 * (`13` §5.4) and its pools are never torn down or reallocated.
 *
 * The registry is deliberately a thin, typed container. It does not own the
 * per-pool overflow policy — that belongs to the caller of `acquire` and is
 * read from `13` §3's table — and it does not declare component rows. It only
 * answers "which pools exist, and what is this one's capacity".
 */

import type { Pool } from "./pool";

/**
 * `13` §5.5's per-pool capacity table, for the sim-side pools. The render-side
 * pools (particle, render instance buffers, audio voices, `13` §5.6 items
 * 6/7/10/11) belong to `render` and are not declared here.
 *
 * Each value is a `13` §5.5 row; the comment names the backing cap where the
 * rulebook owns one. A capacity with no owner would be a defect, so the table
 * is asserted against `13` §5.5 in the unit test.
 */
export const POOL_CAPACITIES = {
  /** `13` §5.5 "Enemy"; backs §3 rows 1–4 and `POOL_ENEMY_CAPACITY` (R-11.14). */
  enemy: 320,
  /** `13` §5.5 "Projectile"; backs §3 row 5, `MAX_PROJECTILES_ALIVE` (R-11.14). */
  projectile: 900,
  /**
   * `13` §5.5 "Zone"; backs §3 row 6 (`POOL_ZONE_CAPACITY`). The one declaration of
   * the zone-pool size: the `ZonePool` and the ability-zone store default to it.
   */
  zone: 64,
  /** `13` §5.5 "Orb (+ heal globes)"; backs §3 row 7 (`POOL_ORB_CAPACITY`, new in `13`). */
  orb: 768,
  /** `13` §5.5 "Particle"; backs §3 rows 9–10 (`POOL_PARTICLE_CAPACITY`, new in `13`). */
  particle: 8192,
  /** `13` §5.5 "Damage number"; backs §3 row 8 (`POOL_DAMAGE_NUMBER_CAPACITY`, new in `13`). */
  damageNumber: 128,
  /** `13` §5.5 "Damage instance"; backs §3 row 11 (`POOL_DAMAGE_INSTANCE_CAPACITY`, new in `13`). */
  damageInstance: 2048,
} as const;

/** The sim pool kinds this registry knows (`13` §5.6 items 1–5, 8). */
export type PoolKind = keyof typeof POOL_CAPACITIES;

/**
 * A per-world registry of named pools. Registration order defines `kinds` — a
 * plain array, so nothing depends on `Map`/object key order (R-16.4).
 */
export class PoolRegistry {
  private readonly byKind = new Map<string, Pool<unknown>>();
  private readonly orderedKinds: string[] = [];

  /**
   * Register a pool under `kind`. Registering the same kind twice replaces the
   * entry rather than duplicating the kind name, so `kinds` never repeats.
   */
  register<Kind extends string, T>(kind: Kind, pool: Pool<T>): void {
    if (!this.byKind.has(kind)) this.orderedKinds.push(kind);
    this.byKind.set(kind, pool as Pool<unknown>);
  }

  /** The registered pool for `kind`, or `undefined` if unregistered. */
  get<T>(kind: string): Pool<T> | undefined {
    return this.byKind.get(kind) as Pool<T> | undefined;
  }

  /**
   * Registered pool names, in registration order (`02` §2.2's `pools` row).
   *
   * Returns a **frozen copy**, not the live internal array: the sibling
   * registry (`sim/systems/registry`, `02` §5.6) freezes its equivalent, and a
   * consumer that could `push`/`sort`/`splice` this list would mutate registry
   * state through a read accessor. A fresh array per call means a caller that
   * registers a pool later still sees the updated kinds.
   */
  get kinds(): readonly string[] {
    return Object.freeze([...this.orderedKinds]);
  }
}
