/**
 * `tests/headless/survival-run` — `15-roadmap.md` §M5's **Survival** gate fixture.
 *
 * **This file FAILS today, and that failure is the CORRECT and REQUIRED
 * outcome.** With `classic-run.test.ts` it is the mechanical proof of the M5
 * blocking finding recorded in
 * `docs/plans/m5-evidence/07-F1-RESTORE-FINDINGS.md` §12.
 *
 * ## What the contract requires of this fixture
 *
 * `docs/plans/M5-COMPLETION-CONTRACT.md:66-68` requires each mode fixture to
 * *"assert a terminal `RunResult` against the `R-1.11` outcome it should carry,
 * and each **fails** if the run does not reach its terminal state within its tick
 * budget."* Line 186 names the alternative a defect: *"A fixture that passes
 * without reaching its terminal state — a vacuous test is a defect."*
 *
 * So this fixture drives a real Survival run **past its first periodic boss** —
 * `R-1.12`'s `SURVIVAL_BOSS_PERIOD_S = 180` s, which is **10800** ticks at
 * `TICKS_PER_SECOND = 60` — and asserts the run reaches a **terminal**
 * `RunResult`.
 *
 * It **does not** assert the endless advance. A fixture that asserted "the
 * cadence keeps firing forever" would be green and vacuous: `R-1.12` says
 * *"the run ends only on player death or manual exit"*, and neither exists in
 * this tree, so Survival has no terminal state to reach. That is blocker **B3**.
 *
 * ## The measured facts
 *
 * The cadence itself **works**: driving 12000 ticks advances
 * `world.budget.nextSurvivalBossAtS` from 180 to 360, i.e. the first boss's
 * period was crossed at exactly tick **10800** and the second period was then
 * armed. `stepSurvivalBossCadence` is step-size independent and is wired at
 * `src/sim/systems/stage-system.ts`'s `stepSurvivalCadence`. What is missing is
 * everything *after* the advance:
 *
 * - the advance records the boss in the hashed cadence state and **does not
 *   create an encounter** — the system's own header records this: *"The spawned
 *   boss is not yet realised as an encounter"*, because no enemy/boss entity
 *   allocation path exists in the tree (`SpawnSystem`'s director fills a request
 *   buffer no drain step consumes). So `bossEncountersFor(world)` stays `[]`.
 * - **nothing writes `"lost"`.** Grepping `src/` for `"lost"` finds a comment and
 *   the type declaration and no writer (`src/sim/systems/stage-system.ts:506`,
 *   `src/sim/bootstrap.ts:117`). `R-1.12`'s two termination conditions — player
 *   death, manual exit — are both unimplemented.
 * - `sim/progression/run-result` and `buildRunResult`, which `10-modules.md:386`
 *   names as the `RunResult` owner, **do not exist in the tree**. So a
 *   rulebook-shaped `RunResult` (`05` §6: `outcome: 'victory' | 'failure' |
 *   'abandoned'`) cannot even be constructed here; only the world's own
 *   `run.outcome` mirror is observable, and it stays `null`.
 *
 * Determinism (`AGENTS.md` §4): the stub registry is fixed-version, the clock is
 * manual, the RNG is the real seeded factory, and the tape is a pure function of
 * `seq`. Nothing here reads a wall clock or an unseeded RNG.
 */

import { describe, expect, it } from "vitest";
import type { InputFrame } from "@/core/input";
import { SURVIVAL_BOSS_PERIOD_S } from "@/content/balance";
import { secondsToTicks } from "@/core/time";
import { bossEncountersFor } from "@/sim/boss";
import { createFixtureSpec } from "../harness/content-fixture";
import { makeSim, type SimHarness } from "../harness/make-sim";

/**
 * `R-1.12`'s first periodic boss, in ticks.
 *
 * Read from the rule's own declaration site via `R-1.1`'s conversion rather than
 * written as `10800`, so the fixture tracks the rule (`AGENTS.md` §1). The header
 * records the arithmetic for a reader: `180 s × 60 ticks/s = 10800 ticks`.
 */
const FIRST_BOSS_AT_TICKS = secondsToTicks(SURVIVAL_BOSS_PERIOD_S);

/**
 * How many ticks this fixture drives before declaring the run non-terminal.
 *
 * **Past the first periodic boss, with headroom for several more.** The gate
 * names the first boss; the budget is 4 periods so a run that misses the first
 * cannot be mistaken for one that merely needed longer, and so the failure
 * message can report how far the cadence actually got.
 */
const SURVIVAL_BUDGET_TICKS = FIRST_BOSS_AT_TICKS * 4;

/** The run seed the fixture drives (`R-1.2`, `R-16.1`). */
const RUN_SEED = 0x5a2b_1a1c;

/** One frame, taken by `seq` (`R-14.6`, `R-14.8`). */
function frame(seq: number): InputFrame {
  return { move: { x: 0, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq };
}

const TAPE = { at: frame };

/** The observable facts that decide whether a Survival run has ended. */
interface SurvivalObservable {
  /** Whether the run reached an end state at all. */
  readonly terminal: boolean;
  /** The session phase (`R-1.14`). */
  readonly phase: string;
  /** The resolved outcome, or `null` (`R-1.11`). */
  readonly outcome: string | null;
  /** The tick the run reached. */
  readonly tick: number;
  /** The run's elapsed gameplay seconds (`R-1.15`). */
  readonly runTimeS: number;
  /** `R-1.12`'s run second at which the next boss is due. */
  readonly nextSurvivalBossAtS: number;
  /** `R-1.12`'s identity of the next cycle boss. */
  readonly bossCycleIndex: number;
  /** How many live boss encounters the world holds (`R-1.8`). */
  readonly bossEncounters: number;
  /** The stage machine's state (`07` §8). */
  readonly stageState: string;
}

/** Read every observable that would change if Survival could end. */
function readObservable(h: SimHarness): SurvivalObservable {
  const { world } = h.sim;
  // Read through the production accessor rather than reaching into
  // `stores.byName` by hand: `bossEncountersFor` is `R-1.8`'s own live-encounter
  // read, and it is also the call that **throws** when the mandatory `Boss` store
  // is absent — so this observable doubles as a check that the M5-T8 store is
  // present in every world this fixture hashes (AGENTS.md §4's hard constraint).
  const bossEncounters = bossEncountersFor(world).length;
  return {
    terminal: world.run.phase === "RUN_RESULTS" || world.run.outcome !== null,
    phase: world.run.phase,
    outcome: world.run.outcome,
    tick: world.tick,
    runTimeS: world.run.runTimeS,
    nextSurvivalBossAtS: world.budget.nextSurvivalBossAtS,
    bossCycleIndex: world.budget.bossCycleIndex,
    bossEncounters,
    stageState: world.stage.state,
  };
}

/** Drive until terminal or budget-exhausted; report whether the first boss fired. */
function driveSurvival(
  h: SimHarness,
  budget: number,
): { readonly last: SurvivalObservable; readonly bossFiredAtTick: number } {
  let last = readObservable(h);
  let bossFiredAtTick = 0;
  // The due time's first observable value is `SURVIVAL_BOSS_PERIOD_S` (the mirror
  // is written on tick 1 — see the positive-half test below), so the *crossing*
  // is the increment PAST that first period, not any change whatsoever.
  let sawFirstPeriod = false;
  for (let i = 0; i < budget; i += 1) {
    const before = last.nextSurvivalBossAtS;
    h.step(1, TAPE);
    last = readObservable(h);
    if (!sawFirstPeriod && last.nextSurvivalBossAtS === SURVIVAL_BOSS_PERIOD_S) {
      sawFirstPeriod = true;
      continue;
    }
    // The cadence crosses the period by advancing the due time by one period;
    // record the tick it happened rather than assuming it.
    if (bossFiredAtTick === 0 && last.nextSurvivalBossAtS > before) {
      bossFiredAtTick = last.tick;
    }
    if (last.terminal) return { last, bossFiredAtTick };
  }
  return { last, bossFiredAtTick };
}

describe("headless/Survival run reaches its terminal RunResult (15 §M5 exit gate)", () => {
  it("drives a Survival run past its first periodic boss to a TERMINAL state", () => {
    const h = makeSim({
      content: createFixtureSpec().build(),
      runSeed: RUN_SEED,
      mode: "survival",
      creatureId: "fix_creature",
      difficulty: "Normal",
    });

    // `R-1.12`: Survival has no regions and no portals. It starts in the endless
    // arena's `WAVE_ACTIVE` and never enters the region machine.
    expect(h.sim.world.stage.mode).toBe("survival");
    expect(h.sim.world.stage.state).toBe("WAVE_ACTIVE");

    const { last: final, bossFiredAtTick } = driveSurvival(h, SURVIVAL_BUDGET_TICKS);

    console.log(
      `[survival-run] first periodic boss period crossed at tick ${bossFiredAtTick} ` +
        `(R-1.12 SURVIVAL_BOSS_PERIOD_S=${SURVIVAL_BOSS_PERIOD_S}s = ${FIRST_BOSS_AT_TICKS} ticks)`,
    );
    console.log(
      `[survival-run] after ${final.tick} ticks: phase=${final.phase} ` +
        `outcome=${String(final.outcome)} stageState=${final.stageState} ` +
        `nextSurvivalBossAtS=${final.nextSurvivalBossAtS} ` +
        `bossCycleIndex=${final.bossCycleIndex} bossEncounters=${final.bossEncounters} ` +
        `runTimeS=${final.runTimeS}`,
    );

    expect(
      final.terminal,
      [
        "M5 gate condition FAILED: a Survival run did not reach a terminal RunResult.",
        "",
        "  REQUIRED (15-roadmap.md §M5, R-1.12, M5-COMPLETION-CONTRACT.md:66-68):",
        `    the run survives to its first periodic boss (SURVIVAL_BOSS_PERIOD_S =`,
        `    ${SURVIVAL_BOSS_PERIOD_S} s = ${FIRST_BOSS_AT_TICKS} ticks) and ENDS with a correct`,
        `    RunResult, within its tick budget.`,
        `  MEASURED: no terminal state after ${SURVIVAL_BUDGET_TICKS} ticks (4 boss periods).`,
        "",
        `  The cadence itself WORKED: the first boss period was crossed at tick`,
        `  ${bossFiredAtTick}, and the second was then armed (nextSurvivalBossAtS moved`,
        `  180 -> 360). What is missing is everything AFTER the advance.`,
        "",
        `  State at the budget's end (this is the whole measurement):`,
        `    phase                = ${final.phase}          (RUN_RESULTS was never entered)`,
        `    run.outcome          = ${String(final.outcome)}          (R-1.12: ends only on death or manual exit)`,
        `    stage.state          = ${final.stageState}`,
        `    nextSurvivalBossAtS  = ${final.nextSurvivalBossAtS}`,
        `    bossCycleIndex       = ${final.bossCycleIndex}`,
        `    bossEncounters       = ${final.bossEncounters}          (the advance records a boss; it creates no encounter)`,
        `    runTimeS             = ${final.runTimeS}`,
        "",
        "  WHY (blocker B3, verified by command in",
        "  docs/plans/m5-evidence/07-F1-RESTORE-FINDINGS.md §12):",
        "",
        "  B3  Survival has NO termination path. R-1.12 says 'the run ends only on",
        "      player death or manual exit' and NEITHER EXISTS. Grepping src/ for",
        '      "lost" finds only a comment (src/sim/systems/stage-system.ts:506) and the',
        "      type declaration (src/sim/bootstrap.ts:117) — no writer. So run.outcome",
        "      can never become non-null in Survival.",
        "",
        "  Three further facts, each measured:",
        "    1. The advance creates no encounter. stepSurvivalBossCadence returns the",
        "       boss id and D(t); turning that into a live BossEncounter needs an entity",
        "       handle, and NO enemy/boss entity allocation path exists in the tree.",
        "       src/sim/spawn's director fills a request buffer that no drain step",
        "       consumes. bossEncountersFor(world) stays [] — see bossEncounters above.",
        "    2. sim/progression/run-result and buildRunResult, which 10-modules.md:386",
        "       names as the RunResult owner, DO NOT EXIST in the tree. A rulebook-shaped",
        "       RunResult (05 §6: outcome 'victory' | 'failure' | 'abandoned') cannot be",
        "       constructed here at all.",
        "    3. There is also no R-1.11 vocabulary agreement: the tree's run.outcome is",
        "       'won' | 'lost' | null (src/sim/bootstrap.ts:117) while R-1.11 and the",
        "       RunEnded event both say 'victory' | 'failure' | 'abandoned'.",
        "",
        "  The run does not hang and does not throw: it advances forever. That is why",
        "  this assertion exists — M5-COMPLETION-CONTRACT.md:186 names 'a fixture that",
        "  passes without reaching its terminal state' a defect. This red is the",
        "  measured statement that M5 is not done; it is not a test-suite problem.",
      ].join("\n"),
    ).toBe(true);

    // Only reached once the run IS terminal: then it must carry a resolved
    // outcome and have left the live phase (R-1.14).
    expect(final.phase).toBe("RUN_RESULTS");
    expect(final.outcome).not.toBeNull();
  });

  it("records the cadence advance as the positive half — the boss period really is crossed", () => {
    // The other direction, and the reason the failure above is narrowly about
    // TERMINATION rather than about the cadence being broken. `R-1.12`'s periodic
    // boss period is reached, at the tick the rule names, measured by driving.
    //
    // This assertion is GREEN today. It is what lets a reader say "Survival's
    // cadence works; Survival's ending does not", rather than "Survival is broken".
    const h = makeSim({
      content: createFixtureSpec().build(),
      runSeed: RUN_SEED,
      mode: "survival",
      creatureId: "fix_creature",
      difficulty: "Normal",
    });

    expect(h.sim.world.run.phase).toBe("RUN_ACTIVE");

    // **The mirror's first value is written on tick 1, not at tick 0.** At tick 0
    // `world.budget.nextSurvivalBossAtS` is still the director's initial `0`; the
    // stage system mirrors the cadence onto the director every tick
    // (`src/sim/systems/stage-system.ts`'s `stepSurvivalCadence`) and the cadence's
    // own seeding is `SURVIVAL_BOSS_PERIOD_S`. Measured, and asserted here rather
    // than assumed, because a fixture that expected `180` at tick 0 would be
    // asserting a value the sim does not produce.
    expect(h.sim.world.budget.nextSurvivalBossAtS).toBe(0);
    h.step(1, TAPE);
    expect(h.sim.world.budget.nextSurvivalBossAtS).toBe(SURVIVAL_BOSS_PERIOD_S);

    // Drive to one tick short of the period: the boss is not yet due.
    h.step(FIRST_BOSS_AT_TICKS - 2, TAPE);
    expect(h.sim.world.budget.nextSurvivalBossAtS).toBe(SURVIVAL_BOSS_PERIOD_S);
    expect(h.sim.world.run.runTimeS).toBeLessThan(SURVIVAL_BOSS_PERIOD_S);

    // The crossing tick: `R-1.12`'s interval is closed at its start, so the boss
    // due at exactly 180 s is due AT 180 s, not one tick later. Measured: the due
    // time advances 180 -> 360 at tick 10800 exactly.
    h.step(1, TAPE);
    expect(h.sim.world.tick).toBe(FIRST_BOSS_AT_TICKS);
    expect(h.sim.world.run.runTimeS).toBe(SURVIVAL_BOSS_PERIOD_S);
    expect(h.sim.world.budget.nextSurvivalBossAtS).toBe(SURVIVAL_BOSS_PERIOD_S * 2);

    // The run is still going, with no outcome — which is exactly the gap this
    // fixture's first test reports.
    expect(h.sim.world.run.phase).toBe("RUN_ACTIVE");
    expect(h.sim.world.run.outcome).toBeNull();
  });
});
