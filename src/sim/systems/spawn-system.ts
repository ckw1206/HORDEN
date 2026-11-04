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
 * the requests the director produced and leaves them for the drain step to consume
 * into live enemies. **M6 B2 landed that drain** (`sim/spawn/spawn-drain`, called
 * by `BossStartSystem@250`), so the requests are now realised as entities and
 * `R-11.14`'s counter is real — see {@link concurrentEnemiesAlive}. The drain is
 * deliberately **not** called from this system: it must run *below* 300 so this
 * system reads this tick's population rather than last tick's.
 *
 * **Consequence for `R-11.14`: the cap is now exercised on this path.** With a
 * real population behind both guard counts, the concurrency cap and the pool guard
 * both fire — see `tests/unit/spawn/spawn-cap-reachable.test.ts`, which drives the
 * live path to the cap in both directions.
 */

import { ENEMY_DEFS } from "@/content/enemies";
import { ELITE_DEFS } from "@/content/enemies/elites";
import type { EnemyDefId } from "@/core/ids";
import type { ArchetypeCandidate, DifficultyInputs } from "../spawn";
import { stepSpawnDirector } from "../spawn";
import { enemiesAlive, livePooledEnemies } from "../spawn/spawn-drain";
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
 * Live enemies — the `R-11.14` concurrency count, read as `Enemy`-store rows
 * (summons structurally out, `R-5.16`; a materialised boss in, `R-12.1`).
 *
 * # THIS IS NOW A REAL COUNT — and the ORDER below 300 is what makes it current
 *
 * **M6 B2 replaced the hard-coded `0`.** The obstacle was never the arithmetic:
 * it was that no enemy population existed to count, because no spawn-drain step
 * consumed the director's request buffer. `BossStartSystem@**250**` is that drain
 * (and the gate-encounter starter), and it writes the `Enemy` store through
 * `drainSpawnRequests`. This system then reads the population off that same store
 * ({@link enemiesAlive}), one tick layer *after* the drain — so the number the
 * director enforces `R-11.14` against is **this tick's**, not last tick's.
 *
 * **The `R-11.5` staleness constraint (review finding R1-2) is satisfied by the
 * drain's order, not by this one.** The previous doc here said *"a concurrency
 * counter must be maintained by a system ordered below 300"*; that is exactly what
 * `BossStartSystem@250` is, and `tests/unit/spawn/spawn-ordering.test.ts` should
 * pin the pair so moving either system fails a test rather than shifting the
 * count's staleness silently.
 *
 * **The count is derived, not maintained.** It is read off the store on each tick
 * rather than kept as a parallel scalar, so it cannot drift from the population it
 * counts — M4's carried finding R2-2 named the failure mode of a pin on a
 * constant: *"it tells an author the number moved, not that the branch works."*
 *
 * **`alive <= MAX_ENEMIES_ALIVE` remains emergent, not enforced.** The guard stops
 * spawning; it never forces the count down, so an already-over-cap world stays
 * over until entities die. That is `R-11.14`-conformant (nothing spawns) and is
 * stated here rather than implied by "holds the cap".
 *
 * **What this counter does, stated as the code does it.** It is the number of
 * rows in the `Enemy` store (`enemiesAlive`), so **summons are excluded
 * structurally** — a summon lives only in the `Summon` store (`R-5.16`) and no
 * writer gives it an `Enemy` row — while **a materialised boss is included**:
 * `R-12.1`'s materialisation (`sim/spawn/boss-materialisation`, M7.5 Job 1) writes
 * the started boss the same rows a wave enemy gets, so from the gate tick the boss
 * occupies one slot of `MAX_ENEMIES_ALIVE`'s 250.
 *
 * The earlier wording here said the opposite — *"neither is a row in the `Enemy`
 * store … structural, not a filter that could be forgotten."* That held while a
 * boss had no `Enemy` row, which is precisely the structure M7.5's materialisation
 * removed, so it is corrected rather than kept (`AGENTS.md` §5: a code change that
 * contradicts the prose is a bug, and the prose amendment belongs to the change
 * that caused it). What it costs, and the two ways it could be closed, are
 * recorded in `docs/evidence/M7.5/JOB2-F1-SENTINEL-AND-TEST-ADEQUACY.md` (F-6).
 * Choosing between them is an owner call, not this module's (§8).
 */
function concurrentEnemiesAlive(sim: Sim): number {
  return enemiesAlive(sim.world);
}

/**
 * Live pooled enemies versus `POOL_ENEMY_CAPACITY` (`R-18.17`).
 *
 * **M6 B2 replaced the hard-coded `0` with the live population.** The pool object
 * itself still does not exist (M4-handoff §5.2 item 5), so the honest value is the
 * population, which is the pool's lower bound: every live enemy occupies capacity
 * the pool would have had. That makes `SpawnGuard.PoolExhausted` reachable at
 * `POOL_ENEMY_CAPACITY` rather than never, and it is strictly more truthful than
 * asserting an empty pool while enemies were being spawned.
 *
 * Stated plainly so it is not mistaken for more: **this is not a pool.** Its own
 * object is still owed by the pooling task, and that task replaces this function
 * rather than re-plumbing it.
 */
function livePooledEnemiesFor(sim: Sim): number {
  return livePooledEnemies(sim.world);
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

    // `R-11.14`'s concurrency count and `R-18.17`'s pool count are now REAL, read
    // off the `Enemy` store that `BossStartSystem@250` populated earlier this tick
    // — see both functions' docs for the ordering argument and for what the rule's
    // qualifier excludes.
    worldView.concurrentEnemiesAlive = concurrentEnemiesAlive(sim);
    worldView.livePooledEnemies = livePooledEnemiesFor(sim);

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
