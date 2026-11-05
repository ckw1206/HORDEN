/**
 * `tests/headless/survival-run` — `15-roadmap.md` §M5's **Survival** gate fixture.
 *
 * **This file is GREEN by design in the merged M7.5 tree.** The earlier "fails
 * today and the failure is correct" state — the mechanical proof of the M5
 * blocker in `docs/plans/m5-evidence/07-F1-RESTORE-FINDINGS.md` §12 — is closed:
 * both of `R-1.12`'s end conditions now fire in a live run, so the terminal
 * `RunResult` the M5 contract requires is reachable and asserted here.
 *
 * ## What the contract requires of this fixture
 *
 * `docs/plans/M5-COMPLETION-CONTRACT.md:66-68` requires each mode fixture to
 * *"assert a terminal `RunResult` against the `R-1.11` outcome it should carry,
 * and each **fails** if the run does not reach its terminal state within its tick
 * budget."* Line 186 names the alternative a defect: *"A fixture that passes
 * without reaching its terminal state — a vacuous test is a defect."* So this
 * fixture drives a real Survival run, asserts it reaches a **terminal**
 * `RunResult`, and asserts the run ends **before** `R-1.12`'s first periodic
 * boss is due — `SURVIVAL_BOSS_PERIOD_S = 180` s = **10800** ticks at
 * `TICKS_PER_SECOND = 60`.
 *
 * ## What the merged tree provides — the M5/B3 blockers are closed
 *
 * - **A player entity exists.** `bootstrapSim` allocates it (`sim/player/
 *   player-entity`, M6-CAPABILITY), with `Player` and `Health` rows.
 * - **Enemies damage it.** M7.5 Job 1 wired `R-11.10`'s melee resolution into
 *   the attack path, so contact damage runs — the zero-input tape is killed, and
 *   `R-7.8`'s death path runs through `sim/session/run-termination.ts:427`, which
 *   writes `world.run.outcome = "lost"` for both `R-1.11(b)` (death) and
 *   `R-1.11(c)` (manual exit), driven by `RunTerminationSystem@1500` through
 *   `R-1.14`'s legal `RUN_ACTIVE → RUN_RESULTS` transition.
 * - **Manual exit is exercisable** through `endRunManually` (test 3 below).
 *
 * ## The measured fact — ONE number, re-measured 11-04
 *
 * On this fixture's seed (`0x5a2b1a1c`, zero tape) the run is **terminal at tick
 * 4480**: death first observed at 4408, plus `R-7.8`'s 72-tick lockout. Measured
 * twice by a bounded seed-pinned probe with identical results. Earlier notes in
 * this file recorded different numbers for this seed; they were stale, and per
 * the review-round adjudication this file states the re-measured number only.
 *
 * **Consequence for the cadence claim.** 4480 < 10800, so the run dies before
 * the first periodic boss is due; the `R-1.12` crossing (`nextSurvivalBossAtS`
 * 180 → 360) is **not observable from this fixture's live state** — the run
 * timer freezes with `RUN_RESULTS` (`R-14.3`) and the mirror sits at 180. That
 * is a statement about the fixture, not the cadence: `spawn/survival-cadence`
 * and its unit coverage own the crossing arithmetic. What this file asserts
 * instead is that the run ends inside the boss window, with the due time still
 * armed at the rule's own period.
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
// M6 B3 — the termination trigger (`R-1.11(c)`) and `R-1.12`'s no-victory
// predicate, from `sim/session`'s barrel (never a deep import).
import { endRunManually, survivalHasNoVictory } from "@/sim/session";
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
      creatureId: "emberling",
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
        `    the run ends on death or manual exit within its budget (${SURVIVAL_BUDGET_TICKS} ticks).`,
        "",
        "  WHY THIS FAILS NOW (the old M5/B3 blockers are CLOSED — this is a",
        "  regression, not the 2026-10 blockers returning): bootstrap allocates the",
        "  player (M6-CAPABILITY) and M7.5 Job 1 wired R-11.10's melee damage, so a",
        "  zero-input Survival run is killed by contact — measured terminal tick",
        "  4480 (death 4408 + R-7.8's 72-tick lockout) on this seed, via",
        '  sim/session/run-termination.ts:427 writing outcome="lost". If this',
        "  assertion fails, one of those links broke: player allocation, the melee",
        "  damage→FSM bridge, or the R-7.8 lockout → RUN_RESULTS transition.",
        "",
        `  State at the budget's end (this is the whole measurement):`,
        `    phase                = ${final.phase}`,
        `    run.outcome          = ${String(final.outcome)}          (R-1.12: ends only on death or manual exit)`,
        `    stage.state          = ${final.stageState}`,
        `    nextSurvivalBossAtS  = ${final.nextSurvivalBossAtS}`,
        `    bossCycleIndex       = ${final.bossCycleIndex}`,
        `    bossEncounters       = ${final.bossEncounters}`,
        `    runTimeS             = ${final.runTimeS}`,
        `  Cadence: first period crossing recorded at tick ${bossFiredAtTick} ` +
          `(0 = never; a live run must be terminal before ${FIRST_BOSS_AT_TICKS}).`,
        "",
        "  M5-COMPLETION-CONTRACT.md:186 names 'a fixture that passes without",
        "  reaching its terminal state' a defect — so this assertion drives to the",
        "  end of the budget before failing, rather than trusting a fixed step count.",
      ].join("\n"),
    ).toBe(true);

    // Only reached once the run IS terminal: then it must carry a resolved
    // outcome and have left the live phase (R-1.14).
    expect(final.phase).toBe("RUN_RESULTS");
    expect(final.outcome).not.toBeNull();
  });

  it("terminates by death before the first periodic boss — the crossing is not observable here", () => {
    // The negative half of the cadence story, asserted honestly: the fixture
    // drives the run to its terminal state **by driving**, not by assuming that
    // any fixed step count ends it. Review finding S2-F1: this test used to step
    // ONE tick and then assert `RUN_RESULTS` — one tick can never be terminal.
    // Measured terminal on this seed is tick 4480 (see the header), inside the
    // first boss window, so the assertions below hold — and a run that never
    // terminates now fails at the drive loop's end instead of at a fictional tick.
    const h = makeSim({
      content: createFixtureSpec().build(),
      runSeed: RUN_SEED,
      mode: "survival",
      creatureId: "emberling",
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

    // **The drive-to-terminal, added for review finding S2-F1.** One tick can
    // never be terminal, so this test now DRIVES to the terminal state rather
    // than stepping once and asserting. The budget is the first boss window:
    // measured terminal is tick 4480 (header), well inside it, so the loop exits
    // by the terminal test itself. A loop that exits on budget exhaustion has
    // proven the opposite of what this test claims, and the assertion below
    // fails with the tick count it actually reached.
    let ticksDriven = 1;
    while (h.sim.world.run.phase !== "RUN_RESULTS" && ticksDriven < FIRST_BOSS_AT_TICKS) {
      h.step(1, TAPE);
      ticksDriven += 1;
    }

    // **Why the crossing claim is gone rather than moved.** The fixture used to
    // assert `nextSurvivalBossAtS` 180 -> 360 at tick 10800. It cannot: the run
    // is terminal at 4480, `R-14.3`'s run timer freezes with `RUN_RESULTS`, and
    // the mirror therefore sits at **180 for the whole live fixture** — asserting
    // the crossing would mean driving past the terminal state, which no headless
    // fixture may do. The cadence's crossing arithmetic lives in
    // `spawn/survival-cadence`'s own unit coverage; this fixture's honest claim
    // is the pair below: terminal inside the window, mirror still armed.
    expect(
      h.sim.world.run.phase,
      `the Survival run must be terminal because the fixture DROVE it there — measured ` +
        `terminal is tick 4480 on this seed (death 4408 + the 72-tick R-7.8 lockout); ` +
        `still ${h.sim.world.run.phase} after ${ticksDriven} ticks, so the death path regressed`,
    ).toBe("RUN_RESULTS");
    expect(
      h.sim.world.tick,
      `expected termination inside the first boss window (measured 4480 < ${FIRST_BOSS_AT_TICKS})`,
    ).toBeLessThan(FIRST_BOSS_AT_TICKS);
    expect(
      h.sim.world.budget.nextSurvivalBossAtS,
      "the due time moved without the run living that long — the mirror and the run " +
        "timer have desynchronised",
    ).toBe(SURVIVAL_BOSS_PERIOD_S);
    expect(h.sim.world.run.outcome).toBe("lost");
    console.log(
      `[survival-run] zero tape: terminated at tick ${h.sim.world.tick} by death after ` +
        `${ticksDriven} driven ticks (measured 4480 on this seed), first periodic boss due ` +
        `at ${FIRST_BOSS_AT_TICKS} ticks — crossing NOT observable from the fixture`,
    );
  });

  it("R-1.12 — the manual-exit trigger terminates, and yields an R-1.11 payload", () => {
    // The manual-exit half of `R-1.12`'s end condition ("player death OR manual
    // exit"), exercised end to end on the fixture's own content and mode, through
    // the registered system and the real `buildRunResult`. The death half is
    // driven by test 1; this one proves `run.outcome` has a second working writer
    // and that the latch→transition→payload chain answers without a kill — the
    // separation that made the M6-B3 "path exists but cannot fire" finding
    // decidable, and that both earlier worlds made undecidable in opposite
    // directions.
    const h = makeSim({
      content: createFixtureSpec().build(),
      runSeed: RUN_SEED,
      mode: "survival",
      creatureId: "emberling",
      difficulty: "Normal",
    });

    // **Review finding S2-F2.** This step used to land at `FIRST_BOSS_AT_TICKS + 10`
    // (10,810 ticks) and assert the run was still live — that belonged to the old
    // world where nothing could kill the player. On this seed the run is terminal
    // at tick 4480 (header re-measurement), so the assertion here drives to tick
    // 3000 instead: long past `R-1.16`'s window, still 1408 ticks short of the
    // measured death deadline, so the ONLY thing that can end the run from here
    // is the manual-exit trigger — the test's whole point.
    h.step(3000, TAPE);
    expect(h.sim.world.run.phase).toBe("RUN_ACTIVE");
    expect(h.sim.world.run.outcome).toBeNull();

    // The trigger. `R-1.11(c)` — the pause menu's "Exit run", latched and consumed
    // by `RunTerminationSystem@1500` on the next tick.
    endRunManually(h.sim.terminationScratch);
    h.step(1, TAPE);

    // `R-1.14` — the terminal phase, reached through the session FSM.
    expect(h.sim.world.run.phase).toBe("RUN_RESULTS");
    // The world's stored word (`bootstrap.ts:124`'s `"won" | "lost" | null`).
    expect(h.sim.world.run.outcome).toBe("lost");

    // `02` §8.2 — the event, in the catalogue's own vocabulary.
    const ended = h.drainEvents().filter((e) => e.kind === "RunEnded");
    expect(ended).toHaveLength(1);
    expect(ended[0]).toMatchObject({ outcome: "abandoned" });

    // `05` §6 — the payload, with `R-1.11`'s vocabulary and `R-1.13`'s score.
    const result = h.sim.terminationScratch.result as {
      outcome: string;
      mode: string;
      survivalSeconds: number;
      score: number;
    } | null;
    expect(result).not.toBeNull();
    expect(result?.outcome).toBe("abandoned");
    expect(result?.mode).toBe("survival");
    // `05` §6.3 — Survival's outcome is only `failure` or `abandoned`; `R-1.12`
    // gives it no victory. Asserted as a NEGATIVE, which is the rule's shape.
    expect(result?.outcome).not.toBe("victory");
    // Driven 3000 ticks = 50 s, so `R-1.13`'s time term (`SURVIVAL_SCORE_PER_SECOND
    // × runTimeS`, read from its declaration site) is non-zero and the score is a
    // computed number rather than a constant that could accidentally match.
    expect(result?.score).toBeGreaterThan(0);
  });

  it("R-1.12 — Survival cannot end in victory, even if asked (both directions)", () => {
    // The other direction for the same rule, at the level a fixture can hold it:
    // `R-1.12` is a NEGATIVE ("There is no victory state"), so an implementation
    // that let a Survival run report `victory` would pass a test that only
    // asserted "Survival can end". `survivalHasNoVictory` is the rule as a
    // predicate; both directions are asserted so neither constant passes.
    expect(survivalHasNoVictory("failure")).toBe(true);
    expect(survivalHasNoVictory("abandoned")).toBe(true);
    expect(survivalHasNoVictory("victory")).toBe(false);
  });
});
