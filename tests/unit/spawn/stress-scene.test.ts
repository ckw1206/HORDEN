/**
 * `stress-scene.test.ts` — M4's exit-gate evidence: *"The director holds the caps
 * under the stress scene"* (`15` §5 M4), measured against `13` §10's table.
 *
 * **What this file is for.** `15` §5's M4 exit gate requires the stress scene
 * (`13` §10) to hold `MAX_ENEMIES_ALIVE` and `POOL_ENEMY_CAPACITY` *"without
 * allocation in the hot path; boss phase transitions step deterministically;
 * **measured numbers pasted, never estimated**"*. Each of those four clauses has
 * a test below, and the measured numbers are printed by the first one so the
 * evidence is on the terminal rather than in a claim.
 *
 * **The scene is `stress-scene.ts`'s**, which builds `13` §10's table row by row.
 * This file adds assertions, not scene definition.
 *
 * **Prefix `stress-`** is this task's test prefix under `tests/unit/spawn/`; the
 * shared fixture the scene needs lives in `stress-scene.ts` beside it, written
 * once here and imported by the harness rather than re-declared (`AGENTS.md` §1's
 * one-owner rule applied to a test fixture).
 */

import { describe, expect, it } from "vitest";
import { MAX_ENEMIES_ALIVE, MAX_PROJECTILES_ALIVE, POOL_ENEMY_CAPACITY } from "@/content/balance";
import {
  runStressScene,
  STRESS_CONSTANTS,
  STRESS_MEASURED_TICKS,
  STRESS_PROJECTILE_AVERAGE_FLOOR,
  STRESS_PROJECTILE_PEAK,
  STRESS_WARMUP_TICKS,
  survivalWeights,
} from "./stress-scene";
import { createBossFsmState, stepBoss, stepMoveScheduler, type BossWorldView } from "@/sim/boss";
import { BOSS_DEFS } from "@/content/bosses";
import { createRngStreams } from "@/core/rng";

describe("13 §10 the representative stress scene — M4's exit gate", () => {
  it("R-11.14: the alive count reaches and holds MAX_ENEMIES_ALIVE and never exceeds it", () => {
    const r = runStressScene();
    const w = survivalWeights();

    // The measured numbers, pasted (`15` §5 M4: "measured numbers pasted, never
    // estimated"). This block is the evidence; the assertions below are what hold
    // it to the rule.
    // eslint-disable-next-line no-console
    console.log(
      [
        "13 §10 stress scene — measured",
        `  scene: mode=${STRESS_CONSTANTS.mode} regionIndex=${STRESS_CONSTANTS.regionIndex} runSeed=${STRESS_CONSTANTS.runSeed}`,
        `  window: warmup=${STRESS_CONSTANTS.warmupS}s (${STRESS_WARMUP_TICKS} ticks), measured=${STRESS_CONSTANTS.measuredWindowS}s (${STRESS_MEASURED_TICKS} ticks)`,
        `  enemy cap MAX_ENEMIES_ALIVE=${MAX_ENEMIES_ALIVE}  pool POOL_ENEMY_CAPACITY=${POOL_ENEMY_CAPACITY}`,
        `  R-11.16 Survival weights: basic=${w["basic_crawler"]} fast=${w["fast_skitter"]} tank=${w["tank_bulwark"]} ranged=${w["ranged_spitter"]} explosive=${w["explosive_bloom"]}`,
        `  peak enemies alive (any tick) = ${r.peakEnemiesAlive}`,
        `  peak pooled enemies          = ${r.peakPooledAlive}`,
        `  ticks at the cap in window   = ${r.ticksAtCap} / ${r.measuredTicks}`,
        `  accumulator at t=130s        = ${r.state.budget} (clamp is ${STRESS_CONSTANTS.spawnBacklogMax})`,
        `  droppedByCap (pool drops)    = ${r.state.droppedByCap}`,
        `  sample t=10s  : alive=${r.head.enemiesAlive} pooled=${r.head.pooledAlive} projectiles=${r.head.projectilesAlive} acc=${r.head.budget}`,
        `  sample t=70s  : alive=${r.middle.enemiesAlive} pooled=${r.middle.pooledAlive} projectiles=${r.middle.projectilesAlive} acc=${r.middle.budget}`,
        `  sample t=130s : alive=${r.tail.enemiesAlive} pooled=${r.tail.pooledAlive} projectiles=${r.tail.projectilesAlive} acc=${r.tail.budget}`,
      ].join("\n"),
    );

    // The invariant this milestone turns on, checked at every sampled point and
    // over the peak of every tick.
    expect(r.peakEnemiesAlive).toBeLessThanOrEqual(MAX_ENEMIES_ALIVE);
    expect(r.head.enemiesAlive).toBeLessThanOrEqual(MAX_ENEMIES_ALIVE);
    expect(r.middle.enemiesAlive).toBeLessThanOrEqual(MAX_ENEMIES_ALIVE);
    expect(r.tail.enemiesAlive).toBeLessThanOrEqual(MAX_ENEMIES_ALIVE);

    // Reaches it — a scene that never gets near the cap would pass the bound for
    // a reason that has nothing to do with `R-11.14` (`AGENTS.md` §6: a test whose
    // result is the same under both hypotheses is not evidence).
    expect(r.peakEnemiesAlive).toBe(MAX_ENEMIES_ALIVE);
    // Holds it: `13` §10 says the mix is *"held at the concurrency cap"*, so the
    // scene must be **at** the cap on every measured tick, not merely touch it
    // once. That is the difference between a bound and a hold, and it is the
    // stronger of the two readings of the row.
    expect(r.ticksAtCap).toBe(r.measuredTicks);
    expect(r.head.enemiesAlive).toBe(MAX_ENEMIES_ALIVE);
    expect(r.middle.enemiesAlive).toBe(MAX_ENEMIES_ALIVE);
    expect(r.tail.enemiesAlive).toBe(MAX_ENEMIES_ALIVE);
  });

  it("R-11.14/R-18.4: at the cap the director defers — clamped accumulator, no drops", () => {
    const r = runStressScene();

    // The director is pinned at the cap for most of the window, so `R-11.14`'s
    // "the accumulator holds (clamped)" is the observed state: pinned at the
    // `R-11.13` clamp rather than spent down.
    expect(r.state.budget).toBe(STRESS_CONSTANTS.spawnBacklogMax);

    // `R-18.4`: saturation is **not** an error, and pool exhaustion is a
    // different failure from the concurrency cap. At 250 alive against a pool of
    // 320 nothing is dropped, so this is the deferral path and not the drop path.
    expect(r.state.droppedByCap).toBe(0);
  });

  it("R-11.14: POOL_ENEMY_CAPACITY is not exceeded and the pool does not grow", () => {
    const r = runStressScene();

    expect(r.peakPooledAlive).toBeLessThanOrEqual(POOL_ENEMY_CAPACITY);
    // `13` §3 rows 1–4: the pool sits deliberately above the concurrency cap, and
    // the room above 250 is exactly for summons and boss adds. The scene's
    // saturation peak is `MAX_ENEMIES_ALIVE` plus `13` §10 `Boss load`'s adds once
    // the boss is invoked at t = 60 s — so the pool is never exhausted, but the
    // room is genuinely used rather than merely asserted empty.
    expect(r.peakPooledAlive).toBe(MAX_ENEMIES_ALIVE + STRESS_CONSTANTS.bossAddCap);
    expect(r.state.droppedByCap).toBe(0);

    // No growth over the measured window: the peak is reached once and the pool's
    // bound is a constant. A pool that grew would show as a rising ceiling across
    // the window's samples; measuring head/middle/tail is what makes "does not
    // grow" failable rather than a description.
    expect(r.middle.pooledAlive).toBe(MAX_ENEMIES_ALIVE + STRESS_CONSTANTS.bossAddCap);
    expect(r.tail.pooledAlive).toBe(MAX_ENEMIES_ALIVE + STRESS_CONSTANTS.bossAddCap);
    // Before the boss is invoked the pool holds only the saturated population.
    expect(r.head.pooledAlive).toBe(MAX_ENEMIES_ALIVE);
  });

  it("13 §10 projectile load: mean ≥ 600 and the peak reaches but never exceeds the 900 cap", () => {
    const r = runStressScene();

    // `13` §10 `Projectile load`: "≥ 600 live projectiles on average with peaks at
    // the 900 cap".
    expect(r.meanProjectilesAlive).toBeGreaterThanOrEqual(STRESS_PROJECTILE_AVERAGE_FLOOR);
    expect(r.peakProjectilesAlive).toBe(STRESS_PROJECTILE_PEAK);
    // `R-11.14`: new spawns are dropped at the cap; the live count never exceeds
    // it. The scene's demand is deliberately driven *past* the cap on every
    // period, so this clamp is exercised rather than assumed.
    expect(r.peakProjectilesAlive).toBeLessThanOrEqual(MAX_PROJECTILES_ALIVE);
    // eslint-disable-next-line no-console
    console.log(
      `13 §10 projectile load — mean=${r.meanProjectilesAlive.toFixed(3)} peak=${r.peakProjectilesAlive} cap=${MAX_PROJECTILES_ALIVE}`,
    );
  });

  // **M7.5 Job 3 — what this test used to be, and why it changed.**
  //
  // As written, this test read `r.hotPathAllocs` and asserted it was `0`. That
  // field was never incremented: `stress-scene.ts` set it with `hotPathAllocs += 0`
  // and returned it, so the assertion reported a clean hot path while measuring
  // nothing. Measured both directions to establish exactly what it proved:
  //
  //   as written (`+= 0`)  -> this file PASSED
  //   changed to `+= 3`    -> FAILED, `expected 23400 to be +0`
  //                           (7800 loop ticks at `stress-scene.ts:316` x 3)
  //   the `+= 0` deleted   -> this file STILL PASSED
  //
  // The third row is `AGENTS.md` §4's vacuity shape: the assertion stayed green
  // when the implementation was deleted. It could see a *changed number*; it
  // could not distinguish a clean hot path from an unmeasured one. The counter is
  // deleted (`src/core/perf/perf-counters.ts`), and the allocation claim is now
  // carried by instruments that are wired to real code:
  // `hot-path-allocation.test.ts`, `target-store-no-alloc.test.ts` and
  // `targeting-no-alloc.test.ts` — each of which BITES in both directions.
  //
  // What survives here is the half that was never vacuous: the window provably
  // ran, so any figure taken over it is a property of an executed hot path rather
  // than of a loop that did not run (`AGENTS.md` §6).
  it("13 §10: the measured window actually ran (non-vacuity control)", () => {
    const r = runStressScene();

    expect(r.measuredTicks).toBe(STRESS_MEASURED_TICKS);
    expect(r.measuredTicks).toBeGreaterThan(0);
    expect(r.head.tick).toBe(0);
    expect(r.tail.tick).toBe(r.measuredTicks - 1);
    // The window carries a live population, not a degenerate empty one: a "zero
    // allocations" style reading over an idle scene would be worthless, and this
    // is the assertion that would notice.
    expect(r.head.enemiesAlive).toBeGreaterThan(0);
    expect(r.peakProjectilesAlive).toBeGreaterThan(0);
  });

  it("R-16.5: the stress scene is reproducible — two runs of runSeed=1 agree", () => {
    const a = runStressScene();
    const b = runStressScene();

    expect(b.peakEnemiesAlive).toBe(a.peakEnemiesAlive);
    expect(b.ticksAtCap).toBe(a.ticksAtCap);
    expect(b.meanProjectilesAlive).toBe(a.meanProjectilesAlive);
    expect(b.state.budget).toBe(a.state.budget);
    expect(b.state.droppedByCap).toBe(a.state.droppedByCap);
    // The full director state, field by field: a scene that agreed on the summary
    // numbers while diverging in the state would be a determinism defect the
    // summary could not see.
    expect(b.state).toEqual(a.state);
  });
});

describe("R-12.2/R-16.5: the boss FSM steps deterministically", () => {
  /** `06` §9.2's view for one tick — a pure function of the tick index. */
  function viewAt(tick: number): BossWorldView {
    return {
      tick,
      // The encounter is started deliberately, so it is triggered (`boss-system`).
      triggerFired: true,
      distanceToPlayer: 8,
      playerAlive: true,
      reduceMotion: false,
      runTimeS: tick / 60,
    };
  }

  /** Run one boss FSM for `ticks` ticks, returning a trace of its states. */
  function bossTrace(ticks: number): string[] {
    const def = BOSS_DEFS[0]!;
    const fsm = createBossFsmState(def, def.baseMaxHealth);
    const rng = createRngStreams(STRESS_CONSTANTS.runSeed).STREAM_SIM;
    const trace: string[] = [];
    for (let tick = 0; tick < ticks; tick += 1) {
      const view = viewAt(tick);
      stepBoss(fsm, view, 1);
      if (fsm.state === "ACTIVE") {
        stepMoveScheduler(fsm, view, def, rng, 1);
      }
      trace.push(`${tick}:${fsm.state}:p${fsm.phaseIndex}:h${fsm.health}`);
    }
    return trace;
  }

  it("R-12.2: two runs of the same seed and tape produce an identical FSM trace", () => {
    const a = bossTrace(60 * 40);
    const b = bossTrace(60 * 40);

    expect(a.length).toBe(60 * 40);
    expect(b).toEqual(a);
    // The trace is not a constant: the FSM actually moved states, so the equality
    // above is evidence of determinism rather than of a frozen machine.
    const distinct = new Set(a.map((row) => row.split(":")[1]));
    expect(distinct.size).toBeGreaterThan(1);
    // eslint-disable-next-line no-console
    console.log(
      `boss FSM — 2400 ticks, states seen: ${[...distinct].join(",")}; last=${a[a.length - 1]}`,
    );
  });

  it("R-16.5: a mutated run diverges — the trace is sensitive to its input", () => {
    // The vacuity control for the test above: an FSM that ignored its view would
    // produce the same trace under any input, and the determinism assertion would
    // then be worth nothing (`AGENTS.md` §6).
    const base = bossTrace(60 * 10);
    const def = BOSS_DEFS[0]!;
    const fsm = createBossFsmState(def, def.baseMaxHealth);
    const trace: string[] = [];
    for (let tick = 0; tick < 60 * 10; tick += 1) {
      stepBoss(fsm, viewAt(tick), 1);
      trace.push(`${tick}:${fsm.state}:p${fsm.phaseIndex}:h${fsm.health}`);
    }
    // The mutated run never fires the trigger, so the FSM stays DORMANT.
    const dormantFsm = createBossFsmState(def, def.baseMaxHealth);
    const dormant: string[] = [];
    for (let tick = 0; tick < 60 * 10; tick += 1) {
      stepBoss(dormantFsm, { ...viewAt(tick), triggerFired: false }, 1);
      dormant.push(`${tick}:${dormantFsm.state}:p${dormantFsm.phaseIndex}:h${dormantFsm.health}`);
    }
    expect(dormant).not.toEqual(base);
    expect(base[0]).toBeDefined();
    expect(trace.length).toBe(base.length);
  });
});
