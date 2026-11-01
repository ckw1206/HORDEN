/**
 * `sim/systems/spawn-system` — the registered `SpawnSystem` (`02` §5.3 row 5;
 * `10-modules.md`'s `sim/systems` rows; task 10).
 *
 * One `SystemDef` whose body drives the `R-11.12`–`R-11.18` spawn director once
 * per fixed timestep. This file is **only the per-tick driver**: the budget
 * arithmetic, the wave clock, placement, the `R-11.16` weighted draw and the
 * `R-11.18` elite promotion all live in `sim/spawn/**`, so tuning or extending
 * any of them never edits a system. That is the same split `TargetingSystem`
 * uses for the `R-5.6` targeting service.
 *
 * **Why this module exists (task 10).** Before it, `stepSpawnDirector` was
 * implemented and unit-tested but **never called from a live tick**: nothing in
 * `src/` referenced it, so the director's accumulator never actually accrued and
 * the `R-16.5` hashed budget field was inert during a run. This system is the
 * wiring that closes that seam — `REGISTRY.run` is the only per-tick harness
 * (`step.ts`), so a registered system is the sanctioned way to reach it.
 *
 * **Order.** `02` §5.3 numbers this row 5: after `EnemyAISystem` (row 4, key
 * 200) and before `TargetingSystem` (row 6, key 600), so `ORDER_GAP = 100`
 * makes the key **300**. The position is load-bearing, not cosmetic: running
 * *after* the AI row means a newly spawned enemy is not steered this tick
 * against the previous tick's neighbours (the stale-grid ordering defect the AI
 * row already fixed by rebuilding the grid), and running *before* the targeting
 * row means a spawn this tick can be targeted this tick rather than idling a
 * frame.
 *
 * **Phase.** `02` §5.4 gives it `RUN_ACTIVE` only, like the other gameplay rows.
 *
 * **The draw stream (`R-16.1`, `R-16.2`).** All randomness comes from
 * `STREAM_SIM` — the spawn stream `R-16.1` assigns to spawn placement — and never
 * from the combat, loot or choice streams. One consumer class per stream.
 *
 * **Hot-path discipline (`AGENTS.md` §4).** Nothing is allocated here. The
 * scratch (throttle, archetype draw, request buffer) is allocated once per run
 * on `Sim.spawnScratch` and refilled each tick, so the per-tick path performs no
 * allocation and builds no temporary collections.
 *
 * **Scope — what this system does NOT do.** It fills `SpawnRequestBuffer` with
 * the requests the director produced and leaves them for a drain step to consume
 * into live enemies. **No enemy pool, enemy store, or spawn-drain step exists in
 * the tree**, so the requests are not yet realised as entities. That is a real,
 * reported seam (task 10; `15` §5's M4 gate names `POOL_ENEMY_CAPACITY` but M4's
 * write scope contains no pool path), not a silent gap: this system deliberately
 * does not invent a pool to appear complete (`AGENTS.md` §5).
 *
 * **Consequence for `R-11.14`: the cap is not exercised on this path.** With no
 * population to count, both guard counts are `0` and neither the concurrency cap
 * nor the pool guard can fire — see {@link concurrentEnemiesAlive}. The director's
 * deferral logic is correct and proven at the unit level;
 * **"the director holds the caps under the stress scene" is therefore
 * unit-proven only, and NOT yet measurable end-to-end.** Recorded here rather
 * than left for a reader to rediscover from two functions returning `0`.
 */

import { ENEMY_DEFS } from "@/content/enemies";
import { ELITE_DEFS } from "@/content/enemies/elites";
import type { EnemyDefId } from "@/core/ids";
import type { ArchetypeCandidate, DifficultyInputs } from "../spawn";
import { stepSpawnDirector } from "../spawn";
import type { Sim } from "../bootstrap";
import { phaseMask, type SystemDef } from "./system-def";

/**
 * The `R-11.16` candidate list, built **once** from the content catalogue so the
 * hot path never allocates or re-sorts it.
 *
 * **Ascending id order is load-bearing** (`R-16.4`): the weighted walk reads this
 * list in index order, so the order is fixed here at module load rather than
 * derived per tick. `ENEMY_DEFS` is a literal array, and this sort happens once
 * outside the tick — the `AGENTS.md` §4 ban on `Array.sort` is about
 * gameplay-affecting results computed per tick, not about a one-time catalogue
 * projection whose output order is then frozen.
 */
const ARCHETYPE_CANDIDATES: readonly ArchetypeCandidate[] = ENEMY_DEFS.map((def) => ({
  id: def.id,
  spawnCost: def.spawn.spawnCost,
  unlockAtRunTimeS: def.spawn.unlockAtRunTimeS,
}))
  .slice()
  .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

/** The elite ids the active content provides, for `R-18.14`'s registry check. */
const ELITE_IDS: ReadonlySet<string> = new Set(ELITE_DEFS.map((def) => def.id as string));

/**
 * The arena surface placement reads (`R-11.15`).
 *
 * **Known seam, reported rather than faked (task 10).** `R-2.2`'s `ArenaDef`
 * wants `bounds`, `obstacles` and ranked `spawnAnchors`, and `R-2.3` fixes
 * `ARENA_EXTENT_MAIN = 140 × 140 m` centred on origin. **No `ArenaDef` content
 * exists in the tree and no sim module reads arena bounds today** — measured:
 * `grep -rn ARENA_EXTENT_MAIN src/` matches only a comment in
 * `sim/spatial/spatial-hash.ts`, and `CollisionSystem` (which `R-2.4` assigns the
 * world-boundary clamp) does not read them either. So there is no owner to read
 * this from, and inventing numbers here would be fabrication.
 *
 * The bounds used are `R-2.3`'s own `ARENA_EXTENT_MAIN` values, cited by ID and
 * written once here so they are not scattered; the obstacle and anchor lists are
 * empty because no content supplies them. That is **safe by design**, not
 * silently broken: when every placement try fails, `R-18.3` makes the director
 * skip the spawn and keep the budget, so an obstacle-free arena yields legal ring
 * placement rather than a crash or a wrong spawn. Wiring the real `ArenaDef` is
 * the follow-up, and it replaces this object rather than changing the director.
 */
const ARENA_SURFACE = {
  // `R-2.3`: ARENA_EXTENT_MAIN is 140 × 140 m centred on origin.
  bounds: { minX: -70, maxX: 70, minZ: -70, maxZ: 70 },
  obstacles: [] as const,
  anchors: [] as const,
};

/**
 * A reusable view of the world facts one tick needs, so the hot path hands the
 * director a stable object rather than building a literal each tick
 * (`AGENTS.md` §4). It is mutable scratch — every field is overwritten before the
 * director reads it — and never shared gameplay state.
 */
const worldView = {
  runTimeS: 0,
  playerLevel: 0,
  difficultySetting: "normal" as DifficultyInputs["setting"],
  concurrentEnemiesAlive: 0,
  livePooledEnemies: 0,
  playerX: 0,
  playerZ: 0,
  surface: ARENA_SURFACE,
  candidates: ARCHETYPE_CANDIDATES,
  registryHas: (id: EnemyDefId): boolean => ELITE_IDS.has(id as string),
};

/**
 * The `R-11.5` difficulty setting as the sim's lowercase form.
 *
 * **Known seam, reported rather than faked (task 10).** `RunConfig.difficulty`
 * (`"Easy" | "Normal" | "Hard"`) is the rulebook's run-start input, but it has
 * **no `World` member** — `World` carries no `config` field, and `RunConfig` is
 * not reachable from `Sim` after construction. So this system cannot read the
 * run's real setting today. It uses the neutral `normal` multiplier
 * (`DIFFICULTY_SETTING_MULT_NORMAL`) and says so, rather than inventing a
 * `World.config` member to plumb it through — that would be scope this task was
 * not given, and a wrong-but-plausible member would be worse than an honest gap.
 *
 * `World.budget`'s director state does carry the real `R-1.3` mode, which the
 * director needs for the Survival path; only the *difficulty setting* is
 * unavailable. Wiring it is a small follow-up: add a `World` member seeded from
 * `RunConfig.difficulty` in `bootstrapSim`, exactly as `mode` reaches the
 * director state.
 */
const DIFFICULTY_SETTING_DEFAULT: DifficultyInputs["setting"] = "normal";

/**
 * Live, non-summon, non-boss enemies — the `R-11.14` concurrency count.
 *
 * # NOT IN THIS PHASE — `R-11.14`'s cap is NOT EXERCISED on the live path
 *
 * **This returns `0`, so `canSpawnUnderConcurrencyCap(0)` is unconditionally
 * true and the `SpawnGuard.AtConcurrencyCap` branch in `stepSpawnDirector` never
 * executes on a live tick.** `R-11.14`'s deferral behaviour is therefore
 * **implemented but unreachable from `stepSimulation` today**. The guard
 * arithmetic is correct and unit-proven; **the concurrency path is not exercised
 * by the shipped sim, because no enemy population exists to count.**
 *
 * This is `AGENTS.md` §5's legal partial state, stated at the consuming surface
 * so a reader of `SpawnSystem.run` cannot mistake the cap for exercised. It is
 * **not** fake functionality: `spawnGuard` genuinely defers whenever it fires,
 * and the constants are honest rather than plausible-looking.
 *
 * **Why it is not wired.** There is no `Enemy` component store and no enemy pool
 * in the tree (`createM2ComponentStores()` = Health, Projectile, StatusEffects,
 * Summon — task 10's Finding A), and no spawn-drain step consumes the request
 * buffer into entities. **Reading a store that does not exist would be
 * fabricating the appearance of a count** — worse than the honest constant — so
 * this deliberately does not. A real counter is a separate change.
 *
 * **Constraint on whoever wires it** (`R-11.5` staleness, review finding R1-2):
 * this system runs at order **300**, and `world.progression.level` it also reads
 * is written by `ExperienceSystem` at order **1125** — one tick *after*. **A
 * concurrency counter must be maintained by a system ordered below 300**, or the
 * guard reads it stale and enforces the cap on last tick's population.
 *
 * **`alive <= MAX_ENEMIES_ALIVE` is emergent, not enforced.** Measured at an
 * injected count of 251: the guard stops spawning but never forces the count
 * down, so an already-over-cap world stays over until entities die. That is
 * `R-11.14`-conformant (nothing spawns) but weaker than "holds the cap" implies.
 */
function concurrentEnemiesAlive(): number {
  return 0;
}

/**
 * Live pooled enemies versus `POOL_ENEMY_CAPACITY` (`R-18.17`).
 *
 * **NOT IN THIS PHASE** — returns `0` for the same reason as
 * {@link concurrentEnemiesAlive}: no enemy pool exists, so
 * `SpawnGuard.PoolExhausted` is likewise unreachable on the live path. This is
 * the *drop* outcome, deliberately distinct from the cap's *defer*
 * (`caps.ts` — conflating them would let a pool-exhausted spawn consume budget
 * it never spent).
 */
function livePooledEnemies(): number {
  return 0;
}

/**
 * The `SpawnSystem` descriptor (`02` §5.1/§5.3 row 5). Its `run` advances the
 * `R-11.12` accumulator and fills the tick's spawn requests.
 */
export const SpawnSystem: SystemDef = {
  id: "SpawnSystem",
  order: 300,
  phaseMask: phaseMask("RUN_ACTIVE"), // 02 §5.4: RUN_ACTIVE only
  needsRender: false,
  run(sim: Sim): void {
    const { world } = sim;
    const state = world.budget;

    // The director state carries its own `R-1.3` mode, seeded from `RunConfig` by
    // `bootstrapSim`. This system deliberately does not re-derive it: `World` has
    // no config member, and inventing one to re-read a value the state already
    // owns would create a second source of truth for the mode.
    worldView.runTimeS = world.run.runTimeS;
    // `R-11.5`'s level term is read here, at order 300, and `run.level` is
    // incremented by `ExperienceSystem` at order 1125 — so this assignment sees
    // **last** tick's level, one tick stale. That is the same ordering class as
    // the constraint stated in full in {@link concurrentEnemiesAlive}'s doc
    // ("Constraint on whoever wires it"); it is recorded there once rather than
    // restated here (`AGENTS.md` §1: one declaration site per shared fact).
    // `runTimeS` is NOT stale — `stepSimulation` advances it before
    // `REGISTRY.run`, so only `level` carries the one-tick lag.
    // `tests/unit/spawn/spawn-ordering.test.ts` pins the pair, so moving either
    // system fails a test instead of shifting this silently.
    worldView.playerLevel = world.progression.level;
    worldView.difficultySetting = DIFFICULTY_SETTING_DEFAULT;

    // Both counts are `0`, so the `R-11.14` cap and the `R-18.17` pool guard are
    // UNREACHABLE here — see the two functions' docs. Not a stub to be "finished"
    // later by guessing: a real count needs an enemy population that does not
    // exist yet (`AGENTS.md` §5), and any counter must be written by a system
    // ordered below 300 to avoid reading `R-11.5` state a tick stale.
    worldView.concurrentEnemiesAlive = concurrentEnemiesAlive();
    worldView.livePooledEnemies = livePooledEnemies();

    stepSpawnDirector(
      state,
      worldView,
      1, // one fixed timestep (`02` §3.1, R-1.1)
      sim.world.rng.STREAM_SIM,
      sim.spawnScratch,
    );

    // The director already gated each request on the accumulator and the caps.
    // Nothing is allocated here: the buffer is `sim.spawnScratch.requests`, and
    // a drain step (not yet landed) consumes it in place.
  },
};
