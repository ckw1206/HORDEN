/**
 * `sim/spawn/spawn-drain` — the **drain step** `SpawnSystem`'s request buffer was
 * missing (`15` §5 M4's `task-11`; M4-handoff §5.2 item 1, §5.3's *"no pool, no
 * enemy store, no spawn-drain"* row).
 *
 * **The defect this closes (B2, the entity half).** `stepSpawnDirector` fills
 * `SpawnRequestBuffer` (`spawn-director.ts:131`) with the draw, the placement and
 * the `R-11.18` promotion of every spawn it can afford, and **no step consumed
 * it**. `spawn-system.ts`'s own header said so: *"No enemy pool, enemy store, or
 * spawn-drain step exists in the tree, so the requests are not yet realised as
 * entities."* A live run spent its `R-11.12` accumulator, placed spawns in a
 * legal ring, and produced no enemies at all — which is why
 * `worldEnemiesAliveFor()` and `concurrentEnemiesAlive()` were both hard-coded
 * `0` and `R-11.14`'s cap was unreachable (F2).
 *
 * **What this module does.** {@link drainSpawnRequests} walks the buffer in
 * **ascending request index** and, per request:
 * 1. allocates an entity handle through the **existing** `EntityTable.alloc()` —
 *    the same allocator the player, projectiles and the dev lab use. There is no
 *    second allocator: `world.handles` is `02` §2.2's `handles` row and it owns
 *    `R-16.7`'s packed handle;
 * 2. writes the `Enemy` row (`archetypeId`, `faction`, `spawnAnchorIdx`, `tier`)
 *    into the `Enemy` SoA store (`02` §4.4, `02` §7.4.1 `=hashed`); and
 * 3. writes the `Health` row so the new entity is damageable and mortal.
 *
 * **Determinism (`AGENTS.md` §4, `R-16.4`).** Iteration is a `for` loop over the
 * buffer's `count` with integer indices — no `Map`/`Set` **iteration**, no
 * plain-object key order, no `Array.sort`, no unseeded RNG, no wall clock. The
 * buffer is written by `stepSpawnDirector` in the order its spend loop produced
 * the requests, which is itself ascending index, so two runs of one seed allocate
 * the same slots to the same archetypes in the same order.
 *
 * **No allocation on the hot path (`AGENTS.md` §4).** The drain builds no array,
 * no per-request literal and no closure. The `Enemy` row is a scratch object
 * allocated once by {@link createSpawnDrainScratch} and overwritten in place; the
 * `Health` store's own record is created by its `recordFor` and mutated through
 * the component's declared fields.
 *
 * **`R-11.14` — what the count includes, and why that is structural.** The
 * counter counts **non-summon, non-boss** enemies, which is the rule's own
 * qualifier (`content/balance/caps.ts:34`: *"player summons and bosses are outside
 * it"*). This is not a filter that could be forgotten: summons live in the
 * `Summon` store (`R-5.16`) and bosses in the `Boss` store (`R-12.1`), so
 * {@link enemiesAlive} cannot see either. Counting them would report a population
 * larger than the cap governs and stop the director early.
 */

import { idx, type EntityHandle } from "@/core/ecs";
import type { EnemyDefId } from "@/core/ids";
import type { EnemyTier } from "@/core/content-enums";
import { ENEMY_DEFS } from "@/content/enemies";
import { ENEMY_FACTION_HOSTILE, type EnemyRow } from "@/sim/combat/enemy-store";
import type { SpawnRequestBuffer } from "./spawn-director";

/**
 * The narrow world shape the drain needs — the entity table it allocates from and
 * the store map it writes into.
 *
 * **Why a structural host rather than `Sim` (`AGENTS.md` §3, `10` §5 IR-8).**
 * Importing `type Sim from "../bootstrap"` here closes three `no-circular`
 * violations, because `bootstrap` reaches this module two ways: through
 * `sim/spawn/index.ts` (it imports the barrel for its scratch) and through
 * `sim/combat/component-stores.ts → enemy-store.ts` (which reads this module's
 * `EnemyRow`). The cycle is real, not a lint artefact: `bootstrap` constructs the
 * world the drain writes into, so the drain cannot depend on `bootstrap`.
 *
 * The fix is at the **boundary**, not the call sites: this module declares the two
 * members it actually uses, and `bootstrap`'s `Sim` satisfies it structurally. It
 * is the same shape `sim/boss`'s `BossStoreHost` and `sim/combat`'s `StoreHost`
 * already use for exactly this reason — so this is a third instance of an existing
 * pattern, not a new mechanism.
 */
export interface SpawnDrainWorld {
  /** `02` §2.2's `handles` row: the one allocator (`R-16.7`). */
  readonly handles: { alloc(): EntityHandle };
  /** The per-world component stores, keyed by `02` §4.4 name. */
  readonly stores: {
    readonly byName: {
      get(name: string): unknown;
    };
  };
}

/**
 * The `EnemyTier` → numeric column encoding, exhaustive over the closed union
 * (`core/content-enums`). A **keyed lookup**, so a new tier is a compile error
 * here rather than a silent fallthrough (`10` §9 NS-1).
 *
 * The numbers are column values for the hashed `tier` field. Their only
 * requirement is stability: `R-16.5` folds the value and two runs must agree.
 */
const ENEMY_TIER_CODES: Readonly<Record<EnemyTier, number>> = {
  basic: 0,
  fast: 1,
  tank: 2,
  ranged: 3,
  explosive: 4,
  elite: 5,
  miniboss: 6,
  guardian: 7,
  finalboss: 8,
};

/**
 * The archetype facts the drain needs, projected from the content catalogue
 * **once at module load** so the per-tick path does no lookup and no allocation.
 *
 * Indexed linearly rather than through a `Map`: a linear scan over a frozen array
 * consults no insertion order at all, which is the strongest form of `AGENTS.md`
 * §4's ban on order-dependent iteration. The catalogue is small (five archetypes)
 * and frozen per content version (`R-16.8`).
 */
interface ArchetypeRow {
  readonly id: EnemyDefId;
  /** Catalogue index — the numeric `archetypeId` column value. */
  readonly code: number;
  /** `tier` column value. */
  readonly tier: number;
  /** `R-11.2` base max health, read from the record that owns it. */
  readonly maxHealth: number;
}

const ARCHETYPE_ROWS: readonly ArchetypeRow[] = ENEMY_DEFS.map((def, code) => ({
  id: def.id,
  code,
  tier: ENEMY_TIER_CODES[def.tier],
  maxHealth: def.stats.maxHealth,
}));

/** The catalogue row for `id`, or `undefined` when the catalogue does not declare it. */
function archetypeRowFor(id: EnemyDefId): ArchetypeRow | undefined {
  for (let i = 0; i < ARCHETYPE_ROWS.length; i += 1) {
    const row = ARCHETYPE_ROWS[i] as ArchetypeRow;
    if (row.id === id) return row;
  }
  return undefined;
}

/**
 * The drain's reusable state: the scratch rows the per-request writes go through,
 * plus two refusal diagnostics.
 *
 * **Why the `R-11.14` count is not a field here.** A maintained counter is a
 * second source of truth for a number the `Enemy` store already determines, and a
 * counter that drifts from its population is exactly the defect class this
 * milestone is closing. The count is therefore **derived on read** from the store
 * ({@link enemiesAlive}). The diagnostics below are not the count; they describe
 * what the drain *did*.
 */
export interface SpawnDrainScratch {
  /** Requests realised as entities this tick (diagnostic). */
  spawnedThisTick: number;
  /** Requests refused because their archetype is not in the catalogue. */
  refusedUnknownArchetype: number;
  /** The `Enemy` row written per entity — reused, never allocated per request. */
  readonly enemyRow: EnemyRow;
}

/** Builds the drain scratch. Called once per run, like the director's scratch. */
export function createSpawnDrainScratch(): SpawnDrainScratch {
  return {
    spawnedThisTick: 0,
    refusedUnknownArchetype: 0,
    enemyRow: {
      archetypeId: 0,
      faction: ENEMY_FACTION_HOSTILE,
      spawnAnchorIdx: 0,
      tier: 0,
    },
  };
}

/**
 * `R-11.14` — the world's live **non-summon, non-boss** enemy count, read off the
 * `Enemy` store.
 *
 * A world with no `Enemy` store reads `0`, which is the honest answer ("no enemy
 * population") rather than a fabricated number.
 *
 * `R-16.4`: the store's `slots()` yields ascending indices; the count is
 * order-independent, so no order is relied on here.
 */
export function enemiesAlive(world: SpawnDrainWorld): number {
  const store = world.stores.byName.get("Enemy") as { slots(): Iterable<number> } | undefined;
  if (store === undefined) return 0;
  // Counted through the iterator protocol rather than a `for…of` binding, so no
  // loop variable is declared and no array is built (`AGENTS.md` §4: the hot path
  // allocates nothing). `slots()` yields ascending indices (`R-16.4`); a count is
  // order-independent either way.
  const iterator = store.slots()[Symbol.iterator]();
  let count = 0;
  while (!iterator.next().done) count += 1;
  return count;
}

/**
 * Live pooled enemies versus `POOL_ENEMY_CAPACITY` (`R-18.17`).
 *
 * **The pool object does not exist yet.** M4-handoff §5.2 item 5: *"the pool
 * claim is modelled, not exercised — no pool object exists."* The honest value is
 * therefore the live population: every live enemy occupies the capacity the pool
 * would have had. That is strictly more truthful than the previous hard-coded
 * `0`, which asserted an empty pool while enemies were being spawned, and it
 * makes `SpawnGuard.PoolExhausted` reachable at `POOL_ENEMY_CAPACITY` instead of
 * never.
 *
 * Stated plainly so it is not mistaken for more: **this is not a pool.** It is the
 * population offered as the pool's lower bound; the pool's own object is still
 * owed by the pooling task, and when it lands this function is replaced rather
 * than re-plumbed.
 */
export function livePooledEnemies(world: SpawnDrainWorld): number {
  return enemiesAlive(world);
}

/**
 * `R-11.13` — **the drain step.** Realises this tick's {@link SpawnRequestBuffer}
 * as entities, in ascending request index, and consumes it.
 *
 * Per request:
 * 1. resolve the archetype's catalogue row; an unknown id is **refused and
 *    counted**, never written as a plausible tier;
 * 2. `world.handles.alloc()` — the one allocator (`R-16.7`);
 * 3. write the `Enemy` and `Health` rows keyed by the handle's **slot index**
 *    (`R-2.11`).
 *
 * Returns how many requests were realised.
 *
 * **The buffer is consumed.** `count` is set to `0` before returning, on every
 * path including the refusals, so a second drain in the same tick realises
 * nothing and the requests cannot accumulate across ticks. That is the property
 * the "the drain consumes the buffer" test asserts, with the counterfactual
 * control being that **without** this step `count` stays non-zero — the measured
 * difference between draining and not.
 *
 * **Refusal, not a crash, on an unknown archetype.** `AGENTS.md` §4 says content
 * is validated at load and then trusted; the load-time validator is the
 * enforcement point. This guard exists so a director/catalogue disagreement
 * cannot crash a run — but it must not *hide* one either, so the count of refusals
 * is a diagnostic a test can read. It writes no row, so no entity is created for a
 * request the drain could not honour.
 */
export function drainSpawnRequests(
  sim: SpawnDrainWorld,
  requests: SpawnRequestBuffer,
  scratch: SpawnDrainScratch,
): number {
  scratch.spawnedThisTick = 0;
  const count = requests.count;

  // Consume first. Every exit path below leaves the buffer empty, which is what
  // makes "the drain consumes the buffer" true without relying on which branch
  // ran.
  requests.count = 0;
  if (count <= 0) return 0;

  const enemyStore = sim.stores.byName.get("Enemy") as
    { set(index: number, row: EnemyRow): void } | undefined;
  const healthStore = sim.stores.byName.get("Health") as
    { recordFor(handle: EntityHandle): { health: number; maxHealth: number } } | undefined;

  // A world with no `Enemy` store cannot realise spawns. That absence is a named
  // register state (`sim/hash/store-construction`), not a per-tick fault, so the
  // honest response is to realise nothing — and the buffer was still consumed
  // above, so requests do not pile up.
  if (enemyStore === undefined) return 0;

  let realised = 0;
  for (let i = 0; i < count; i += 1) {
    const archetypeId = requests.archetypeIds[i] as EnemyDefId;
    const archetype = archetypeRowFor(archetypeId);
    if (archetype === undefined) {
      scratch.refusedUnknownArchetype += 1;
      continue;
    }

    // `R-16.7`: the one allocator. The handle's slot index keys every per-entity
    // store, and its generation travels with the handle so a stale handle can
    // never address a recycled slot.
    const handle: EntityHandle = sim.handles.alloc();
    const slot = idx(handle);

    const enemyRow = scratch.enemyRow;
    enemyRow.archetypeId = archetype.code;
    enemyRow.faction = ENEMY_FACTION_HOSTILE;
    enemyRow.spawnAnchorIdx = requests.usedAnchor[i] === true ? 1 : 0;
    enemyRow.tier = archetype.tier;
    enemyStore.set(slot, enemyRow);

    if (healthStore !== undefined) {
      // A new enemy starts at full health. `R-11.6`'s per-spawn scaling is not
      // applied here — the director's request carries placement, not stats — so
      // the base `R-11.2` row is the honest value, with `health === maxHealth` so
      // the entity is alive rather than born at zero.
      //
      // `recordFor` is the store's own create-or-get (health-store.ts:56), so
      // this writes through the component's single mutation surface rather than
      // reaching into its internals.
      const record = healthStore.recordFor(handle);
      record.maxHealth = archetype.maxHealth;
      record.health = archetype.maxHealth;
    }

    realised += 1;
  }

  scratch.spawnedThisTick = realised;
  return realised;
}
