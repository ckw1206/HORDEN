/**
 * `sim/bootstrap` — the sim's construction entry point (10-modules.md §3.1,
 * spec `02` §2). It builds the initial `World` from the injected
 * `SimDeps` and exposes `createSim` (`02` §2.1). Its sibling `sim/step` owns the
 * other charter §2.6 entry point, `stepSimulation`, and drives the registered
 * systems; it is separate because driving them needs the `systems/registry`
 * value, which `sim/bootstrap` must not import (the `IR-8` cycle that would
 * follow, `10` §5). Both are re-exported from `sim/index`.
 *
 * ```ts
 * export function createSim(deps: SimDeps): Sim;
 * export function stepSimulation(sim: Sim, dtTicks: number, input: InputFrame): void;
 * ```
 *
 * The two signatures above are `02` §2.1's (the owner of `createSim`'s
 * signature): parameter names `deps`, `sim`, `dtTicks`, `input`, arity and
 * types. `charter` §2.6 names the same first argument `world` in prose, and
 * `R-14.12` uses `world` there too; the typed signature is `02` §2.1's. The
 * discrepancy is recorded as a concern in the task report rather than silently
 * reconciled.
 *
 * Determinism (AGENTS.md §4). `createSim` is pure in its `deps` (`02` §2.1):
 * it reads no ambient state, imports no module-global singleton, and touches no
 * DOM, WebGL or timer — the seams are injected precisely so two `Sim` instances
 * in one Vitest process are independent (`02` §2.3). No non-deterministic time or
 * randomness source appears in sim code (R-16.3).
 *
 * Scope (`15` §5 M1): the world holds a player capsule and nothing else — no
 * combat, no enemies, no content. `stepSimulation` (`sim/step`) advances whole
 * ticks only; the fractional accumulator is L3's and is **not** sim state
 * (`02` §3.1).
 */

import type { DifficultySetting } from "@/content/balance";
import { createDefenseState, type DefenseState } from "./defense/state";
import type { ContentRegistry } from "@/content/registry";
import type { RunMode, SessionPhase } from "@/core/content-enums";
import type { EventSink } from "@/core/contracts";
import { createPerfCounterChannel, type PerfCounterSink } from "@/core/perf";
import type { InputFrame } from "@/core/input";
import type { RngFactory, RngStreams } from "@/core/rng";
import type { Vec3 } from "@/core/math";
import type { SimClock } from "@/core/time";
import { EntityTable } from "./ecs/entity";
import { DestroyQueue } from "./ecs/lifecycle";
import { DamageQueue, createM2ComponentStores, storeReleaseForWorld } from "./combat";
// The player entity's allocation writer. `sim/player` imports
// `sim/combat` and `content` only, never `bootstrap`, so this edge closes no
// `IR-8` cycle — the same one-directional shape `sim/spawn` and `sim/stage` use.
import { allocatePlayerEntity, createCoPlayers, placeCoPlayers } from "./player";
import { startRunClass, type RunClass } from "./player/run-class";
import { createSystemScratch, type SystemScratch } from "./system-scratch";
import { SpatialHashGrid } from "./spatial";
import { createRunProgression, type RunProgression } from "./progression/run-progression";
import {
  foldRunStartEntries,
  runMaxHealthFlat,
  runMaxHealthLastTerm,
  runMaxHealthPct,
} from "./progression/derived-stats";
import type { WeaponType } from "@/content/classes";
import type { BuildEntry } from "@/content/gear";
import type { BuildTuning } from "@/content/skill-trees";
import { resolveChallenge } from "@/content/challenges";
// The run-start loadout publication and its load-time catalogue predicate
// (`R-5.2`).
//
// **Why the leaf and not `./progression`'s barrel.** The barrel re-exports
// `./loadout`, which imports `sim/abilities`' barrel, which reaches
// `sim/abilities/ability-system` → `sim/bootstrap` — a real `no-circular`
// violation. The barrel is the wrong edge for this consumer; `bootstrap.ts` already imports its other progression dependency
// the same way (`./progression/run-progression`, above), and
// `start-loadout-caller.ts` imports `World` as a **type only**, so this leaf edge
// is genuinely acyclic rather than merely tolerated.
import {
  checkCreatureChoice,
  findCreatureLoadout,
  loadoutAbilitiesAreLoaded,
  publishStartingLoadout,
} from "./progression/start-loadout-caller";
import { applyCreatureTrait } from "./progression/creature-trait";
import type { AbilitySlots } from "./abilities/slots";
// A **value** import, and `IR-8`-safe: `sim/spawn` imports only `core`/`content`
// leaves and never `bootstrap`, so there is no cycle. It is what makes the world
// member a real director state at tick 0 rather than a lagged number.
import {
  createSpawnDirectorScratch,
  createSpawnDirectorState,
  createSpawnDrainScratch,
  createSpawnRequestBuffer,
  type SpawnDirectorScratch,
  type SpawnDirectorState,
  type SpawnDrainScratch,
  type SpawnRequestBuffer,
} from "./spawn";
// The AI table and the AI system's scratch, from their leaf modules: neither
// imports `bootstrap` (the system that does, `enemy-movement-system`, is not
// imported here), so there is no `IR-8` cycle.
import { createEnemyAiTable, type EnemyAiTable } from "./ai/enemy-ai-registry";
import { createEnemyAiScratch, type EnemyAiScratch } from "./ai/enemy-ai-scratch";
// `sim/stage` and `sim/session` are value-imported for the same `IR-8`-safe
// reason as `sim/spawn` above: neither imports `bootstrap` (measured —
// `sim/session` imports zero sim siblings; `sim/stage` imports only itself and
// `core`/`content`), so there is no cycle. The world member is a real
// `StageFsm` at tick 0 rather than a lagged number, and the session FSM is
// constructed **over** the world so `run.phase` has exactly one writer
// (`R-1.14`: transitions are the only way state changes).
import { createStageFsm, type StageFsm } from "./stage";
import {
  createTerminationScratch,
  createWorldSessionFsm,
  type TerminationScratch,
  type WorldSessionFsm,
} from "./session";
import { DEFAULT_MAP_ID, requireMap, vigilRegionKey } from "@/content/maps";
// `sim/round/types` imports only `core`/`content` leaves, so there is no cycle.
import { createRoundState, type RoundState } from "./round/types";
import { createLootState, type LootState } from "./loot";

/** `RunConfig.difficulty` in the sim's lowercase `R-11.5` form. */
function difficultySettingOf(difficulty: RunConfig["difficulty"]): DifficultySetting {
  switch (difficulty) {
    case "Easy":
      return "easy";
    case "Hard":
      return "hard";
    case "Normal":
      return "normal";
  }
}

/**
 * The per-run configuration `createSim` receives (`02` §2.1). These fields are
 * fixed at run start and are read from the config, never from the DOM mid-run
 * (R-14.11).
 */
export interface RunConfig {
  /** The run mode (R-1.3). */
  readonly mode: RunMode;
  /** The starting difficulty (R-11.5). */
  readonly difficulty: "Easy" | "Normal" | "Hard";
  /** The creature the run starts as (R-15.8). */
  readonly creatureId: string;
  /**
   * The creature ids the profile owns (R-15.7). When supplied, a creature outside the list
   * starts no loadout (the run is honestly idle) instead of borrowing another creature's
   * kit. Absent means no profile gate, as in a headless run.
   */
  readonly ownedCreatureIds?: readonly string[];
  /** The run seed (u32) the RNG streams are seeded from (R-1.2, R-16.1). */
  readonly runSeed: number;
  /**
   * Render-motion reduction (R-14.11). It reaches sim only as the single
   * documented exception — the `BOSS_INTRO` duration (R-4.6, R-12.9) — and is
   * otherwise a render/UI concern. Optional; absent means off.
   */
  readonly reduceMotion?: boolean;
  /**
   * The Challenge laid over the run (R-1.17), by `ChallengeDef.id`. Absent means no challenge:
   * every modifier is neutral and the run hashes as it did before the layer existed.
   */
  readonly challengeId?: string;
  /**
   * The map the run plays (R-26.1), by `MapDef.id`. Absent means Verdant Wilds, and such a
   * run is bit-for-bit the run it was before a second map existed.
   */
  readonly mapId?: string;
  /**
   * `R-22.8`, `R-23.15` — the permanent build folded from the class's equipped gear at launch:
   * clamped stat lines joined to the in-run pools at run start. Absent or empty means no gear,
   * and such a run keeps the hash it had before gear existed. Hashed when non-empty (`R-22.8`).
   */
  readonly buildEntries?: readonly BuildEntry[];
  /**
   * `R-22.7`, `R-22.8` — the heartwood ids the class's allocated tree nodes grant, ascending. The
   * heartwoods' stat entries are inside `buildEntries`; the ids carry the non-stat effects (a
   * projectile add, a status-duration factor). Absent or empty means none, and such a run keeps
   * the hash it had before the tree existed. Hashed when non-empty (`R-22.8`).
   */
  readonly heartwoods?: readonly string[];
  /**
   * D-680 — players in the run, `1..PLAYER_LIMIT` (default 1). A solo run is hash-identical to
   * before co-op; more players add per-player positions (`RunProgression.coPlayers`).
   */
  readonly playerCount?: number;
  /**
   * `R-22.16`, `R-22.19` — the tunings the class's held skills make to its abilities, ascending
   * by ability id then field. Absent or empty means none, and such a run keeps its hash. Hashed
   * when non-empty (`R-22.19`).
   */
  readonly buildTunings?: readonly BuildTuning[];
  /**
   * `R-22.17`, `R-22.19` — the signature upgrade ids the run's first XP level-up offer places
   * first, in order. Absent or empty means none. Hashed when non-empty.
   */
  readonly guaranteedOffers?: readonly string[];
  /**
   * `R-23.3`, `R-23.15` — the equipped weapon's type; absent means the class default. Always
   * hashed, as one byte after the difficulty setting (`R-16.5`).
   */
  readonly weaponType?: WeaponType;
}

/**
 * The session phase and outcome the `World` carries (`02` §2.2's `run` row):
 * the FSM state (R-1.14), the `runTimeS` basis (R-1.15), the outcome (R-1.11)
 * and the `runSeed` (R-1.2).
 *
 * **`regionIndex` is gone, and `world.stage.regionIndex` is its one owner.**
 * A second copy of the number the stage machine carries would be the
 * two-sources-of-truth defect class `AGENTS.md` §1 names, so none is kept here
 * or projected: `R-13`'s region index is **the stage machine's**, because the
 * machine is what advances it (`transitionRegion`). The `R-16.5` fold follows
 * the same decision — `02` §7.4 step 3's fourth run sub-field is the *stage*
 * FSM's region index, folded once, through `world.stage`.
 */
export interface RunState {
  /** The session FSM phase (R-1.14). */
  phase: SessionPhase;
  /** Elapsed gameplay seconds; advances only in live phases (R-1.15). */
  runTimeS: number;
  /** The run outcome once resolved, else `null` (R-1.11). */
  outcome: "won" | "lost" | null;
  /** The run's deterministic seed (R-1.2). */
  readonly runSeed: number;
}

/**
 * The `SparseSet<EntityMeta>` of `02` §2.2's `handles` row — index/generation
 * and the free-list (R-16.7). `EntityTable` is declared in `sim/ecs`; bootstrap
 * consumes it, it does not redeclare it.
 *
 * **A free is a release.** `bootstrapSim` constructs the table with
 * `storeReleaseForWorld`, so `world.handles.free(handle)` releases the handle's
 * per-entity stores before the slot is recycled (`R-7.7`, `R-8.1`) — there is no
 * reachable free that skips the release.
 */
export type EntityHandles = EntityTable;

/**
 * The `ComponentStores` aggregate of `02` §2.2's `stores` row. `sim/ecs` owns the store
 * *mechanism* (`SoAStore`/`AoSStore`) and the per-store side
 * (`STORE_STORAGE_SIDE`); the concrete component set lands with the systems that
 * write it.
 *
 * **Populated at construction.** `createSim` builds the stores M2 owns
 * (`Health`, `Projectile`, `StatusEffects`; `sim/combat/component-stores`) into
 * `byName`, so the systems and the `R-16.5` fold (`sim/hash/state-hash`) read
 * **the same** store instances — `02` §7.4's contract. A store that affects
 * a future tick is therefore hashed rather than invisibly held off to the side.
 */
export interface ComponentStores {
  /** The store for a component by its `02` §4.4 store name, or `undefined`. */
  readonly byName: ReadonlyMap<string, unknown>;
}

/**
 * The spatial hash of `02` §2.2's `spatialHash` row (R-2.10). `sim/spatial`
 * owns the uniform grid; `CollisionSystem` rebuilds it every tick and targeting
 * reads it. The world holds the concrete grid so both systems share one
 * broad-phase structure (never a module global, `02` §2.3).
 */
export type SpatialHash = SpatialHashGrid;

/**
 * The enemy/projectile/orb/effect pools of `02` §2.2's `pools` row (R-18.17).
 * `sim/ecs/pools` owns the full `PoolRegistry`; the world holds the
 * registry reference so pools are per-world, never a module global.
 */
export interface PoolRegistry {
  /** Names of the pools this registry owns. */
  readonly kinds: readonly string[];
}

/**
 * The `World`'s spawn-director member type (`02` §2.2's `budget` row).
 *
 * **This is an alias, not a second declaration.** The full `R-11.12` director
 * state is owned by `sim/spawn/spawn-director` — `SpawnDirectorState` is the
 * single declaration site (`AGENTS.md` §1). This name exists because the member
 * is spelled `budget` for the `R-16.5` manifest, and because `sim/index.ts`'s
 * public surface has exported `SpawnBudgetState` since M1; both are consumers of
 * the director's type, not owners of a rival shape.
 *
 * **Why `bootstrap` may import it.** `sim/spawn` imports only `core`/`content`
 * leaves and never `bootstrap`, so this import creates no `IR-8` cycle —
 * verified by `grep -rn bootstrap src/sim/spawn/*.ts`, which matches only prose.
 * The earlier structural stub existed because that was believed to be a cycle
 * risk; it is not, and the stub was the reason `world.budget` could not be
 * handed to `stepSpawnDirector` without a cast.
 *
 * **`accumulator` is the field name, not `budget`.** Reusing `budget` for both the
 * member and its field would make the manifest path read `["budget", "budget"]` —
 * two names for one value — so the field is the director's own `accumulator`.
 * The manifest **key** is `budget`.
 */
export type SpawnBudgetState = SpawnDirectorState;

/**
 * The per-tick deferred queues of `02` §2.2's `queues` row (§4.3, §5.4, §9):
 * damage, spawn, destroy and event queues. The destroy queue is
 * `DestroyQueue` (`sim/ecs/lifecycle`).
 * Each queue is drained at a fixed point in the tick so nothing observes a
 * half-drained queue.
 */
export interface DeferredQueues {
  /** Handles awaiting two-phase destruction (§4.3). */
  readonly destroy: DestroyQueue;
  /** Damage instances awaiting pipeline resolution (`02` §5.3 row 10, R-18.6). */
  readonly damage: DamageQueue;
}

/**
 * A pending targeting request the ability system fills and the targeting system
 * drains each tick (`02` §5.3 rows 6/7, R-5.6). Declared here structurally so the
 * `World` member has a type without `bootstrap` importing `sim/systems`
 * (an `IR-8` cycle). The string unions are `03-combat.md` §5's; the two system
 * files and the targeting service all name them, so no numeric encoding is
 * invented.
 */
export interface TargetRequest {
  /** The ability instance's slot index; the `Target` row written on resolve. */
  readonly requesterIndex: number;
  /** The ability origin (capsule centre or muzzle), metres (`R-5.6`). */
  readonly origin: Vec3;
  /** Ability range in metres; `RANGE_EPSILON_M` is added by the service. */
  readonly rangeM: number;
  /** The faction this request selects (`R-5.6`). */
  readonly targetFilter: "enemy" | "player";
  /** Whether a candidate must be in line of sight (`R-5.7`). */
  readonly requireLineOfSight: boolean;
  /** The strategy to resolve (`R-5.6`). */
  readonly strategy:
    | "nearest"
    | "lowest_health"
    | "highest_health"
    | "random_valid"
    | "directional"
    | "ground_targeted"
    | "self_centered";
  /** Aim direction; required for `directional` (`R-5.6`). */
  readonly aimDir?: Vec3;
}

/**
 * The `World` — a plain data aggregate (`02` §2.2). Every field below traces to
 * a row of that table; a field with no owner would be a defect. It is not a
 * cross-layer type: `render`/`ui` read snapshots, never the world (AGENTS.md §3).
 */
export interface World {
  /** Monotonic tick counter (R-1.1). */
  tick: number;
  /** The session phase, `runTimeS` basis, outcome, seed (R-1.2, R-1.11, R-1.14, R-1.15). */
  run: RunState;
  /**
   * The run's world-progression state machine (`07` §8; `R-1.5`, `R-1.6`,
   * `R-1.10`, `R-1.12`, `R-13`).
   *
   * **A `World` member, and the single owner of `R-13`'s region index.** The
   * machine is the thing that advances region index, region id, the wave clock
   * and the `R-1.10` award counter, so it is gameplay state a future tick depends
   * on — which is exactly what `R-16.5` hashes. `RunState.regionIndex` used to
   * duplicate the machine's index; it was deleted rather than projected so the
   * number has one home (`AGENTS.md` §1).
   *
   * Seeded in `bootstrapSim` from `RunConfig.mode`, so a Classic run starts in
   * `REGION_ENTER` at region 1 and a Survival run starts in `WAVE_ACTIVE` with no
   * region (`R-1.12`) — a real machine at tick 0, not a placeholder a system would
   * upgrade on first run.
   */
  stage: StageFsm;
  /**
   * The round loop's state (`R-19.3`, `02` §2.2): the round index, the active event and
   * its effect state, the previous event id, `pendingRoundChoice` and the event-set
   * modifiers. `RoundSystem` is the single writer. Hashed at `R-16.5` step 3, beside
   * the stage machine.
   */
  round: RoundState;
  /**
   * The run loot (`R-23.12`, `R-23.14`): the pooled pickups on the ground and the ledger of what
   * has been collected. `sim/loot` is the single writer. Hashed at `R-16.5` (`R-23.14`).
   */
  loot: LootState;
  /** The SoA/AoS component stores (§4.4). */
  stores: ComponentStores;
  /** Index/generation + free-list; a free is a store release (R-16.7). */
  handles: EntityHandles;
  /** The five named stream states (R-16.1). */
  rng: RngStreams;
  /** The uniform grid, rebuilt per tick (R-2.10). */
  spatialHash: SpatialHash;
  /** The enemy/projectile/orb/effect pools (R-18.17). */
  pools: PoolRegistry;
  /**
   * The spawn director's `R-11.12` accumulator — the **single** owner of the
   * spawn budget, spent by `SpawnSystem` each tick.
   *
   * Named `budget` because `02` §2.2's row is named that and the `R-16.5`
   * manifest keys on it; the **value** it holds is the director's own state
   * object, so there is no second accumulator anywhere. It is a `World` member
   * (not `Sim`) because it is gameplay state a future tick depends on, which is
   * exactly what `R-16.5` hashes.
   */
  budget: SpawnBudgetState;
  /**
   * The spawn requests the director has funded and the drain has not yet
   * realised (`R-11.12`, `R-11.13`): `SpawnSystem` (order 300) and the round
   * effects (order 1375) fill it, and the drain (`BossStartSystem`, order 250)
   * realises it on the **next** tick. It therefore carries state across the tick
   * boundary — placement, archetype, promotion and the `R-11.5` `D` each enemy is
   * scaled by (`R-11.6`) — so it is a `World` member and `R-16.5` folds every
   * column for its `count` rows (step 2b).
   *
   * `Sim.spawnScratch.requests` is **this same object**, so the director and the
   * drain keep writing and reading it through the scratch they already take.
   */
  spawnRequests: SpawnRequestBuffer;
  /**
   * The enemy AI table (`06` §3, `R-11.7`): one `EnemyAiRecord` and one
   * behaviour instance per enemy, by slot index. The records hold the aggro FSM,
   * the attack timers, the scaled damage and move speed (`R-11.6`), the stored
   * intent, the neighbours each enemy's last think found and the module memory —
   * all read on later ticks — so `R-16.5`
   * folds them, per occupied slot in ascending order (step 2b).
   */
  enemyAi: EnemyAiTable;
  /** The latched frame for this frame's ticks (R-14.6). */
  input: InputFrame;
  /** The damage, spawn, destroy and event queues (§4.3, §5.4, §9). */
  queues: DeferredQueues;
  /**
   * The run-scoped progression state (`05` §1.1): level (R-9.6), XP (R-9.7), the
   * level-up queue/FSM (R-9.8), the `R-10.11` applied-count map and the live XP
   * orbs (R-9.2). **A `World` member so the `R-16.5` hash reads the run's real
   * progression with no argument to forget** (the `02` §2.2 table lists
   * this row and `02` §7.4 step 4 folds it).
   */
  progression: RunProgression;
  /**
   * The run's ability slot layout (`04` §5.3, `R-5.1`/`R-5.2`): the active,
   * passive and ultimate instance arrays. **A `World` member so the `R-16.5`
   * hash reads the run's real ability layout with no side-channel** (a
   * per-world `WeakMap` in `sim/abilities` would be invisible to the hash, so a
   * run could gain/level/evolve an ability without the replay hash moving). `null` until the run-start loadout is built (`R-5.2`),
   * which is the honest "no loadout yet" state the `AbilitySystem` reads as idle.
   */
  slots: AbilitySlots | null;
  /**
   * The creature's own tag set (`R-10.6`), fixed at run start: the universe the level-up
   * offers' `compatibleTags` resolve against. A run constant, never written after
   * `bootstrapSim`, so the `R-16.5` hash has nothing to fold.
   */
  readonly creatureTags: readonly string[];
  /**
   * The run's class block (`R-20.1`–`R-20.3`): base health, move-speed multiplier, basic
   * attack and dash style, fixed at run start from the creature record. `null` for a run
   * with no creature record (a fixture) or a creature the profile does not own. A run
   * constant, never written after `bootstrapSim`, so the `R-16.5` hash has nothing to fold.
   */
  playerClass: RunClass | null;
  /**
   * The run's `reduceMotion` flag (`R-14.11`), fixed at run start from `RunConfig`. Its one
   * sim reader is the `BOSS_INTRO` length (`R-4.6`, `R-12.9`); a run constant, so the
   * `R-16.5` hash has nothing to fold.
   */
  readonly reduceMotion: boolean;
  /**
   * The run's `R-11.5` difficulty setting in the sim's lowercase form, fixed at run start
   * from `RunConfig.difficulty` and never written after `bootstrapSim`. Every `D` the run
   * computes (the director, the boss encounters, the round-event spawns) reads it here.
   * Hashed at the `R-16.5` seed step beside the content version: it is part of what makes
   * two runs of one seed the same run.
   */
  readonly difficultySetting: DifficultySetting;
  /** The content fingerprint, folded into the hash seed (R-16.8). */
  contentVersion: string;
}

/**
 * The sim handle `createSim` returns (`02` §2.1). It owns the `World` and the
 * injected seams; the world is the only mutable gameplay state, and the seams
 * are how time, randomness, content and event delivery enter — never a global.
 */
export interface Sim {
  /** The mutable world aggregate. */
  readonly world: World;
  /**
   * The run session FSM bound to this world's `run.phase` (`R-1.14`).
   *
   * **The single writer of `world.run.phase`.** `R-1.14` says *"transitions are
   * the only way state changes"*, and this seam is how that is executable: it
   * holds the legal-transition table and commits to the world only after the
   * table accepts, so an illegal phase change cannot be written. Every writer
   * (level-up and the stage transition) goes through here.
   *
   * **Why it is on `Sim`, not `World`.** It is a *seam over* the world, not a
   * second copy of the phase: its `phase` getter reads the FSM it was seeded from,
   * and every write goes through `access.setPhase`. Putting it on `World` would
   * make it a hash input — and `R-16.5` folds the phase itself, once
   * (`RUN_STATE_PLACEMENT.phase`), so folding the seam too would fold the same
   * state twice. Same reasoning as `spawnScratch` and `targetRequests`.
   */
  readonly session: WorldSessionFsm;
  /**
   * The latched frames of co-op players `1..N-1` (D-680), in player order; empty for a solo run.
   * Latched like `world.input` and, like it, not state: a replay supplies them each step. On
   * `Sim`, not `World`, so the hashed World member list is unchanged.
   */
  coInputs: readonly InputFrame[];
  /** The injected tick source; advanceable by hand in tests (R-14.12). */
  readonly clock: SimClock;
  /** The typed, append-only per-tick event sink (R-14.3, `02` §9). */
  readonly events: EventSink;
  /**
   * Pending targeting requests the ability system fills and `TargetingSystem`
   * drains each tick (`02` §5.3 rows 6/7, R-5.6). This is a per-tick work channel
   * like `DeferredQueues`, not gameplay state: it is emptied within the tick, so
   * it is deliberately on `Sim`, not `World` (`02` §2.2's `World` table has no
   * such row, and the state hash folds the world, not the sim).
   */
  readonly targetRequests: TargetRequest[];
  /**
   * The spawn director's reusable per-tick scratch: the throttle, the
   * archetype draw and the `SpawnRequestBuffer` the director fills.
   *
   * **The throttle, draw and placement are on `Sim`, not `World`.** They are
   * allocation bookkeeping: each is rewritten inside the director's call before
   * it is read, so nothing in them reaches a later tick (`AGENTS.md` §4: the
   * scratch exists so the hot path does not allocate).
   *
   * **`requests` is not scratch.** It is the world's `spawnRequests` member, the
   * same object: the drain realises it on the next tick, from the placement,
   * promotion and `D` it carries, so it is gameplay state that crosses the tick
   * boundary and `R-16.5` folds it there. It is reachable here only so the
   * director and the drain keep the signatures they have.
   */
  readonly spawnScratch: SpawnDirectorScratch;
  /**
   * The spawn **drain's** reusable per-tick scratch: the reusable `Enemy`
   * row the drain writes per request, plus its two refusal diagnostics.
   *
   * **On `Sim`, not `World`, for the same reason as {@link spawnScratch}.** It is
   * allocation bookkeeping, not gameplay state: the row is allocated once and
   * overwritten in place, so the drain allocates nothing per request. Putting it
   * on `World` would force `R-16.5` to classify a buffer whose contents are a
   * per-tick byproduct of state already hashed (`Enemy` rows live in the store the
   * fold reads), which would either duplicate that information or make the digest
   * depend on stale row padding.
   */
  readonly spawnDrainScratch: SpawnDrainScratch;
  /**
   * `EnemyAISystem`'s reusable buffers (`sim/ai/enemy-ai-scratch`): the neighbour
   * query, the behaviour input and the steering input and result.
   *
   * **On `Sim`, not `World`, and not at module scope.** Every member is rewritten
   * before it is read inside the call that reads it, so it carries nothing across
   * enemies or ticks and is not hashed; and holding it per sim is what keeps one
   * sim's neighbours out of another's steering (`02` §2.3).
   */
  readonly enemyAiScratch: EnemyAiScratch;
  /**
   * The run-termination system's reusable per-tick record: whether the
   * run has already ended, the outcome it ended with, the frozen `RunResult`, and
   * the `R-1.11(c)` manual-exit latch.
   *
   * **On `Sim`, not `World`, for the same reason as {@link spawnScratch}.** It is
   * per-tick bookkeeping plus a command latch, not gameplay state: the payload is
   * `Object.freeze`d and read thereafter (`05` §6.4), and hashing it would put a
   * `RunResult` object inside the `R-16.5` fold — a value whose contents are
   * *derived from* fields the fold already reads (`run.runTimeS`, `run.outcome`,
   * `progression.level`, `stage.regionClearAwards`), so folding it would duplicate
   * them and make the digest depend on object construction order.
   *
   * The `R-7.8` lockout itself is **not** here: it is derived from the player's
   * `Health` record's `dyingUntilTick`, which the fold already hashes, so a
   * divergence in the lockout is already visible to the hash.
   */
  readonly terminationScratch: TerminationScratch;
  /**
   * The per-run scratch and write-side caches of `RunTimer` and
   * `PlayerMovementSystem` (`sim/system-scratch`). Not gameplay state and never
   * hashed: each member is rewritten before it is read or re-derived from the
   * world, so it lives on `Sim` rather than at module scope (`02` §2.3).
   */
  readonly systemScratch: SystemScratch;
  /**
   * The write-only profiler counters (`13` §11.4, `core/perf`). Occupies `Sim`
   * rather than `World` because it is **not gameplay state** and must never be
   * hashed (`R-16.5` folds the world; a counter that moved the state hash would
   * make profiling non-deterministic). Sim code increments it; nothing in `sim`
   * reads it (`13` §11.4) — the snapshot publisher refreshes the derived counts
   * once per published frame, and the overlay reads them from the channel's
   * store. Typed as `PerfCounterSink` **and enforced at runtime**: the value is
   * the bare sink facade from `createPerfCounterChannel` — five `void` setters,
   * no counter field, no `snapshot`, no store reference — so neither a direct
   * read (a compile error) nor a cast (`as unknown as PerfCounters`, `.counters`,
   * `.snapshot`, `Object.values`) can yield a counter.
   */
  readonly perf: PerfCounterSink;
  /**
   * D-682: the goddess defense run state; present only in a `defense` run. On `Sim`, like
   * `coInputs`-style run-mode layers, so no other mode's `World` hash changes.
   */
  readonly defense?: DefenseState;
}

/**
 * The injected dependencies of `createSim` (`02` §2.1, §2.3). Each seam is
 * injected rather than global — `Rng` so a test can pin an exact draw, `Clock`
 * so time is advanceable by hand (R-14.12), `ContentRegistry` so a unit test
 * needs three items not the catalogue (R-16.8), `EventSink` so consumers are
 * injected rather than imported (charter §2.3). No seam is optional in
 * production and none may read a module-global singleton (`02` §2.3).
 */
export interface SimDeps {
  /** Builds the five named streams from `runSeed` (R-16.1). */
  readonly rng: RngFactory;
  /** The injected tick source; in tests, manual (R-14.12). */
  readonly clock: SimClock;
  /** Frozen, versioned content (R-16.8). The seam is `ContentRegistry` only (`02` §2.1). */
  readonly content: ContentRegistry;
  /** The typed, append-only event sink (R-14.3, `02` §9). */
  readonly events: EventSink;
  /** Mode, difficulty, creature, seed, meta stats, reduceMotion (R-14.11, R-18.15). */
  readonly config: RunConfig;
}

/**
 * D-682: a defense run drives the Survival engine (one arena, no regions, no portals); the goddess
 * layer in `sim/defense` replaces its spawn cadence and bosses. Every `R-1.12` rule reads this.
 */
export function engineModeOf(mode: RunMode): "classic" | "survival" {
  return mode === "defense" ? "survival" : mode;
}

/** The session phase a fresh run starts in (R-1.14). */
const INITIAL_PHASE: SessionPhase = "RUN_ACTIVE";

/**
 * The neutral `InputFrame` a world holds before the first latched frame arrives
 * (`02` §2.2's `input` row). It is a real value, not a placeholder: zero
 * movement, no buttons, sequence 0.
 */
function emptyInputFrame(): InputFrame {
  return { move: { x: 0, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq: 0 };
}

/**
 * Build the initial `World` from `SimDeps` (10-modules.md §3.1's `sim/bootstrap`
 * `createSim`). Pure in its `deps`: the same `deps` build the same world, because no
 * ambient state is read (`02` §2.1). The five streams are built from
 * `config.runSeed` via the injected `RngFactory` (R-16.1); the world starts at
 * tick 0 with a zeroed spawn budget and an empty spatial hash.
 *
 * **The spawn director state is seeded here, not lagged**.
 * `createSpawnDirectorState("classic", 0)` builds the director's `R-11.12`
 * accumulator and `R-1.6` wave clock at their initial values, so the member is
 * a real director state from tick 0 rather than a bare number that
 * `SpawnSystem` would have to upgrade on first run. `SpawnSystem` reads
 * `world.budget` and never rebuilds it.
 */
export function bootstrapSim(deps: SimDeps): World {
  const { rng, content, config } = deps;

  const world: World = {
    tick: 0,
    run: {
      phase: INITIAL_PHASE,
      runTimeS: 0,
      outcome: null,
      runSeed: config.runSeed,
    },
    // `R-1.4`/`R-1.12`: Classic starts in region 1 and its wave graph; Survival
    // starts in the endless arena's `WAVE_ACTIVE` and never leaves it. The start
    // region is the map's `regionOrder[0]`, its declaration site's own head.
    // D-713: a defense run plays the cleared copy of that region (`vigilRegionKey`).
    stage: createStageFsm(
      engineModeOf(config.mode),
      config.mode === "defense"
        ? vigilRegionKey(config.mapId ?? DEFAULT_MAP_ID)
        : requireMap(config.mapId ?? DEFAULT_MAP_ID).regionOrder[0]!,
    ),
    round: createRoundState(),
    loot: createLootState(),
    stores: { byName: createM2ComponentStores() },
    // The table frees through the world's store release: `free` releases
    // the handle's per-entity stores before the slot is recycled, so a direct
    // `world.handles.free(handle)` releases rather than leaks.
    handles: new EntityTable(storeReleaseForWorld(() => world)),
    rng: rng.create(config.runSeed),
    spatialHash: new SpatialHashGrid(),
    pools: { kinds: [] },
    // The director state IS the accumulator: one field, one truth.
    // `R-1.3`'s mode comes from the run config, so a Survival run starts with
    // Survival's wave/elite cadence rather than Classic's.
    // `R-11.5`/`R-11.16`: the director reads the region index the stage machine owns;
    // Classic starts in region 1, Survival has none (`R-1.12`).
    budget: createSpawnDirectorState(engineModeOf(config.mode), config.mode === "classic" ? 1 : 0),
    spawnRequests: createSpawnRequestBuffer(),
    enemyAi: createEnemyAiTable(),
    queues: { destroy: new DestroyQueue(), damage: new DamageQueue() },
    input: emptyInputFrame(),
    progression: createRunProgression(resolveChallenge(config.challengeId)),
    slots: null,
    // R-10.6: the creature record's tags, or `["any"]` for an id with no record (a fixture).
    creatureTags: findCreatureLoadout(config.creatureId)?.record.tags ?? ["any"],
    playerClass: null,
    reduceMotion: config.reduceMotion === true,
    difficultySetting: difficultySettingOf(config.difficulty),
    contentVersion: content.contentVersion,
  };

  // The player is an entity from tick 0, with a `Health` row
  // initialised from `R-7.11`'s base health and a `Player` row (`02` §4.4). It is
  // allocated after the aggregate exists because the writer needs
  // `world.handles` and `world.stores.byName`; allocating first would require the
  // callback to capture a half-built world.
  //
  // **The handle is deliberately NOT stored on `World`.** `02` §4.4's `Player`
  // store is the design's own seat for "which entity is the player", and two
  // modules already answer that question from it — `sim/ai/enemy-movement-system`'s
  // `playerHandleOf` and `sim/session/run-termination`'s `playerHandle`. A
  // `world.playerHandle` member would be a second, driftable answer to the same
  // question (`AGENTS.md` §1's two-sources-of-truth class, which this milestone
  // has already closed twice — `RunState.regionIndex` and `sim/abilities`' slot
  // `WeakMap`). The store row IS the handle's home.
  //
  // The in-run sums are `0` at run start, so with no class, build or Challenge `maxHealth` is
  // exactly `PLAYER_BASE_HEALTH` (`R-7.1`). A Challenge's max-health multiplier is the last
  // factor (R-1.18).
  //
  // `R-20.3`: the class block is folded first, so the spawn health reads the class's base
  // (`R-20.2`). A creature that cannot start the run (`R-15.7`) folds nothing.
  world.playerClass = startRunClass(
    world.progression,
    checkCreatureChoice(config.creatureId, config.ownedCreatureIds) === "ok"
      ? findCreatureLoadout(config.creatureId)?.record
      : undefined,
    config.weaponType,
  );
  // `R-22.8`: the permanent build joins the in-run pools after the class block (`R-20.3`).
  if (config.buildEntries !== undefined && world.playerClass !== null) {
    foldRunStartEntries(world.progression, config.buildEntries, "build");
    world.progression.buildEntries = config.buildEntries;
  }
  world.progression.coPlayers = createCoPlayers(config.playerCount ?? 1);
  world.progression.coDown =
    world.progression.coPlayers.length === 0
      ? []
      : new Array<number>(1 + world.progression.coPlayers.length).fill(-1);
  placeCoPlayers(world.progression, {
    x: world.progression.playerX,
    y: world.progression.playerY,
    z: world.progression.playerZ,
  });
  if (config.heartwoods !== undefined && world.playerClass !== null) {
    world.progression.heartwoods = config.heartwoods;
  }
  if (config.buildTunings !== undefined && world.playerClass !== null) {
    world.progression.tunings = config.buildTunings;
  }
  if (config.guaranteedOffers !== undefined && world.playerClass !== null) {
    world.progression.guaranteedOffers = config.guaranteedOffers;
  }
  // The build's max-health lines (`R-22.8`) raise the spawn health like any in-run entry (`R-7.1`).
  allocatePlayerEntity(
    world,
    runMaxHealthPct(world.progression),
    runMaxHealthFlat(world.progression),
    runMaxHealthLastTerm(world.progression),
  );

  // D-680: co-op players' entities follow player 0's, in player order, so the k-th `Player` row
  // is player k and a solo run allocates exactly what it did before.
  for (const co of world.progression.coPlayers) {
    co.handle = allocatePlayerEntity(
      world,
      runMaxHealthPct(world.progression),
      runMaxHealthFlat(world.progression),
      runMaxHealthLastTerm(world.progression),
    );
  }

  // --- Publish the run's starting ability loadout (`R-5.2`). ---
  //
  // `publishStartingLoadout` (`sim/progression/start-loadout-caller`) is called
  // here, once. `world.slots` is initialised to `null` above and
  // `AbilitySystem` reads it through `abilitySlotsFor`, whose own docstring says a
  // `null` result is *"an idle system"*, so without this call the player could
  // never fire and `R-1.11(a)`'s victory path would be unreachable.
  //
  // **Why here and not a registered system.** `R-5.2` is a run-START operation,
  // not a per-tick behaviour: `startRunLoadout`'s own docstring says so, and the
  // apply paths (`R-10.9` new ability, `R-10.12` evolution) are the ones that
  // mutate in place. A system runs every tick, so publishing from one would either
  // re-publish each tick — stomping level-ups and evolutions — or need a guard
  // flag, which would be a second source of truth for "has the run started". This
  // is the composition root, which is where "the run begins" is defined, and it is
  // the same shape as `allocatePlayerEntity` above.
  //
  // **`loadoutAbilitiesAreLoaded` is checked here, not assumed.** `AGENTS.md` §4
  // requires content to be validated at load and then trusted, and the predicate
  // exists for exactly this call. A
  // catalogue missing the kit `CREATURE_LOADOUT` names must fail at run start with
  // a named diagnostic rather than producing a run in which the player silently
  // cannot fire, which is the fake-functionality shape §5 forbids.
  if (!loadoutAbilitiesAreLoaded()) {
    throw new Error(
      "bootstrapSim: the loaded ability catalogue is missing an ability CREATURE_LOADOUT names (R-5.2) — a run must not start against a catalogue that cannot supply its starting kit.",
    );
  }
  // A `null` return means `config.creatureId` names no row in `CREATURE_LOADOUT`.
  //
  // **This does NOT throw.** `tests/headless/**` and the shared harness build
  // their sims with `creatureId: "fix_creature"` (`tests/harness/content-fixture`),
  // which is not a creature `CREATURE_LOADOUT` declares, so a throw would fail
  // every headless run. A hard throw is also the wrong failure mode by design: `R-15.8`'s creature records are **outstanding**, so
  // `CREATURE_LOADOUT` is an interim declaration covering the three authored
  // creatures, and a run started from a fixture (or from any future creature whose
  // record has not landed) is a legitimate state, not a corrupt one. Throwing would make
  // `bootstrapSim` unable to build a world at all for such an id.
  //
  // The honest behaviour is the one `publishStartingLoadout` already implements:
  // return `null`, leave `world.slots` as `null`, and let `AbilitySystem` be
  // **honestly idle** — which `abilitySlotsFor`'s own docstring describes as the
  // correct state of a world whose loadout has not been built. Nothing is faked:
  // a fixture run genuinely has no authored kit. The miss is visible to any caller
  // through `world.slots === null` rather than swallowed.
  //
  // **Stated plainly as a limitation.** A *production* run started with an
  // unrecognised id would also be silently kitless. Closing that needs `R-15.8`'s
  // creature records (or a validation at the point the creature id is chosen,
  // which is a UI/run-config concern above this layer) — not a throw in the
  // composition root that makes a headless world unbuildable.
  publishStartingLoadout(world, config.creatureId, config.ownedCreatureIds);
  // The creature's always-on passive trait (`R-15.8`, D-668): applied once, after the loadout.
  if (checkCreatureChoice(config.creatureId, config.ownedCreatureIds) === "ok") {
    applyCreatureTrait(world.progression, config.creatureId);
  }

  return world;
}

/**
 * Build a `Sim` from injected `deps` (`02` §2.1, charter §2.6). The returned sim
 * is independent of every other: it reads no module-global state, so two sims in
 * one process never interfere (`02` §2.3).
 */
export function createSim(deps: SimDeps): Sim {
  const world = bootstrapSim(deps);
  return {
    world,
    coInputs: [],
    // The FSM is seeded **from** the world's current phase, so constructing it
    // never changes the world; it only takes over the writes. `getTick` reads the
    // live tick at call time (never cached), which is what makes the `R-1.16`
    // guard decide against the tick the run is actually on.
    session: createWorldSessionFsm({
      getPhase: () => world.run.phase,
      setPhase: (phase) => {
        world.run.phase = phase;
      },
      getTick: () => world.tick,
    }),
    clock: deps.clock,
    events: deps.events,
    targetRequests: [],
    // Allocated once per run, never on the hot path (`AGENTS.md` §4). The
    // director's request buffer is the world's own `spawnRequests`.
    spawnScratch: createSpawnDirectorScratch(world.spawnRequests),
    spawnDrainScratch: createSpawnDrainScratch(),
    enemyAiScratch: createEnemyAiScratch(),
    // The termination system's scratch, allocated once per run.
    terminationScratch: createTerminationScratch(),
    systemScratch: createSystemScratch(),
    perf: createPerfCounterChannel().sink,
    ...(deps.config.mode === "defense" ? { defense: createDefenseState() } : {}),
  };
}
