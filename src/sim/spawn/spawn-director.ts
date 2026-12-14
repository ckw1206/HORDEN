/**
 * `sim/spawn/spawn-director` — the budget accumulator (`R-11.12`) and spend loop
 * (`R-11.13`), as `stepSpawnDirector(state, world, dtTicks)`.
 *
 * **The shape (`06` §7.8).** `SpawnDirectorState` transcribes `06` §7.8's
 * interface field for field. `06` §7.8 is that shape's owner, and it carries more
 * than the accumulator alone — the wave clock, the throttle, the guaranteed-elite
 * count, the Survival window, the boss cadence and two hashed diagnostics.
 *
 * **One accumulator.** `R-11.12` defines exactly one budget accumulator and
 * `R-16.5` hashes it; two fields would be two truths. `World.budget`
 * (`sim/bootstrap.ts`, `SpawnBudgetState`) is `02` §2.2's narrower
 * placeholder and is **not wired to this state**. Until they are reconciled, this
 * module's accumulator is authoritative for the director, and its tests assert against
 * *this* state object.
 *
 * **Determinism (`R-16.2`, `R-16.4`).** Every random draw comes from the **spawn
 * stream** (`STREAM_SIM`) — `R-16.1` assigns it to spawn placement, and `R-16.2`
 * forbids sharing a stream between systems because a system's draw count depends
 * on runtime conditions. The director therefore never touches the combat, loot or
 * choice streams. No unseeded random source, no wall clock, no `sort`; the
 * weighted walk is ascending-id and arithmetic is `+ - * /` plus `core/math`'s
 * unit-circle table inside placement (`R-16.6`'s platform-safe set). Randomness comes only from
 * the seeded streams and time only from the tick counter (`R-16.3`).
 *
 * **Hot path (`AGENTS.md` §4).** `stepSpawnDirector` runs every fixed-timestep
 * tick and **allocates nothing**: all scratch is allocated once when the state is
 * built (`createSpawnDirectorState`) and reused. No literals, no closures, no
 * `map`/`filter`/spread in the per-tick path.
 *
 * **Session phases (`06` §7.7).** The director does not read the session phase:
 * `R-14.3`'s matrix is enforced by the system registry's `phaseMask`, so a frozen
 * phase means this function is not called at all. It advances when called, which
 * is what makes it step-testable (`06` §7.8) — a test drives it directly with no
 * registry and no render context.
 */

import type { Rng } from "@/core/rng";
import type { RunMode } from "@/core/content-enums";
import { TICKS_PER_SECOND } from "@/core/time";
import {
  ELITE_TYPE_IDS,
  ELITE_WAVE_GUARANTEED_ELITES,
  SPAWN_BUDGET_BACKLOG_MAX,
} from "@/content/balance";
import { LIVE_TUNING } from "@/content/tuning";
import type { RegionWeightKey } from "@/content/keys";
import type { EnemyDefId } from "@/core/ids";
import { ELITE_DEFS } from "@/content/enemies/elites";
import { difficulty, roundWaveOf } from "./difficulty";
import type { DifficultyInputs } from "./difficulty";
import { SpawnGuard, spawnGuard } from "./caps";
import {
  stepSurvivalEliteWindow,
  stepWaveClock,
  type WaveClockState,
  type WaveThrottle,
} from "./wave-controller";
import { drawArchetype, type ArchetypeCandidate, type ArchetypeDraw } from "./archetype-table";
import { NULL_ARCHETYPE_ID } from "./null-archetype";
import { placeSpawn, type PlacementResult, type PlacementSurface } from "./placement";
import { rollPromotion, selectGuaranteedElite, Promotion } from "./elite-promotion";

/**
 * `06` §7.8's `SpawnDirectorState`, field for field.
 *
 * Mutable and plain-data: the director is *"a pure data structure advanced by
 * `stepSpawnDirector`"* (`06` §7.8), and `R-16.5` hashes it. Every field is a
 * number or a boolean (plus the window's two fields) so the hash is total.
 */
export interface SpawnDirectorState extends WaveClockState {
  /** `"classic" | "survival"` (`R-1.3`). */
  mode: RunMode;
  /** `R-13.1`; `0` in Survival (`06` §8.3). */
  regionIndex: number;
  /**
   * `1..WAVES_PER_WAVE_REGION` (`R-1.6`). Inherited from {@link WaveClockState};
   * redeclared here only as documentation of `06` §7.8's field list.
   */
  waveIndex: number;
  /** Seconds into the current wave, versus `WAVE_DURATION_S` (`R-1.6`). */
  waveElapsedS: number;
  /** Countdown from `INTER_WAVE_PAUSE_S` (`R-11.17`). */
  interWavePauseS: number;
  /** Banked budget in points, clamped to `SPAWN_BUDGET_BACKLOG_MAX` (`R-11.13`). */
  budget: number;
  /** `R-11.17`'s multiplier (`content/balance/wave-constants.ts`). */
  waveSpawnMult: number;
  /** `ELITE_WAVE_GUARANTEED_ELITES` pending at wave start (`R-1.7`). */
  guaranteedElitesPending: number;
  /** `R-1.12`'s Survival elite window. */
  survivalEliteWindow: { active: boolean; remainingS: number };
  /** Seconds accumulated toward `SURVIVAL_ELITE_PERIOD_S` (`R-1.12`). */
  survivalElitePeriodS: number;
  /** `R-1.12`'s periodic boss cadence, in run seconds. */
  nextSurvivalBossAtS: number;
  /** `R-1.12`'s cycle order index into `SURVIVAL_BOSS_CYCLE`. */
  bossCycleIndex: number;
  /** Diagnostics, hashed (`06` §7.8). */
  spawnAttemptsThisTick: number;
  /** Diagnostics, hashed (`R-18.4`). */
  droppedByCap: number;
}

/** The read-only world facts one tick needs, passed as a view, not the world. */
export interface SpawnDirectorWorld {
  /** `runTimeS` (`R-1.15`); the `R-11.5` time term. */
  readonly runTimeS: number;
  /** The player's level (`R-9.6`); the `R-11.5` level term. */
  readonly playerLevel: number;
  /** The `R-11.5` difficulty setting. */
  readonly difficultySetting: DifficultyInputs["setting"];
  /**
   * The stage machine's state name, for `R-11.22`'s round factor. Omitted means no
   * round is running (the factor is `1.0`).
   */
  readonly stageState?: string;
  /** The stage machine's 1-based wave (`R-11.22`); read only with {@link stageState}. */
  readonly stageWaveIndex?: number;
  /** `world.round.roundIndex` (`R-19.1`); `0` before the first round. Omitted means round 1. */
  readonly roundIndex?: number;
  /**
   * `R-26.4` — the `R-11.16` column the current region names for its waves; omitted means the
   * column of the region index. Never set in Survival.
   */
  readonly weightColumn?: RegionWeightKey | undefined;
  /** `world.round.eventSpawnMult` (`R-11.17`); omitted means `1.0`. */
  readonly eventSpawnMult?: number;
  /** The run's challenge spawn-rate factor (`R-1.20`, `R-11.17`); omitted means `1.0`. */
  readonly spawnRateMult?: number;
  /** Enemy rows alive (`R-11.14`; summons out per `R-5.16`, materialised boss in per `R-12.1`). */
  readonly concurrentEnemiesAlive: number;
  /** Live pooled enemies, versus `POOL_ENEMY_CAPACITY` (`R-18.17`). */
  readonly livePooledEnemies: number;
  /** The player's X position, metres (placement, `R-11.15`). */
  readonly playerX: number;
  /** The player's Z position, metres. */
  readonly playerZ: number;
  /** The arena surface placement reads (`R-2.2`, `R-11.15`). */
  readonly surface: PlacementSurface;
  /** The candidate archetypes, in **ascending id order** (`R-16.4`). */
  readonly candidates: readonly ArchetypeCandidate[];
  /** Whether an elite id is in the active registry (`R-18.14`). */
  readonly registryHas: (id: EnemyDefId) => boolean;
}

/**
 * The spawn requests one tick produced, as caller-owned scratch.
 *
 * `R-11.13`'s spend loop may spawn more than once per tick when the accumulator
 * can afford several cheap archetypes, so up to `SPAWN_MAX_SPAWNS_PER_TICK`
 * results are recorded. Filled by mutation — the hot path allocates nothing.
 */
export interface SpawnRequestBuffer {
  /** How many entries of {@link archetypeIds} are valid this tick. */
  count: number;
  /** The drawn archetype per spawn, in the order the loop produced them. */
  readonly archetypeIds: EnemyDefId[];
  /** The position per spawn, parallel to {@link archetypeIds}. */
  readonly xs: number[];
  readonly ys: number[];
  readonly zs: number[];
  /** The budget spent per spawn, parallel to {@link archetypeIds}. */
  readonly costs: number[];
  /** The `R-11.18` promotion outcome per spawn, parallel to {@link archetypeIds}. */
  readonly promotions: number[];
  /** Whether the spawn used the anchor fallback, per spawn. */
  readonly usedAnchor: boolean[];
  /**
   * The `R-11.5` difficulty scalar `D` the request was made under, per spawn. The
   * drain runs a tick after the director, so `D` is captured here and `R-11.6`
   * scales the enemy at realisation by the value that funded it.
   */
  readonly ds: number[];
}

/**
 * The per-tick bound on spawns.
 *
 * `R-11.13` spends at a rate and the accumulator is clamped to
 * `SPAWN_BUDGET_BACKLOG_MAX`, whose value is the rulebook's; the cheapest
 * archetype costs 1 point, so the backlog can never fund more requests than its
 * own point total in one tick. This is a **buffer size derived from the rule's
 * clamp**, not an independent gameplay cap — a tick that wanted more would be
 * spending budget it does not have.
 */
export const SPAWN_MAX_SPAWNS_PER_TICK = SPAWN_BUDGET_BACKLOG_MAX;

/** The scratch the director reuses; allocated once per run, never per tick. */
export interface SpawnDirectorScratch {
  /** The wave-throttle result. */
  readonly throttle: WaveThrottle;
  /** The archetype-draw result. */
  readonly draw: ArchetypeDraw;
  /** The placement result. */
  readonly placement: PlacementResult;
  /** The spawn-request buffer. */
  readonly requests: SpawnRequestBuffer;
}

/** An empty request buffer sized to `SPAWN_MAX_SPAWNS_PER_TICK`. Called once per run. */
export function createSpawnRequestBuffer(): SpawnRequestBuffer {
  return {
    count: 0,
    archetypeIds: new Array<EnemyDefId>(SPAWN_MAX_SPAWNS_PER_TICK).fill(NULL_ARCHETYPE_ID),
    xs: new Array<number>(SPAWN_MAX_SPAWNS_PER_TICK).fill(0),
    ys: new Array<number>(SPAWN_MAX_SPAWNS_PER_TICK).fill(0),
    zs: new Array<number>(SPAWN_MAX_SPAWNS_PER_TICK).fill(0),
    costs: new Array<number>(SPAWN_MAX_SPAWNS_PER_TICK).fill(0),
    promotions: new Array<number>(SPAWN_MAX_SPAWNS_PER_TICK).fill(Promotion.None),
    usedAnchor: new Array<boolean>(SPAWN_MAX_SPAWNS_PER_TICK).fill(false),
    ds: new Array<number>(SPAWN_MAX_SPAWNS_PER_TICK).fill(1),
  };
}

/**
 * Builds the mutable scratch the per-tick path reuses. Called once per run.
 *
 * `requests` is the buffer the director writes into. A sim passes its world's
 * `spawnRequests`, so the pending requests are world state the `R-16.5` fold
 * reads; a standalone caller (a step test, a dev lab) omits it and gets its own.
 */
export function createSpawnDirectorScratch(
  requests: SpawnRequestBuffer = createSpawnRequestBuffer(),
): SpawnDirectorScratch {
  return {
    throttle: { rateMultiplier: 0, waveSpawnMult: 1.0 },
    draw: { archetypeId: NULL_ARCHETYPE_ID, spawnCost: 0, empty: true },
    placement: {
      pos: { x: 0, y: 0, z: 0 },
      ok: false,
      tries: 0,
      usedAnchor: false,
    },
    requests,
  };
}

/**
 * Builds a director state for a run. The accumulator starts at zero
 * (`sim/bootstrap.ts`'s note on `SpawnBudgetState`).
 */
export function createSpawnDirectorState(mode: RunMode, regionIndex: number): SpawnDirectorState {
  return {
    mode,
    regionIndex,
    waveIndex: 1,
    waveElapsedS: 0,
    interWavePauseS: 0,
    budget: 0,
    waveSpawnMult: 1.0,
    guaranteedElitesPending: 0,
    survivalEliteWindow: { active: false, remainingS: 0 },
    survivalElitePeriodS: 0,
    nextSurvivalBossAtS: 0,
    bossCycleIndex: 0,
    spawnAttemptsThisTick: 0,
    droppedByCap: 0,
  };
}

/**
 * The `R-11.5` region weight column for a director state (`R-11.16`).
 *
 * Classic indexes by region (`region1..region3`); Survival uses its own column
 * and has `regionIndex = 0` (`06` §8.3). An out-of-range index clamps to the
 * final column rather than reading `undefined`: `R-13.1` fixes three regions, and
 * a clamp keeps the draw total rather than silently returning zero weight.
 */
export function weightColumnFor(mode: RunMode, regionIndex: number): RegionWeightKey {
  if (mode === "survival" || regionIndex <= 0) return "survival";
  if (regionIndex === 1) return "region1";
  if (regionIndex === 2) return "region2";
  return "region3";
}

/**
 * `R-11.12`/`R-11.13` — advances the director by `dtTicks` whole ticks.
 *
 * Per tick, in `06` §7.1/§7.2's order:
 * 1. Advance the wave clock and read the throttle (`R-1.6`, `R-11.17`).
 * 2. `accumulator += SPAWN_BASE_RATE × D × waveSpawnMult × dtS` (`R-11.13`),
 *    then **clamp** to `SPAWN_BUDGET_BACKLOG_MAX` — excess is discarded, never
 *    banked (`R-11.13`).
 * 3. Spend, while `aliveEnemies < MAX_ENEMIES_ALIVE` and the accumulator affords
 *    an archetype (`R-11.12`): draw (`R-11.16`, `06` §7.2 step 1), place
 *    (`R-11.15`), and on success `accumulator -= spawnCost` and record the
 *    request. On placement failure, skip and keep the points (`R-18.3`) — no
 *    retry within the tick.
 *
 * **At `MAX_ENEMIES_ALIVE` no spawns occur and the accumulator holds, clamped**
 * (`R-11.14`, `R-18.4`) — the director defers. It does not queue past the backlog
 * and does not drop pending points, which is why the cap path adds to
 * `droppedByCap` only for the *pool-exhaustion* case (`R-18.17`), never for the
 * concurrency cap.
 *
 * Returns the number of spawn requests written to `scratch.requests.count`.
 * **Allocates nothing.**
 */
export function stepSpawnDirector(
  state: SpawnDirectorState,
  world: SpawnDirectorWorld,
  dtTicks: number,
  rng: Rng,
  scratch: SpawnDirectorScratch,
): number {
  if (dtTicks <= 0) return 0;

  const requests = scratch.requests;
  requests.count = 0;
  state.spawnAttemptsThisTick = 0;

  const column = world.weightColumn ?? weightColumnFor(state.mode, state.regionIndex);
  const d = difficulty({
    runTimeS: world.runTimeS,
    regionIndex: state.regionIndex,
    playerLevel: world.playerLevel,
    setting: world.difficultySetting,
    roundWave: roundWaveOf(state.mode, world.stageState ?? "", world.stageWaveIndex ?? 0),
  });
  // `R-19.1`: a reader that needs a round while none has started clamps to 1.
  const roundIndex = world.roundIndex === undefined || world.roundIndex < 1 ? 1 : world.roundIndex;
  const eventSpawnMult = world.eventSpawnMult ?? 1.0;
  const spawnRateMult = world.spawnRateMult ?? 1.0;

  // `R-1.12`: the Survival elite window advances on run time.
  if (state.mode === "survival") {
    const wasOpen = state.survivalEliteWindow.active;
    state.survivalElitePeriodS = stepSurvivalEliteWindow(
      state.survivalEliteWindow,
      dtTicks,
      state.survivalElitePeriodS,
    );
    // D-711: the window opens with `R-1.7`'s guaranteed elite, drawn as Classic's is (`R-11.20`),
    // so Survival meets the Stormshell and its Thunder Stomp as the other modes do.
    if (!wasOpen && state.survivalEliteWindow.active) {
      state.guaranteedElitesPending += ELITE_WAVE_GUARANTEED_ELITES;
    }
  }

  // The accrue/spend loop runs per tick so the clamp and the caps are evaluated
  // at tick granularity, exactly as `R-11.12`/`R-11.13` describe.
  for (let tick = 0; tick < dtTicks; tick += 1) {
    stepWaveClock(state, state.mode, 1, scratch.throttle);
    state.waveSpawnMult = scratch.throttle.waveSpawnMult;

    // `R-11.13`: accrue, then clamp — excess is discarded, never banked.
    // `R-11.17`: effective rate is `spawnBudgetRate × waveSpawnMult × eventSpawnMult`, times
    // the challenge's `spawnRateMult` (`R-1.20`). The caps below are unchanged (`R-11.14`).
    const rate =
      LIVE_TUNING.spawnBaseRate *
      d *
      scratch.throttle.rateMultiplier *
      eventSpawnMult *
      spawnRateMult;
    const accrued = state.budget + rate / TICKS_PER_SECOND;
    state.budget = accrued > SPAWN_BUDGET_BACKLOG_MAX ? SPAWN_BUDGET_BACKLOG_MAX : accrued;

    // `R-1.7`: a pending guaranteed elite is spent before the weighted draw, so
    // the elite wave's promise is honoured on the first tick that can pay for it.
    if (state.guaranteedElitesPending > 0) {
      spendGuaranteedElite(state, world, rng, scratch, d);
    }

    // `R-11.12`/`R-11.13`: spend while affordable and under the cap.
    while (requests.count < SPAWN_MAX_SPAWNS_PER_TICK) {
      const guard = spawnGuard(
        world.concurrentEnemiesAlive + requests.count,
        world.livePooledEnemies + requests.count,
      );
      if (guard === SpawnGuard.AtConcurrencyCap) break;
      if (guard === SpawnGuard.PoolExhausted) {
        // `R-18.17`: pool exhaustion drops the request and counts it. This is a
        // different outcome from the concurrency cap, which defers.
        state.droppedByCap += 1;
        break;
      }

      drawArchetype(
        scratch.draw,
        world.candidates,
        column,
        world.runTimeS,
        state.budget,
        rng,
        roundIndex,
      );
      state.spawnAttemptsThisTick += 1;
      if (scratch.draw.empty) break;

      placeSpawn(scratch.placement, world.surface, world.playerX, world.playerZ, rng);
      if (!scratch.placement.ok) break; // `R-18.3`: skip, keep points.

      // `R-11.18`: a promotable normal spawn rolls the promotion chance.
      const promotion = rollPromotion(rng);

      const index = requests.count;
      requests.archetypeIds[index] = scratch.draw.archetypeId;
      requests.xs[index] = scratch.placement.pos.x;
      requests.ys[index] = scratch.placement.pos.y;
      requests.zs[index] = scratch.placement.pos.z;
      requests.costs[index] = scratch.draw.spawnCost;
      requests.promotions[index] = promotion;
      requests.usedAnchor[index] = scratch.placement.usedAnchor;
      requests.ds[index] = d;
      requests.count = index + 1;

      // `R-11.13`: spend only after a successful placement.
      state.budget -= scratch.draw.spawnCost;
      if (state.budget < 0) state.budget = 0;
    }
  }

  return requests.count;
}

/**
 * `R-1.7`/`R-11.20` — spends one pending guaranteed elite.
 *
 * The type is selected by `selectGuaranteedElite` in ascending type id
 * (`R-16.4`), with `R-18.14`'s fallback. The spawn is placed through the same
 * `R-11.15` path as any other spawn — the elite wave changes *which* archetype is
 * spawned, not how it is placed.
 *
 * A guaranteed elite that cannot be placed is **not** consumed: its cost is not
 * charged and `guaranteedElitesPending` is not decremented, so the promise
 * survives to the next tick (`R-18.3`'s "points stay, retry next tick" applied to
 * the elite grant).
 */
function spendGuaranteedElite(
  state: SpawnDirectorState,
  world: SpawnDirectorWorld,
  rng: Rng,
  scratch: SpawnDirectorScratch,
  d: number,
): void {
  const requests = scratch.requests;
  if (requests.count >= SPAWN_MAX_SPAWNS_PER_TICK) return;

  const guard = spawnGuard(
    world.concurrentEnemiesAlive + requests.count,
    world.livePooledEnemies + requests.count,
  );
  if (guard !== SpawnGuard.Ok) {
    if (guard === SpawnGuard.PoolExhausted) state.droppedByCap += 1;
    return;
  }

  // An elite's cost comes from the archetype record's `R-11.2` row; the candidate
  // list carries it, so the elite is looked up there rather than a cost being
  // invented. Elite weight in the `R-11.16` column is 0, which is exactly why the
  // elite is spent here and not by the weighted draw.
  const eliteCost = eliteCostFromCandidates(world.candidates, state.mode);
  if (eliteCost < 0 || eliteCost > state.budget) return;

  placeSpawn(scratch.placement, world.surface, world.playerX, world.playerZ, rng);
  if (!scratch.placement.ok) return; // `R-18.3`: keep the pending elite.

  const promotion = selectGuaranteedEliteFor(world, rng);
  if (promotion === Promotion.None) return;

  const index = requests.count;
  const eliteId = eliteIdFor(promotion);
  requests.archetypeIds[index] = eliteId;
  requests.xs[index] = scratch.placement.pos.x;
  requests.ys[index] = scratch.placement.pos.y;
  requests.zs[index] = scratch.placement.pos.z;
  requests.costs[index] = eliteCost;
  requests.promotions[index] = promotion;
  requests.usedAnchor[index] = scratch.placement.usedAnchor;
  requests.ds[index] = d;
  requests.count = index + 1;

  state.budget -= eliteCost;
  if (state.budget < 0) state.budget = 0;
  state.guaranteedElitesPending -= 1;
}

/** `R-11.2`'s elite row cost, read from the candidate list rather than invented. */
function eliteCostFromCandidates(candidates: readonly ArchetypeCandidate[], mode: RunMode): number {
  for (let i = 0; i < candidates.length; i += 1) {
    const candidate = candidates[i] as ArchetypeCandidate;
    if (
      candidate.id === eliteIdFor(Promotion.Alpha) ||
      candidate.id === eliteIdFor(Promotion.Stormshell)
    ) {
      return candidate.spawnCost;
    }
  }
  // No elite row is present (the shipped catalogue has none: `R-11.2` gives elites no cost).
  // D-711: Survival's window elite then costs what its dearest base does. Classic's `R-1.7` elite
  // stays unfunded until its balance is measured with it, and the grant is left pending.
  if (mode !== "survival") return -1;
  let cost = -1;
  for (let e = 0; e < ELITE_DEFS.length; e += 1) {
    const base = ELITE_DEFS[e]!.baseArchetypeId as string;
    for (let i = 0; i < candidates.length; i += 1) {
      const candidate = candidates[i] as ArchetypeCandidate;
      if ((candidate.id as string) === base && candidate.spawnCost > cost)
        cost = candidate.spawnCost;
    }
  }
  return cost;
}

/** The elite id a promotion code selects. */
function eliteIdFor(promotion: number): EnemyDefId {
  return promotion === Promotion.Stormshell
    ? (ELITE_TYPE_IDS[1] as unknown as EnemyDefId)
    : (ELITE_TYPE_IDS[0] as unknown as EnemyDefId);
}

/** `R-11.20`'s guaranteed-elite selection, with `R-18.14`'s fallback. */
function selectGuaranteedEliteFor(world: SpawnDirectorWorld, rng: Rng): number {
  return selectGuaranteedElite(rng, world.registryHas);
}
