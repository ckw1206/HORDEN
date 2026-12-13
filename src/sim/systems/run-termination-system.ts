/**
 * `sim/systems/run-termination-system` — the registered `RunTerminationSystem`
 * (`01` R-1.11, R-1.12, R-7.8, R-1.14, R-1.16; `10` §3.1's `sim/systems`).
 *
 * **Why it exists.** `StageSystem` writes `run.outcome = "won"` only through the
 * final-boss kill; this system is the writer of `"lost"`. `R-1.12` gives Survival
 * **no victory state**: *"the run ends only on player death or manual exit. There
 * is no victory state."* Without a `"lost"` writer a Survival run could not end,
 * and a fixture that passes without reaching a terminal state is correctly
 * refused.
 *
 * **Why this file exists separately from `sim/session/run-termination`.** The
 * decision logic (the `R-7.8` death predicate, the `R-1.14` transition, the
 * `02` §8.2 emit) lives in `sim/session/run-termination`, which does **not**
 * import `sim/progression`. This file is the
 * composition root that may import both: it supplies `sim/progression`'s
 * `buildRunResult` as the injected {@link RunResultBuilder}, which is what keeps
 * `sim/session → sim/progression → sim/bootstrap → sim/session` from closing an
 * `IR-8` cycle.
 *
 * **This is the same split `sim/systems/stage-system` uses** — it
 * imports `sim/stage` and `sim/spawn`, and composes both
 * while `sim/stage` itself imports neither. A system file is where a cross-subtree
 * integration belongs (`AGENTS.md` §3: *"one file, one job"* — and the job here is
 * the composition).
 *
 * ## Order — `1500`
 *
 * The other systems' occupied keys
 * (`grep -oE 'order: [A-Za-z_0-9]+' src/sim/systems/*.ts src/sim/ai/*.ts …`) are
 * `50` `RunTimer` · `100` `PlayerMovementSystem` · `200` `EnemyAISystem` · `250`
 * `BossStartSystem` · `300` `SpawnSystem` · `600` `TargetingSystem` · `700`
 * `AbilitySystem` · `800` `ProjectileSystem` · `900` `CollisionSystem` · `1000`
 * `DamageSystem` · `1050` `HealthSystem` · `1100` `StatusEffectSystem` · `1125`
 * `ExperienceSystem` · `1150` `LevelUpSystem` · `1300` `BossSystem` · `1350`
 * `StageSystem` · `1400` `RewardSystem` · `1600` `CleanupSystem`.
 *
 * `1500` sits strictly between `RewardSystem@1400` and `CleanupSystem@1600` and
 * collides with nothing. It is deliberately **not** last: `R-14.10` says *"No sim
 * mutation occurs after entering [`RUN_RESULTS`] except `CleanupSystem`"*, so
 * `CleanupSystem@1600` must stay the final row.
 *
 * **Why after `StageSystem@1350`.** `R-1.11(a)`'s victory is decided there
 * (`stage-system.ts`). This system reads `run.outcome` before deciding a death
 * is still relevant: if the final boss died on the same tick the player's death
 * lockout expired, the run already has its victory and a failure must not
 * overwrite it. Running after `StageSystem` makes that observation *this tick's*.
 *
 * **Why after `HealthSystem@1050`.** `R-7.8`'s lockout is derived from `R-7.6`'s
 * `DYING` clock, which `HealthSystem` arms on the tick health reaches 0. Reading
 * it before it is armed would defer the death by a tick.
 *
 * ## Phase mask — `RUN_ACTIVE`, `BOSS_INTRO`, `PAUSED`
 *
 * Those are the states in which a run can legitimately end. `R-1.14`'s table
 * gives `RUN_ACTIVE` and `PAUSED` a `RUN_RESULTS` exit; `BOSS_INTRO`'s only listed
 * exit is `RUN_ACTIVE`, but a player who dies during a boss intro must not have to
 * wait out the intro, so the system is allowed to **ask** — the FSM still refuses
 * an illegal transition, so including the phase cannot produce one.
 * `REGION_TRANSITION` is excluded although `R-1.14` permits the exit: the region
 * teardown (`R-13.5`) is mid-flight and a payload built against a half-torn-down
 * world would report the wrong region.
 *
 * ## Determinism (`AGENTS.md` §4)
 *
 * Integer tick arithmetic and keyed store reads. No clock, no RNG, no iteration
 * order consulted for a result. The scratch record is allocated once per run, on
 * `Sim`, so the hot path allocates nothing.
 *
 * ## Reachability
 *
 * `bootstrapSim` allocates the player at tick 0 (a real `Player`-store entity
 * with a `Health` row), and the `R-11.10` melee damage→FSM bridge lets enemies
 * hit it, so the death path this system composes **fires in a live run**. The
 * reachability account lives in `sim/session/run-termination`'s "Reachability"
 * section.
 */

import type { Sim } from "../bootstrap";
import {
  buildRunResult,
  finalizeRunEssence,
  progressionFor,
  runOutcomeFor,
  unlocksEarnedFor,
} from "../progression";
import {
  createTerminationScratch,
  endRunManually,
  finishDefenseRun,
  finishRunVictory,
  playerDeathTick,
  playerIsDead,
  stepRunTermination,
  survivalHasNoVictory,
  type RunResultBuilder,
  type TerminationOutcome,
  type TerminationScratch,
} from "../session";
import { phaseMask, type SystemDef } from "./system-def";

/**
 * `05` §6's payload builder, adapted to the session module's `(world, abandoned)`
 * seam. The `abandoned` flag is `R-1.11(c)`'s discriminator, which the world's own
 * `RunState.outcome` cannot carry (see `sim/progression/run-result`'s
 * `RULEBOOK_OUTCOME`).
 */
const buildResult: RunResultBuilder<ReturnType<typeof buildRunResult>> = (world, abandoned) => {
  const typed = world as Sim["world"];
  const run = progressionFor(typed);
  // `R-15.3`/`R-15.6`/`R-15.10`: the end-of-run Essence is banked before the
  // payload reads the ledger, once.
  finalizeRunEssence(typed, abandoned);
  const outcome = runOutcomeFor(typed.run.outcome, abandoned);
  // `R-9.1`/`R-12.13`: the run's own tallies, counted on the reward and damage paths.
  return buildRunResult({
    world: typed,
    abandoned,
    killsByTier: run.killsByTier,
    bossesDefeated: run.bossesDefeated,
    damageDealt: run.damageDealt,
    damageTaken: run.damageTaken,
    unlocksEarned:
      outcome === null ? [] : unlocksEarnedFor(run.killsByTier, typed.stage.mode, outcome),
  });
};

/**
 * `R-1.11(a)` — end a won run: `RunEnded` and the payload, once. Called by
 * `StageSystem` on the tick it records the victory.
 */
export function endRunAsVictory(sim: Sim): void {
  finishRunVictory(sim, sim.terminationScratch, buildResult);
}

/** Order key for `RunTerminationSystem`. Provenance in the file header. */
export const RUN_TERMINATION_SYSTEM_ORDER = 1500;

/**
 * The registered `RunTerminationSystem`. Body is one call into
 * `sim/session/run-termination`'s `stepRunTermination`; the composition is the
 * payload builder above and the scratch record on `Sim`.
 */
export const RunTerminationSystem: SystemDef = {
  id: "RunTerminationSystem",
  order: RUN_TERMINATION_SYSTEM_ORDER,
  phaseMask: phaseMask("RUN_ACTIVE", "BOSS_INTRO", "PAUSED"),
  needsRender: false,
  run(sim: Sim): void {
    const defense = sim.defense;
    if (defense !== undefined && !sim.terminationScratch.abandoned) {
      // D-682: a hero's fall is a revive at the shrine, not the end. The run ends when the goddess
      // falls or the vigil is banked.
      if (defense.pendingEnd !== null) {
        finishDefenseRun(sim, sim.terminationScratch, buildResult, defense.pendingEnd === "won");
      }
      return;
    }
    stepRunTermination(sim, sim.terminationScratch, buildResult);
  },
};

// Re-exported so a consumer of the termination path needs one import, and so the
// seam's vocabulary is reachable without a deep import into `sim/session`
// (`10` §4.1, `no-deep-import-into-sim`).
export {
  createTerminationScratch,
  endRunManually,
  playerDeathTick,
  playerIsDead,
  stepRunTermination,
  survivalHasNoVictory,
};
export type { TerminationOutcome, TerminationScratch };

/**
 * The player's `R-7.8` lockout tick in a live sim, or `null` when the player is
 * alive (or the world carries no player — see the header's measured limitation).
 * A thin re-export so a test can read the same value the system decides on.
 */
export { PLAYER_DEATH_LOCKOUT_TICKS } from "../session";
