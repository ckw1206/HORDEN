/**
 * `sim/spawn/caps` — the director's **guard layer** (`R-11.14`, `R-18.4`).
 *
 * **The caps are read from their owner, never re-declared.** `MAX_ENEMIES_ALIVE`
 * and `POOL_ENEMY_CAPACITY` live in `content/balance/caps.ts` — the single
 * declaration site — and are imported here by name. This module contains no cap
 * *value*: it holds the predicates and the counters that decide whether a spawn
 * may proceed, and it cites `R-11.14`/`R-18.4` rather than restating a number
 * (`AGENTS.md` §1, §4).
 *
 * **Not a rulebook change.** `AGENTS.md` §4: a cap is never raised in code to
 * make a feature work. If a cap genuinely blocks a feature, the path is to cite
 * the rule's ID, propose the new value with a measured reason, and get the
 * owner's approval. Nothing here makes such a change.
 */

import { MAX_ENEMIES_ALIVE, POOL_ENEMY_CAPACITY } from "@/content/balance";

/**
 * Whether a concurrency-limited spawn may proceed (`R-11.14`).
 *
 * The count fed to this predicate is `enemiesAlive` (`sim/spawn/spawn-drain`):
 * **every row of the `Enemy` store** (`R-11.14`, amended). Player summons stay
 * outside it structurally — the `Summon` store is their only home (`R-5.16`) —
 * but a materialised boss is **inside** it: `R-12.1`'s materialisation
 * (`sim/spawn/boss-materialisation`) gives a started boss its `Enemy` row, so a
 * live gate boss occupies one of `MAX_ENEMIES_ALIVE`'s 250 slots. The flag
 * named here historically — `countsTowardConcurrency` on each `EnemyDef` — is
 * **authored-but-unconsumed data**: `content/balance/caps.ts` records that no
 * counter reads it, and describing it as filtering this count would name
 * machinery that does not run (`AGENTS.md` §5).
 *
 * At the cap the answer is `false`, and the director then **defers** — its
 * accumulator holds, clamped (`R-11.14`, `R-18.4`). It must not queue past the
 * backlog cap and must not drop pending points.
 *
 * The caller's obligation is unchanged: pass the count `R-11.14` itself counts
 * with, not an arbitrary live-entity tally — which is why the parameter is named
 * for what it must be.
 */
export function canSpawnUnderConcurrencyCap(concurrentAlive: number): boolean {
  return concurrentAlive < MAX_ENEMIES_ALIVE;
}

/**
 * Whether the enemy pool has room for one more live enemy (`R-11.14`,
 * `R-18.17`).
 *
 * Pool exhaustion is a **different failure from the concurrency cap**: it drops
 * the spawn request and counts it (`R-18.17`), whereas the concurrency cap makes
 * the director defer and hold its points. The two are deliberately separate
 * predicates so a caller cannot conflate them — conflating them is what would
 * let a pool-exhausted spawn silently consume budget it never spent.
 */
export function canSpawnUnderPoolCapacity(livePooled: number): boolean {
  return livePooled < POOL_ENEMY_CAPACITY;
}

/**
 * The guard outcome for one spawn attempt, as a plain number code.
 *
 * A numeric code rather than a string union or an object: this value is read on
 * the director's hot path, where no allocation is permitted (`AGENTS.md` §4),
 * and a primitive costs nothing. The codes are exhaustive and
 * {@link SpawnGuard} names them for readability at the use site.
 */
export const SPAWN_GUARD_OK = 0;
/** `R-11.14`/`R-18.4`: at `MAX_ENEMIES_ALIVE`; the director defers. */
export const SPAWN_GUARD_AT_CONCURRENCY_CAP = 1;
/** `R-18.17`: the pool is exhausted; the request is dropped and counted. */
export const SPAWN_GUARD_POOL_EXHAUSTED = 2;

/** The readable names of the {@link SPAWN_GUARD_OK} codes. */
export const SpawnGuard = {
  /** A spawn may proceed. */
  Ok: SPAWN_GUARD_OK,
  /** `R-11.14`/`R-18.4`: at the concurrency cap; defer, do not drop. */
  AtConcurrencyCap: SPAWN_GUARD_AT_CONCURRENCY_CAP,
  /** `R-18.17`: pool exhaustion; drop and count. */
  PoolExhausted: SPAWN_GUARD_POOL_EXHAUSTED,
} as const;

/** The type of a {@link SpawnGuard} code. */
export type SpawnGuardCode = (typeof SpawnGuard)[keyof typeof SpawnGuard];

/**
 * The single guard the director consults before spending budget.
 *
 * Concurrency is tested **first**, because `R-11.14` says that at the cap the
 * director *defers* (holding its points) whereas pool exhaustion *drops* the
 * request. Testing the pool first would report "dropped" in the state where the
 * rule requires "deferred", so the order is load-bearing, not incidental.
 *
 * Allocation-free: three reads and two comparisons, no object built.
 */
export function spawnGuard(concurrentAlive: number, livePooled: number): SpawnGuardCode {
  if (!canSpawnUnderConcurrencyCap(concurrentAlive)) return SPAWN_GUARD_AT_CONCURRENCY_CAP;
  if (!canSpawnUnderPoolCapacity(livePooled)) return SPAWN_GUARD_POOL_EXHAUSTED;
  return SPAWN_GUARD_OK;
}
