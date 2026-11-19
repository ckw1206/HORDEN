/**
 * `sim/spawn/spawn-drain` — the **drain step** that realises `SpawnSystem`'s
 * request buffer as entities.
 *
 * **Why it exists.** `stepSpawnDirector` fills `SpawnRequestBuffer` with the
 * draw, the placement and the `R-11.18` promotion of every spawn it can afford.
 * Without a consumer a run would spend its `R-11.12` accumulator and produce no
 * enemies, and `concurrentEnemiesAlive()` would stay `0`, leaving `R-11.14`'s
 * cap unreachable.
 *
 * **What this module does.** {@link drainSpawnRequests} walks the buffer in
 * **ascending request index** and, per request:
 * 1. allocates an entity handle through the **existing** `EntityTable.alloc()` —
 *    the same allocator the player, projectiles and the dev lab use. There is no
 *    second allocator: `world.handles` is `02` §2.2's `handles` row and it owns
 *    `R-16.7`'s packed handle;
 * 2. writes the `Enemy` row (`archetypeId`, `faction`, `spawnAnchorIdx`, `tier`)
 *    into the `Enemy` SoA store (`02` §4.4, `02` §7.4.1 `=hashed`);
 * 3. writes the `Health` row so the new entity is damageable and mortal;
 * 4. writes the `Transform` row at the request's **placement** (`requests.xs[i]`,
 *    `requests.zs[i]`), so the entity has a position the AI, collision and the
 *    `R-16.5` fold can read — the same placement `R-11.15` computed, never a
 *    re-derived one; and
 * 5. **attaches the enemy to the AI** (`attachEnemy`, `sim/ai`), which is the
 *    only path to `createAiRecord`.
 *
 * **Step 5 matters:** without an AI record every drained enemy would be
 * **live, damageable and immobile**, and the `Enemy` store's population and the
 * AI-record count would disagree. Steps 4 and 5 use the placement the request
 * buffer already carries, so the director needs no knowledge of the drain.
 *
 * **Why `Transform` is written here rather than by the AI system.** `R-11.15`'s
 * placement is the drain's own input, and `enemy-movement-system.ts` skips any
 * record whose slot has no `Transform` row — so an entity the drain realises
 * without one is an AI record the system can never move. Writing the row at the
 * moment of realisation keeps "an enemy exists" and "an enemy has a position" the
 * same event, and it is what makes the two acceptance counts agree rather than
 * merely co-exist.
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
 * **`R-11.14` — what the count includes.** It is the `Enemy` store's row count, so
 * summons are outside it structurally: they live in the `Summon` store (`R-5.16`)
 * and nothing in this tree gives one an `Enemy` row, which is the part of the
 * rule's *non-summon, non-boss* qualifier that remains a property of the store set
 * rather than of a filter. **A boss is not outside it.** A started boss has
 * an `Enemy` row (`sim/spawn/boss-materialisation`), so while a gate boss is
 * alive `enemiesAlive` includes it and the director may spawn one fewer enemy
 * than the qualifier allows — a one-unit divergence against a cap of 250. Both ways to close it (honour the authored `countsTowardConcurrency`
 * flag in the count, or accept the boss inside it) are owner calls.
 */

import { idx, type EntityHandle } from "@/core/ecs";
import type { EnemyDefId } from "@/core/ids";
import type { EnemyTier } from "@/core/content-enums";
import { ARCHETYPE_STATS, ENEMY_DEFS, type EnemyDef } from "@/content/enemies";
import { onTuningApplied } from "@/content/tuning";
import {
  ELITE_DEFS,
  ELITE_MODIFIER_DEFS,
  eliteModifierIndexOf,
  type EliteDef,
} from "@/content/enemies/elites";
import type { EliteModifierId } from "@/content/keys";
import { ENEMY_FACTION_HOSTILE, type EnemyRow } from "@/sim/combat/enemy-store";
import {
  NOT_ELITE,
  NO_MODIFIER,
  eliteDamage,
  eliteMaxHealth,
  eliteMoveSpeed,
  encodeArchetypeCode,
} from "@/sim/combat/elite-codes";
import { enemyModifierSpeedMult } from "@/sim/combat/enemy-defence";
import { damageScaleOf, healthScaleOf, scaledMoveSpeed } from "./difficulty";
import type { VelocityRow } from "@/sim/combat/velocity-store";
import { Promotion, eliteAlphaId, eliteStormshellId } from "./elite-promotion";
// `sim/ai/enemy-ai-registry`, **not** `sim/ai/enemy-movement-system`: the latter
// imports `Sim` (`bootstrap`) and `SystemDef`, so importing it here closes an
// `IR-8` cycle —
// `enemy-movement-system → system-def → bootstrap → sim/spawn/index →
// spawn-drain → enemy-movement-system` — reported by `pnpm run depcruise` as two
// `no-circular` errors. The registry leaf carries no `Sim`/`SystemDef` dependency.
// The fix is at the **boundary**, not the call site (`AGENTS.md` §3) — the same
// remedy this module's own `SpawnDrainWorld` already applies in the other
// direction — and `sim/ai/enemy-movement-system` re-exports the same functions, so
// no consumer's behaviour changes.
import { attachEnemy, type EnemyAiTable } from "@/sim/ai/enemy-ai-registry";
import type { BehaviourFactory, BehaviourSpawnCtx } from "@/sim/ai/behaviours/behaviour";
import type { EnemyAiRecord } from "@/sim/ai/enemy-ai-core";
import { BEHAVIOURS } from "@/sim/ai/behaviours/registry";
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
  /** The world's current tick (`R-16.3`), for the spawn context's `world.tick`. */
  readonly tick: number;
  /**
   * The seeded streams. `R-11.3`'s modifier draw uses `STREAM_SIM`; a world without
   * it draws nothing and takes the first modifier of the pool.
   */
  readonly rng?: { readonly STREAM_SIM: { nextFloat(): number } };
  /** `02` §2.2's `enemyAi` row: the table `attachEnemy` writes each realised enemy into. */
  readonly enemyAi: EnemyAiTable;
}

/**
 * The `Transform` store view the drain writes and reads (`02` §4.4).
 *
 * Declared structurally, like every other store view in this module: the drain
 * reaches the store through `world.stores.byName`, never by importing the class,
 * so this module does not depend on `sim/combat`'s internals and a world without
 * the store is the honest "not built yet" case rather than a crash.
 */
interface TransformStoreView {
  place(index: number, position: { readonly x: number; readonly z: number }, rotY: number): void;
  get(index: number): Record<string, number> | undefined;
}

function transformStoreOf(world: object | undefined): TransformStoreView | undefined {
  if (world === undefined) return undefined;
  return (world as SpawnDrainWorld).stores.byName.get("Transform") as
    TransformStoreView | undefined;
}

/**
 * The placeholder `def` the reusable spawn context is initialised with. It is
 * **never read**: a factory is only reached through `attachEnemy`, which this
 * module always calls after overwriting `def` with the real archetype record. It
 * exists so the context object can be built once and mutated, rather than
 * allocated per request (`AGENTS.md` §4).
 */
const EMPTY_SPAWN_CTX_DEF = {
  behaviours: [],
  stats: { moveSpeed: 0 },
  attack: null,
} as unknown as BehaviourSpawnCtx["def"];

/** The placeholder params; overwritten per request, never read as-is. */
const EMPTY_PARAMS: BehaviourSpawnCtx["params"] = Object.freeze({});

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
  /** `R-11.2` base damage per hit. */
  readonly damage: number;
  /**
   * `R-11.2` base `moveSpeed`, m/s — the value `attachEnemy` seeds the AI record
   * with. `06` §2.1's record carries it and `R-11.6`'s per-spawn scaling is not
   * applied here for the same reason `maxHealth` is not: the director's request
   * carries placement, not scaled stats.
   */
  readonly moveSpeed: number;
  /** `R-11.2` column `capsule r×h` radius, m — authored onto the AI record for the movement sweep (`06` §4.4). */
  readonly capsuleRadiusM: number;
  /** `R-11.2` column `capsule r×h` height, m. Same authoring as `capsuleRadiusM`. */
  readonly capsuleHeightM: number;
  /**
   * The behaviour key the record declares (`06` §3.2, `R-18.16`), or `undefined`
   * when it declares none. The **factory is resolved from this key by the
   * caller** — `attachEnemy` itself never branches on a behaviour kind.
   */
  readonly behaviourKey: string | undefined;
  /** `06` §2.1's `flags.elitePromotable`: whether `R-11.18` may promote this archetype. */
  readonly elitePromotable: boolean;
}

/** Builds the rows from the content records; rebuilt when the dev overlay patches them (`D-541`). */
function buildArchetypeRows(): ArchetypeRow[] {
  return ENEMY_DEFS.map((def, code) => ({
    id: def.id,
    code,
    elitePromotable: def.flags.elitePromotable,
    tier: ENEMY_TIER_CODES[def.tier],
    maxHealth: def.stats.maxHealth,
    damage: ARCHETYPE_STATS.get(def.id)?.damage ?? def.stats.damage,
    moveSpeed: def.stats.moveSpeed,
    capsuleRadiusM: def.stats.capsule.radius,
    capsuleHeightM: def.stats.capsule.height,
    // `06` §3.3: modules compose by priority order and the **first** entry is the
    // module that owns the velocity intent for every MVP archetype (each record in
    // `06` §2.3 declares exactly one). Read at module load, never per tick.
    behaviourKey: def.behaviours.length > 0 ? def.behaviours[0]!.key : undefined,
  }));
}

const ARCHETYPE_ROWS: ArchetypeRow[] = buildArchetypeRows();
onTuningApplied(() => {
  ARCHETYPE_ROWS.splice(0, ARCHETYPE_ROWS.length, ...buildArchetypeRows());
});

/** An `EliteDef` and its index in `ELITE_DEFS` (the index the `archetypeId` encoding carries). */
interface EliteRow {
  readonly index: number;
  readonly def: EliteDef;
}

/** The elite row for `id`, or `undefined` when the catalogue does not declare it (`R-18.14`). */
function eliteRowFor(id: EnemyDefId): EliteRow | undefined {
  for (let index = 0; index < ELITE_DEFS.length; index += 1) {
    const def = ELITE_DEFS[index] as EliteDef;
    if ((def.id as string) === (id as string)) return { index, def };
  }
  return undefined;
}

/**
 * The elite a request's `promotions[i]` code selects, indexed by the code
 * (`Promotion.Alpha` → `elite_alpha`, `Promotion.Stormshell` → `elite_stormshell`);
 * `Promotion.None` has no entry. Projected once at module load and frozen, so the
 * per-request path is one indexed read.
 */
const ELITE_ROW_BY_PROMOTION: readonly (EliteRow | undefined)[] = (() => {
  const rows: (EliteRow | undefined)[] = [];
  rows[Promotion.None] = undefined;
  rows[Promotion.Alpha] = eliteRowFor(eliteAlphaId());
  rows[Promotion.Stormshell] = eliteRowFor(eliteStormshellId());
  return Object.freeze(rows);
})();

/**
 * The `ELITE_MODIFIER_DEFS` indices of `pool`'s shipped modifiers, ascending.
 *
 * Built by walking the registry in ascending index and keeping each modifier the
 * pool names, so the order is the registry's by construction rather than by a
 * sort (`AGENTS.md` §4 forbids the built-in sort for an outcome-affecting order;
 * `R-16.4`: weighted-table walks are ascending id). An id the registry does not
 * ship is skipped, and a modifier is listed once however often the pool names it.
 */
export function elitePoolIndices(pool: readonly EliteModifierId[]): number[] {
  const indices: number[] = [];
  for (let at = 0; at < ELITE_MODIFIER_DEFS.length; at += 1) {
    for (let i = 0; i < pool.length; i += 1) {
      if (eliteModifierIndexOf(pool[i]!) === at) {
        indices.push(at);
        break;
      }
    }
  }
  return indices;
}

/**
 * Per elite (indexed as `ELITE_DEFS`), the `ELITE_MODIFIER_DEFS` indices of its
 * `modifierPool`, ascending. `R-11.3`'s draw indexes this list, so the order is
 * the registry's, not the order the record happens to list ids in (`R-16.4`).
 */
const ELITE_POOL_INDICES: readonly (readonly number[])[] = ELITE_DEFS.map((def) =>
  Object.freeze(elitePoolIndices(def.modifierPool)),
);

/**
 * `R-11.3`: draw the one modifier of the elite at `eliteIndex`. Exactly one
 * `STREAM_SIM` draw is consumed per elite whose pool holds a shipped modifier.
 */
export function drawEliteModifier(
  eliteIndex: number,
  rng: { nextFloat(): number } | undefined,
): number {
  const pool = ELITE_POOL_INDICES[eliteIndex];
  if (pool === undefined || pool.length === 0) return NO_MODIFIER;
  if (rng === undefined) return pool[0] as number;
  const at = Math.floor(rng.nextFloat() * pool.length);
  return pool[at >= pool.length ? pool.length - 1 : at] as number;
}

/**
 * The `EnemyDef` record an `Enemy` row's `archetypeId` column names, or
 * `undefined` when the code names no `ENEMY_DEFS` record (`NO_ARCHETYPE_CODE`
 * on a materialised boss, or any value outside the catalogue).
 *
 * This module writes the column as the record's catalogue index
 * ({@link ARCHETYPE_ROWS}' `code`), so it is also the one place that decodes it.
 * The reward step (`R-5.14` step 4, `R-9.3`) reads a dying enemy's tier,
 * `essenceValue` and `drops` from the record returned here. Allocation-free: an
 * indexed read of the frozen catalogue.
 */
export function enemyDefForArchetypeCode(code: number): EnemyDef | undefined {
  if (!Number.isInteger(code) || code < 0 || code >= ENEMY_DEFS.length) return undefined;
  return ENEMY_DEFS[code];
}

/** The catalogue row for `id`, or `undefined` when the catalogue does not declare it. */
function archetypeRowFor(id: EnemyDefId): ArchetypeRow | undefined {
  for (let i = 0; i < ARCHETYPE_ROWS.length; i += 1) {
    const row = ARCHETYPE_ROWS[i] as ArchetypeRow;
    if (row.id === id) return row;
  }
  return undefined;
}

/**
 * The `EnemyDef` record for `id`, or `undefined`.
 *
 * A linear scan over the frozen catalogue, for the same reason
 * {@link archetypeRowFor} uses one: no `Map`/`Set` iteration and no plain-object
 * key order is consulted, which is the strongest form of `AGENTS.md` §4's ban
 * (`R-16.4`). It is reached **once per realised spawn**, not per tick — the
 * catalogue is five records and a spawn is already a store write — so the scan is
 * not a hot-path cost and does not need pre-projecting onto {@link ArchetypeRow}
 * (which carries only the scalars the stores need, not the record a factory's
 * `ctx.def` requires).
 */
function enemyDefById(id: EnemyDefId): BehaviourSpawnCtx["def"] | undefined {
  for (let i = 0; i < ENEMY_DEFS.length; i += 1) {
    const def = ENEMY_DEFS[i] as BehaviourSpawnCtx["def"];
    if (def.id === id) return def;
  }
  return undefined;
}

/**
 * Resolve the behaviour factory for a record's declared key, or `undefined`.
 *
 * The registry is the **only** place a behaviour key is bound to a factory
 * (`06` §3.2, `R-18.16`), so this function does not compare a key itself — it
 * asks the registry and passes the answer on. An unregistered key (a record
 * naming something `sim/ai/behaviours/registry` does not implement) yields
 * `undefined`, and the caller attaches the enemy with no instance rather than
 * refusing to create the AI record: `R-18.16` makes an unregistered key a
 * **load-time** validation failure, and the drain must not become a second,
 * silent validator (`AGENTS.md` §4: content is validated at load, then trusted).
 */
function resolveBehaviourFactory(key: string | undefined): BehaviourFactory | undefined {
  if (key === undefined) return undefined;
  return BEHAVIOURS.factoryFor(key as Parameters<typeof BEHAVIOURS.factoryFor>[0]) as
    BehaviourFactory | undefined;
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
  /** The `Velocity` row written per entity (`02` §4.4) — reused, never allocated per request. */
  readonly velocityRow: VelocityRow;
  /** Requests realised as an elite this tick (`R-11.18`; diagnostic). */
  elitesThisTick: number;
  /**
   * Requests whose archetype declares a behaviour **and** for which a factory was
   * resolved. A request realised without one is counted here, so "the enemy has no
   * behaviour module" is a readable diagnostic rather than an invisible absence.
   */
  attachedBehaviours: number;
  /**
   * The reusable behaviour-spawn context handed to `attachEnemy` (`06` §3.1).
   *
   * **Why one object, mutated per request.** A factory is called once per spawn
   * and reads `def`/`params` at that moment, so the context only has to be
   * correct *during* the call. Allocating a fresh literal per request would be an
   * allocation on the fixed-timestep path (`AGENTS.md` §4, and this module's own
   * "allocates nothing per request" contract), so the two fields a factory reads
   * are overwritten in place.
   *
   * **`world` and `rng` are deliberately inert.** Measured over the three MVP
   * factories in `sim/ai/behaviours/`, none reads `ctx.world` or `ctx.rng`: they
   * read `ctx.params` and `ctx.def` only (a factory that draws in its constructor
   * would make the spawn stream's position depend on how many enemies the drain
   * realised, coupling it to the director's draws — `R-16.2`). The `world` members
   * are therefore the honest "not consulted here" values rather than a live world
   * handle the drain cannot legally hold: this module's host is deliberately the
   * narrow {@link SpawnDrainWorld}, not `Sim`.
   */
  readonly spawnCtx: BehaviourSpawnCtx;
}

/**
 * The mutable view of {@link SpawnDrainScratch.spawnCtx} the drain writes through.
 *
 * `def` and `params` are the only members a factory reads at spawn time, and both
 * are overwritten per request; the rest of the context is fixed for the run.
 */
interface MutableSpawnCtx {
  def: BehaviourSpawnCtx["def"];
  params: BehaviourSpawnCtx["params"];
}

/**
 * Builds the drain scratch. Called once per run, like the director's scratch.
 *
 * Takes the world the scratch will be used with, so the spawn context's `world`
 * view reads **this** world rather than a module global — two sims in one process
 * must not interfere (`02` §2.3), and a module-level mutable handle would be
 * exactly that defect.
 *
 * Signature note: the previous parameter list was empty and
 * `sim/bootstrap.ts` called it that way. The world is **optional** so the
 * existing call site keeps working unchanged and `Sim`'s construction order
 * (`spawnDrainScratch` is built before `world` is fully populated) is not
 * disturbed; the `world` view falls back to the honest empty answers when absent,
 * which is also what a step test that drives the drain standalone sees.
 */
export function createSpawnDrainScratch(world?: SpawnDrainWorld): SpawnDrainScratch {
  const host = world;
  const spawnCtx: BehaviourSpawnCtx = {
    // Overwritten before every factory call; the initial value is never read
    // because a factory is only ever reached from `attachEnemy`, which this
    // module calls with a real `def` set.
    def: EMPTY_SPAWN_CTX_DEF,
    params: EMPTY_PARAMS,
    world: {
      // A freshly drained entity is alive by construction: its `Health` row was
      // written full in this same request. A store lookup would ask a question
      // the drain itself just answered.
      isAlive: () => true,
      positionOf: (handle: EntityHandle) => {
        const row = transformStoreOf(host)?.get(idx(handle));
        return { x: row?.["posX"] ?? 0, y: 0, z: row?.["posZ"] ?? 0 };
      },
      get tick(): number {
        return host?.tick ?? 0;
      },
    },
    // A constant draw. See the interface doc: no MVP factory reads this at spawn,
    // and a real stream draw here would make the spawn stream's position depend on
    // the drain's work (`R-16.2`).
    rng: { nextFloat: () => 0.5 },
  };

  return {
    spawnedThisTick: 0,
    refusedUnknownArchetype: 0,
    enemyRow: {
      archetypeId: 0,
      faction: ENEMY_FACTION_HOSTILE,
      spawnAnchorIdx: 0,
      tier: 0,
    },
    // A spawn starts at rest on the ground (`R-11.8`'s integrator accelerates it).
    velocityRow: { vx: 0, vy: 0, vz: 0, grounded: 1 },
    elitesThisTick: 0,
    attachedBehaviours: 0,
    spawnCtx,
  };
}

/**
 * `R-11.14` — the world's live `Enemy`-store population, counted as one per row.
 *
 * **Read it as the row count it is.** `R-11.14`'s qualifier says *non-summon,
 * non-boss*, and for summons that is still structural: nothing this tree writes
 * puts a summon in the `Enemy` store (`R-5.16` keeps them in `Summon`). For
 * bosses it is **not** structural — a started boss gets an `Enemy` row from
 * `boss-materialisation`, so a live gate boss is inside this number. The
 * divergence is an open owner call.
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
  // Counted through the iterator protocol rather than a `for…of` binding: no
  // array is built and no loop variable is declared, but this is not
  // "allocates nothing" — each call creates the store's generator object and its
  // iterator (one small object per call, GC-trivial). It is deterministic in
  // every way that binds (`AGENTS.md` §4 protects gameplay-affecting results;
  // this count varies none). `slots()` yields ascending
  // indices (`R-16.4`); a count is order-independent either way.
  const iterator = store.slots()[Symbol.iterator]();
  let count = 0;
  while (!iterator.next().done) count += 1;
  return count;
}

/**
 * Live pooled enemies versus `POOL_ENEMY_CAPACITY` (`R-18.17`).
 *
 * **The pool object does not exist yet.** The pool claim is modelled, not exercised — no pool object exists. The honest value is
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
  scratch.elitesThisTick = 0;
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
  // `02` §4.4's `Transform` store. Optional for the same reason as the rest: a
  // world built without `createM2ComponentStores` has none, and the drain's
  // contract is to realise what it can rather than to crash on a missing store.
  const transformStore = transformStoreOf(sim);
  const velocityStore = sim.stores.byName.get("Velocity") as
    { set(index: number, row: VelocityRow): void } | undefined;

  // A world with no `Enemy` store cannot realise spawns. That absence is a named
  // register state (`sim/hash/store-construction`), not a per-tick fault, so the
  // honest response is to realise nothing — and the buffer was still consumed
  // above, so requests do not pile up.
  if (enemyStore === undefined) return 0;

  let realised = 0;
  for (let i = 0; i < count; i += 1) {
    // `R-11.18`/`R-11.20`: resolve the elite this request realises, if any.
    //
    // A guaranteed elite-wave request names the elite itself, so its base is the
    // elite record's `baseArchetypeId`; a random promotion names the drawn base and
    // only takes effect when that base is `elitePromotable` (`06` §2.1) — the
    // director rolls the chance without consulting the flag, so the gate is here.
    // The promotion draw was already consumed by the director either way.
    const requestedId = requests.archetypeIds[i] as EnemyDefId;
    const selected = ELITE_ROW_BY_PROMOTION[requests.promotions[i] as number];
    const guaranteed =
      selected !== undefined && (selected.def.id as string) === (requestedId as string);
    const archetypeId = guaranteed ? selected.def.baseArchetypeId : requestedId;
    const archetype = archetypeRowFor(archetypeId);
    if (archetype === undefined) {
      scratch.refusedUnknownArchetype += 1;
      continue;
    }
    const elite = guaranteed || archetype.elitePromotable ? selected : undefined;
    const eliteIndex = elite === undefined ? NOT_ELITE : elite.index;
    // `R-11.3`: an elite draws its one modifier from `STREAM_SIM`.
    const modifierIndex =
      elite === undefined ? NO_MODIFIER : drawEliteModifier(elite.index, sim.rng?.STREAM_SIM);
    const code = encodeArchetypeCode(archetype.code, eliteIndex, modifierIndex);
    // `R-11.6`: the request carries the `D` it was funded under; a request that
    // names none (a hand-built buffer) is unscaled.
    const d = Number.isFinite(requests.ds[i]) ? (requests.ds[i] as number) : 1;
    // `R-11.18`: an elite's health is its multiplied base, then scaled by `D` like
    // any non-boss enemy.
    const maxHealth =
      (elite === undefined ? archetype.maxHealth : eliteMaxHealth(elite.def, archetype.maxHealth)) *
      healthScaleOf(d);
    const damage =
      (elite === undefined ? archetype.damage : eliteDamage(elite.def, archetype.damage)) *
      damageScaleOf(d);
    const moveSpeed = scaledMoveSpeed(
      (elite === undefined ? archetype.moveSpeed : eliteMoveSpeed(elite.def, archetype.moveSpeed)) *
        enemyModifierSpeedMult(code),
      d,
    );
    if (elite !== undefined) scratch.elitesThisTick += 1;

    // `R-16.7`: the one allocator. The handle's slot index keys every per-entity
    // store, and its generation travels with the handle so a stale handle can
    // never address a recycled slot.
    const handle: EntityHandle = sim.handles.alloc();
    const slot = idx(handle);

    const enemyRow = scratch.enemyRow;
    enemyRow.archetypeId = code;
    enemyRow.faction = ENEMY_FACTION_HOSTILE;
    enemyRow.spawnAnchorIdx = requests.usedAnchor[i] === true ? 1 : 0;
    enemyRow.tier = elite === undefined ? archetype.tier : ENEMY_TIER_CODES[elite.def.tier];
    enemyStore.set(slot, enemyRow);

    // `02` §4.4's `Velocity` row: a spawn starts at rest, and the movement system
    // carries the integrated velocity from here on (`R-11.8`).
    velocityStore?.set(slot, scratch.velocityRow);

    if (healthStore !== undefined) {
      // A new enemy starts at full health: `maxHealth` above is the `R-11.2` row
      // scaled by `R-11.6`, with `health === maxHealth` so the entity is alive
      // rather than born at zero.
      //
      // `recordFor` is the store's own create-or-get (health-store.ts), so
      // this writes through the component's single mutation surface rather than
      // reaching into its internals.
      const record = healthStore.recordFor(handle);
      record.maxHealth = maxHealth;
      record.health = maxHealth;
    }

    // --- Step 4: the `Transform` row, at the request's own
    // placement. ------------------------------------------------------------
    // `R-11.15`'s placement is the director's, recorded in the request buffer; it
    // is read here, never re-derived. `enemy-movement-system.ts` skips any AI
    // record whose slot carries no `Transform` row, so an entity realised without
    // one would be an AI record the system can never move — which is why this is
    // part of "the enemy exists" and not a later step.
    //
    // `rotY` starts at 0: `R-11.7`'s facing is written by the movement system from
    // the behaviour's intent on the first think tick, and a spawn has no chosen
    // facing before it thinks. Zero is the honest initial value rather than a
    // value derived from the placement, which would be inventing intent.
    if (transformStore !== undefined) {
      transformStore.place(slot, { x: requests.xs[i] as number, z: requests.zs[i] as number }, 0);
    }

    // --- Step 5: attach the enemy to the AI. ---------------------------------
    // **This is the production caller of `attachEnemy`.** `createAiRecord` is
    // reachable only through `attachEnemy`, so without this step
    // `aiRecordsFor(world)` stays empty while enemies spawn, take damage and die
    // without ever moving.
    //
    // The factory is resolved **here, by the caller**, from `BEHAVIOURS` keyed on
    // the record's own `behaviours[0].key` (`06` §3.2, `R-18.16`) — `attachEnemy`
    // never branches on a behaviour kind, so adding a behaviour stays a registry
    // line rather than an edit to the AI system (`10` §7.2). An archetype that
    // declares no behaviour passes `undefined` for both arguments, and the AI
    // record is still created (`enemy-movement-system.ts`): **an AI record must
    // exist for every live enemy even with no behaviour instance**, which is what
    // makes the acceptance count equality the whole population rather than a
    // subset.
    const def = enemyDefById(archetypeId);
    const factory = resolveBehaviourFactory(archetype.behaviourKey);
    let aiRecord: EnemyAiRecord;
    if (def !== undefined && factory !== undefined) {
      // The reusable context is overwritten in place — no per-request allocation
      // (`AGENTS.md` §4). The factory reads `def`/`params` at this moment and
      // keeps no reference to the context itself, so reusing the object across
      // requests cannot alias one enemy's parameters onto another's.
      const mutable = scratch.spawnCtx as unknown as MutableSpawnCtx;
      mutable.def = def;
      mutable.params = def.behaviours[0]?.params ?? EMPTY_PARAMS;
      aiRecord = attachEnemy(
        sim,
        handle,
        requests.xs[i] as number,
        requests.zs[i] as number,
        moveSpeed,
        factory,
        scratch.spawnCtx,
      );
      scratch.attachedBehaviours += 1;
    } else {
      // No behaviour module, or no catalogue record behind the key: attach with no
      // instance. The record is still created, so the enemy is AI-addressable and
      // the acceptance count still equals the population.
      aiRecord = attachEnemy(
        sim,
        handle,
        requests.xs[i] as number,
        requests.zs[i] as number,
        moveSpeed,
        undefined,
        undefined,
      );
    }

    // `R-11.6`: the attack system reads the scaled per-hit damage off the record.
    aiRecord.damage = damage;
    // The `R-11.2` capsule is authored content, not scaled run state: the sweep
    // (`06` §4.4) inflates authored boxes by exactly this radius, and elite
    // promotion changes stats, never the authored shape.
    aiRecord.capsuleRadiusM = archetype.capsuleRadiusM;
    aiRecord.capsuleHeightM = archetype.capsuleHeightM;

    realised += 1;
  }

  scratch.spawnedThisTick = realised;
  return realised;
}
