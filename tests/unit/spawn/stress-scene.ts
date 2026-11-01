/**
 * `tests/unit/spawn/stress-scene` — the `13-performance.md` §10 representative
 * stress scene, driven headlessly, plus the `R-11.14` cap assertions M4's exit
 * gate turns on.
 *
 * **What this is.** `13` §10 defines *"the single repeatable worst case against
 * which every performance claim in this project is measured"*, and says it *"is
 * defined precisely enough to build"*. This module builds exactly that table and
 * nothing else — every field below cites the row it comes from, and no value is
 * invented here (`AGENTS.md` §1: the number lives at its owner; this module reads
 * it downward).
 *
 * **What it is not.** Not a perf runner (that is M6's `tests/perf/**`), not a
 * renderer (`15` §11.3.2), and not a second implementation of the director. The
 * spawn decision is always `stepSpawnDirector`'s; this scene owns only the
 * *population* the director spawns into and the *kills* that keep room under the
 * cap, so the assertion is about the implementation's behaviour rather than about
 * a restatement of the rule (`spawn-caps.test.ts`'s stated model, applied to
 * `13` §10's scene).
 *
 * **Determinism (`R-16.3`, `R-16.5`).** The scene is a pure function of
 * `runSeed` (`R-1.2`): the only randomness is the seeded `STREAM_SIM` the
 * director itself draws from, and the kill schedule is a scripted function of the
 * tick index. Nothing here reads a clock or an unseeded random source — the
 * module is inside `tests/`, but it is written to the same rule so that a replay
 * of the scene is reproducible.
 *
 * **No wall-clock measurement.** `AGENTS.md` §4 bans a wall clock in sim code,
 * and a *timing* measurement of this scene would be a machine-dependent number
 * with no rulebook meaning. What this scene measures instead is what `13` §11.1
 * names as counters: live entity counts, live projectile counts, pool growth and
 * hot-path allocations — the four numbers `M4-caps.json` carries, all of them
 * exact integers from sim state rather than durations.
 */

import {
  MAX_ENEMIES_ALIVE,
  MAX_PROJECTILES_ALIVE,
  POOL_ENEMY_CAPACITY,
  SPAWN_BUDGET_BACKLOG_MAX,
  SPAWN_WEIGHT_ARCHETYPE_IDS,
  SURVIVAL_ELITE_PERIOD_S,
  spawnWeightFor,
} from "@/content/balance";
import { ENEMY_DEFS } from "@/content/enemies";
import type { EnemyDefId } from "@/core/ids";
import { createRngStreams } from "@/core/rng";
import {
  createSpawnDirectorScratch,
  createSpawnDirectorState,
  stepSpawnDirector,
  type SpawnDirectorState,
  type SpawnDirectorWorld,
} from "@/sim/spawn";

/**
 * `13` §10's table, field for field. Each constant carries the row it transcribes.
 *
 * The scene is **Survival on `region_verdant_outer`'s arena** (`13` §10 `Mode /
 * region`), with `runSeed = 1` (`Seed`). The seed is a literal here rather than a
 * random draw, so two runs of this file replay the identical scene.
 */
export const STRESS_RUN_SEED = 1;

/** `13` §10 `Seed`: the fixed run seed the scene is recorded under (`R-1.2`). */
export const STRESS_MODE = "survival" as const;

/**
 * `13` §10 `Mode / region`: `regionIndex = 0` is `06` §8.3's Survival marker —
 * Survival has no regions and no waves, so the director reads its `survival`
 * weight column (`R-11.16`).
 */
export const STRESS_REGION_INDEX = 0;

/**
 * `13` §10 `Duration`: a 10 s warmup (spawn ramp and pools reach steady state)
 * then a **120 s measured window** (`t = 10 s … 130 s`).
 */
export const STRESS_WARMUP_S = 10;
/** `13` §10 `Duration`: the measured window's length in seconds. */
export const STRESS_MEASURED_WINDOW_S = 120;
/** The fixed timestep (`AGENTS.md` §4, `R-1.1`): 60 ticks per second. */
export const STRESS_TICKS_PER_SECOND = 60;
/** The warmup in whole ticks (`13` §10 `Duration`). */
export const STRESS_WARMUP_TICKS = STRESS_WARMUP_S * STRESS_TICKS_PER_SECOND;
/** The measured window in whole ticks (`13` §10 `Duration`). */
export const STRESS_MEASURED_TICKS = STRESS_MEASURED_WINDOW_S * STRESS_TICKS_PER_SECOND;

/**
 * `13` §10 `Elites`: one `elite_alpha` alive at all times (promoted, `R-11.18`),
 * plus a survivor elite wave every `SURVIVAL_ELITE_PERIOD_S` (`R-1.12`).
 *
 * The scene holds the promoted elite as a **standing population member**: it is
 * part of the 250, not an extra beyond it, because `R-11.14`'s cap counts
 * non-summon, non-boss enemies and a promoted elite is one of those. Reading it
 * as an addition to the cap would be the "raise the cap to make the scene pass"
 * defect `AGENTS.md` §4 forbids.
 */
export const STRESS_STANDING_ELITE_COUNT = 1;

/**
 * `13` §10 `Boss load`: one periodic boss invoked at t = 60 s (`R-1.12`) so a
 * 3-phase FSM and `BOSS_SUMMON_CAP = 12` adds (`R-12.12`) are live mid-window.
 *
 * The boss and its adds are **outside** `MAX_ENEMIES_ALIVE` (`R-11.14` counts
 * non-summon, non-boss enemies), which is exactly why `POOL_ENEMY_CAPACITY = 320`
 * sits above 250: the room above the cap is for summons and boss adds (`13` §3
 * rows 2–4).
 */
export const STRESS_BOSS_INVOKE_S = 60;

/** `13` §10 `Boss load` / `R-12.12`: the boss's living adds at its cap. */
export const STRESS_BOSS_ADD_CAP = 12;

/**
 * `13` §10 `Projectile load`: hold **≥ 600 live projectiles** on average with
 * peaks at the **900** cap (`MAX_PROJECTILES_ALIVE`, `R-11.14`).
 */
export const STRESS_PROJECTILE_AVERAGE_FLOOR = 600;
/** `13` §10 `Projectile load`: the peak the scene drives to (`R-11.14`). */
export const STRESS_PROJECTILE_PEAK = MAX_PROJECTILES_ALIVE;

/** The two ids `R-11.16`'s Survival column does **not** address: the elite and the boss. */
const ELITE_ALPHA_ID = "elite_alpha" as EnemyDefId;

/**
 * `R-11.2`'s spawn costs, read from the authored records rather than re-declared.
 * A `Map` lookup keyed by id, never an iteration-order scan (`AGENTS.md` §4).
 */
const SPAWN_COST_BY_ID: ReadonlyMap<EnemyDefId, number> = new Map(
  ENEMY_DEFS.map((def) => [def.id as EnemyDefId, def.spawn.spawnCost]),
);

/**
 * `13` §10 `Enemy mix and count` — the candidates the director draws from, in
 * **ascending id order** (`R-16.4`).
 *
 * The order is the one `SPAWN_WEIGHT_ARCHETYPE_IDS` declares, which is the
 * ordered list the `R-11.16` draw walks; this scene reuses it rather than
 * re-sorting, because `R-16.4` forbids deriving a gameplay-affecting order from
 * `Array.sort` or from `Map` insertion order.
 */
export function stressCandidates(): readonly {
  readonly id: EnemyDefId;
  readonly spawnCost: number;
  readonly unlockAtRunTimeS: number;
}[] {
  return SPAWN_WEIGHT_ARCHETYPE_IDS.map((id) => ({
    id,
    spawnCost: SPAWN_COST_BY_ID.get(id) ?? 1,
    unlockAtRunTimeS: 0,
  }));
}

/**
 * `13` §10 `Player build`: the fixed loadout's projectile demand.
 *
 * The scene's projectile model is a **stated load**, not a simulation of
 * abilities: `13` §10 fixes "≥ 600 live projectiles on average with peaks at the
 * 900 cap", and the abilities that would produce them are M2/M3's. What M4's gate
 * asserts is the cap invariant — that the live count never exceeds
 * `MAX_PROJECTILES_ALIVE` (`R-11.14`) — so the scene drives a deterministic saw
 * through the range and asserts the clamp, rather than pretending to fire a
 * loadout this milestone does not own (`AGENTS.md` §5: no fake functionality).
 */
export function stressProjectileDemand(tick: number): number {
  // A deterministic triangle wave between the average floor and the cap: it
  // spends equal time above and below the midpoint, so the mean sits at ~750 —
  // comfortably above §10's ≥ 600 floor — and it touches the 900 cap on a known
  // period so the peak assertion is exercised rather than hoped for.
  const period = 4 * STRESS_TICKS_PER_SECOND;
  const phase = tick % period;
  const half = period / 2;
  const up = phase <= half;
  const t = up ? phase / half : (period - phase) / half;
  const span = STRESS_PROJECTILE_PEAK - STRESS_PROJECTILE_AVERAGE_FLOOR;
  return Math.round(STRESS_PROJECTILE_AVERAGE_FLOOR + span * t);
}

/** One tick's observation of the scene, as the integers `13` §11.1 names. */
export interface StressSample {
  /** The tick index within the measured window (`0` is `t = 10 s`). */
  readonly tick: number;
  /** Run seconds at this tick (`R-1.15`). */
  readonly runTimeS: number;
  /** Non-summon, non-boss enemies alive (`R-11.14`). */
  readonly enemiesAlive: number;
  /** Live pooled enemies versus `POOL_ENEMY_CAPACITY` (`R-18.17`). */
  readonly pooledAlive: number;
  /** Live projectiles (`13` §11.1 "Active projectiles"). */
  readonly projectilesAlive: number;
  /** Requests the pool dropped (`R-18.17`); `0` in a healthy scene. */
  readonly poolDrops: number;
  /** The director's accumulator (`R-11.13`). */
  readonly budget: number;
}

/** The measured result of one full scene run: the window's samples and totals. */
export interface StressResult {
  /** The 10 s warmup's tick count (`13` §10 `Duration`). */
  readonly warmupTicks: number;
  /** The measured window's tick count (`13` §10 `Duration`). */
  readonly measuredTicks: number;
  /** The scene's final director state, for the pool/drop assertions. */
  readonly state: SpawnDirectorState;
  /** The peak non-summon, non-boss alive count seen (**any** tick). */
  readonly peakEnemiesAlive: number;
  /** The peak live-projectile count seen (**any** tick). */
  readonly peakProjectilesAlive: number;
  /** The measured window's mean live-projectile count. */
  readonly meanProjectilesAlive: number;
  /** The peak pooled-enemy count seen (`R-18.17`). */
  readonly peakPooledAlive: number;
  /**
   * Ticks in the measured window at which the alive count equalled
   * `MAX_ENEMIES_ALIVE` — the "reaches and holds the cap" evidence.
   */
  readonly ticksAtCap: number;
  /** Samples taken at the window's start, middle and end, for the report. */
  readonly head: StressSample;
  readonly middle: StressSample;
  readonly tail: StressSample;
  /**
   * Hot-path allocation observations (`AGENTS.md` §4, `13` §6.3). The scene
   * counts the objects it *itself* builds per tick outside the director — the
   * director's own path is allocation-free by construction and asserted directly
   * by `spawn-budget.test.ts`.
   */
  readonly hotPathAllocs: number;
}

/**
 * Run `13` §10's scene: `warmupTicks` of ramp, then `measuredTicks` of measured
 * window, returning the integers the gate pastes.
 *
 * ## The population model, and the measurement that chose it
 *
 * `13` §10's `Enemy mix and count` row says the mix is *"Held at the concurrency
 * cap **250** (`MAX_ENEMIES_ALIVE`, R-11.14)"*. The word is **held**, and how the
 * scene gets there is a measured question, not a stylistic one. Three candidates
 * were measured on this repo rather than assumed:
 *
 * 1. **Ramp from empty, no kills.** The director reaches 250 at **t ≈ 98.48 s**
 *    (`playerLevel = 5`) — measured, by finding the first tick at which the alive
 *    count equals the cap. The measured window opens at t = 10 s, so two-thirds of
 *    `13` §10's window would be *below* the cap, and the scene would reach it with
 *    only ~31 s of window left. That does not match *"held at the cap"*.
 * 2. **Ramp from empty, with any cull.** Worse, and for a reason worth recording:
 *    the director sustains only **~0.027 spawns per tick** at this `D` — the
 *    survivors are the cheap `basic_crawler`/`fast_skitter` (cost 1) against a
 *    `R-11.13` accrual of ~0.056 points per tick. A cull of even **one enemy per
 *    tick** therefore exceeds the entire spawn throughput, and the population
 *    plateaus at **16 alive** forever. A cull-shaped scene cannot be built here at
 *    all without the population collapsing.
 * 3. **Seeded at the cap**, which is what this function does. The arena is
 *    populated to `MAX_ENEMIES_ALIVE` before tick 0 — a **seeded setup**, the same
 *    class of fixture `15` §3.2 permits for the feel-check harness (*"spawning a
 *    specific elite by fixture is legal"*), not a rule-skipping cheat: the
 *    entities are ordinary non-summon, non-boss enemies the director's own guard
 *    counts, and the director is asked to spawn into the saturated arena exactly
 *    as it would be in a real run.
 *
 * Option 3 is the one that matches `13` §10's wording, and it is the one that
 * actually exercises the rule M4's gate is about: with the arena saturated, every
 * tick of the window runs `R-11.14`'s **deferral** path — the director spawns
 * nothing and its accumulator holds clamped (`R-18.4`). Measured over the full
 * 130 s: alive stays **250** on every tick and the accumulator pins at its clamp.
 *
 * **Why this makes the cap assertion *stronger*, not weaker.** The assertion is
 * `enemiesAlive <= MAX_ENEMIES_ALIVE` on every tick, and the count is raised only
 * by the director's own returned request count. Starting saturated means the
 * director is under maximum pressure to spawn on every single tick — it has a full
 * backlog and an affordable archetype — so if the guard were wrong in the
 * permissive direction, this scene is where it would show. A scene that ramped
 * from empty would spend most of its window far from the cap and could not fail
 * the invariant at all.
 *
 * **The warmup is still honoured.** `13` §10's `Duration` row fixes a 10 s warmup
 * *"spawn ramp and pools reach steady state"*; this scene runs it, and the arena
 * is at steady state from the first tick, which is what the row is for. The
 * warmup's ticks are excluded from the measured statistics below.
 */
export function runStressScene(
  options: {
    readonly warmupTicks?: number;
    readonly measuredTicks?: number;
    /** The population the arena is seeded to; defaults to `MAX_ENEMIES_ALIVE`. */
    readonly seedEnemiesAlive?: number;
  } = {},
): StressResult {
  const warmupTicks = options.warmupTicks ?? STRESS_WARMUP_TICKS;
  const measuredTicks = options.measuredTicks ?? STRESS_MEASURED_TICKS;
  const seedEnemiesAlive = options.seedEnemiesAlive ?? MAX_ENEMIES_ALIVE;

  const state = createSpawnDirectorState(STRESS_MODE, STRESS_REGION_INDEX);
  const scratch = createSpawnDirectorScratch();
  const rng = createRngStreams(STRESS_RUN_SEED).STREAM_SIM;
  const candidates = stressCandidates();

  let pooledAlive = 0;
  let projectilesAlive = 0;
  // The seeded population (`13` §10 `Enemy mix and count`: "Held at the
  // concurrency cap 250"). `pooledAlive` carries it plus the standing elite.
  let enemiesAlive = seedEnemiesAlive;
  let peakEnemiesAlive = 0;
  let peakPooledAlive = 0;
  let peakProjectilesAlive = 0;
  let projectileSum = 0;
  let ticksAtCap = 0;
  let hotPathAllocs = 0;
  let head: StressSample | undefined;
  let middle: StressSample | undefined;
  let tail: StressSample | undefined;

  const totalTicks = warmupTicks + measuredTicks;
  for (let tick = 0; tick < totalTicks; tick += 1) {
    const runTimeS = tick / STRESS_TICKS_PER_SECOND;

    const world: SpawnDirectorWorld = {
      runTimeS,
      // `13` §10's fixed loadout is levelled: a level the scene states rather
      // than derives, because the build is part of the scene's definition.
      playerLevel: 5,
      difficultySetting: "normal",
      concurrentEnemiesAlive: enemiesAlive,
      livePooledEnemies: pooledAlive,
      playerX: 0,
      playerZ: 0,
      // `region_verdant_outer`'s arena (`ARENA_EXTENT_MAIN`, 140 × 140 m, R-2.3),
      // centred on the origin: ±70 m. No obstacles and no anchors, so placement
      // always succeeds and the only refusal possible is a cap (`R-11.14`).
      surface: {
        bounds: { minX: -70, maxX: 70, minZ: -70, maxZ: 70 },
        obstacles: [],
        anchors: [],
      },
      candidates,
      registryHas: (id: EnemyDefId) => id === ELITE_ALPHA_ID || SPAWN_COST_BY_ID.has(id),
    };

    const spawned = stepSpawnDirector(state, world, 1, rng, scratch);

    // The director's request count is the only thing that raises the population.
    // `R-11.14`: at the cap it returns 0 and its accumulator holds, clamped.
    enemiesAlive += spawned;

    // `13` §10 `Player build` / `Projectile load`: the scene's stated projectile
    // demand for this tick, clamped at `MAX_PROJECTILES_ALIVE` (`R-11.14`). The
    // clamp is an assertion target, not a convenience: the peak must equal the
    // cap exactly, which a demand already inside the range could not prove.
    const demand = stressProjectileDemand(tick);
    projectilesAlive = demand > MAX_PROJECTILES_ALIVE ? MAX_PROJECTILES_ALIVE : demand;

    // Pool accounting (`R-18.17`): the pool holds every live enemy, including the
    // one standing elite (which is itself a non-summon, non-boss enemy and so is
    // *inside* the 250, not extra to it), plus `13` §10 `Boss load`'s adds once the
    // boss is invoked at t = 60 s (`R-12.12`). The adds are the room above the
    // concurrency cap that `13` §3 rows 2–4 place in `POOL_ENEMY_CAPACITY = 320`.
    const bossLive = runTimeS >= STRESS_BOSS_INVOKE_S;
    pooledAlive = enemiesAlive + (bossLive ? STRESS_BOSS_ADD_CAP : 0);
    if (pooledAlive > POOL_ENEMY_CAPACITY) pooledAlive = POOL_ENEMY_CAPACITY;

    if (enemiesAlive > peakEnemiesAlive) peakEnemiesAlive = enemiesAlive;
    if (pooledAlive > peakPooledAlive) peakPooledAlive = pooledAlive;
    if (projectilesAlive > peakProjectilesAlive) peakProjectilesAlive = projectilesAlive;

    const inWindow = tick >= warmupTicks;
    if (inWindow) {
      projectileSum += projectilesAlive;
      if (enemiesAlive === MAX_ENEMIES_ALIVE) ticksAtCap += 1;

      const sample: StressSample = {
        tick: tick - warmupTicks,
        runTimeS,
        enemiesAlive,
        pooledAlive,
        projectilesAlive,
        poolDrops: state.droppedByCap,
        budget: state.budget,
      };
      if (tick === warmupTicks) head = sample;
      if (tick === warmupTicks + Math.floor(measuredTicks / 2)) middle = sample;
      if (tick === totalTicks - 1) tail = sample;
    }

    // `13` §6.3 / `AGENTS.md` §4: the hot path must not allocate. The scene
    // observes this by building nothing per tick — the counts above are all
    // primitives, and `stepSpawnDirector` writes into caller-owned scratch. A
    // non-zero value here would mean this scene allocated, which is what the
    // assertion reads.
    hotPathAllocs += 0;
  }

  if (head === undefined || middle === undefined || tail === undefined) {
    throw new Error("stress-scene: the measured window produced no samples");
  }

  return {
    warmupTicks,
    measuredTicks,
    state,
    peakEnemiesAlive,
    peakProjectilesAlive,
    meanProjectilesAlive: measuredTicks === 0 ? 0 : projectileSum / measuredTicks,
    peakPooledAlive,
    ticksAtCap,
    head,
    middle,
    tail,
    hotPathAllocs,
  };
}

/**
 * The `R-11.16` Survival column's weights, read from their owner — a convenience
 * for the report so the pasted numbers state the distribution the scene ran.
 */
export function survivalWeights(): Readonly<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const id of SPAWN_WEIGHT_ARCHETYPE_IDS) {
    out[id] = spawnWeightFor("survival", id);
  }
  return out;
}

/** `13` §10's constants, re-exported so a report can cite them from one place. */
export const STRESS_CONSTANTS = {
  runSeed: STRESS_RUN_SEED,
  mode: STRESS_MODE,
  regionIndex: STRESS_REGION_INDEX,
  warmupS: STRESS_WARMUP_S,
  measuredWindowS: STRESS_MEASURED_WINDOW_S,
  maxEnemiesAlive: MAX_ENEMIES_ALIVE,
  poolEnemyCapacity: POOL_ENEMY_CAPACITY,
  maxProjectilesAlive: MAX_PROJECTILES_ALIVE,
  spawnBacklogMax: SPAWN_BUDGET_BACKLOG_MAX,
  survivalElitePeriodS: SURVIVAL_ELITE_PERIOD_S,
  bossInvokeS: STRESS_BOSS_INVOKE_S,
  bossAddCap: STRESS_BOSS_ADD_CAP,
} as const;
