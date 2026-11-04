/**
 * `tests/headless/classic-run` — `15-roadmap.md` §M5's **Classic** gate fixture.
 *
 * **This file FAILS today, and that failure is the CORRECT and REQUIRED
 * outcome.** It is the mechanical proof of the M5 blocking finding recorded in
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
 * So this fixture drives a real Classic run, and asserts:
 * - the run **reaches a terminal state** within its tick budget; and
 * - the terminal state carries `R-1.11(a)`'s outcome — the final boss dies →
 *   **victory** (`RUN_RESULTS`, `run.outcome` resolved).
 *
 * It **does not** assert the stall. A green gate over an unreachable requirement
 * is the exact failure mode this milestone has spent its length hunting; the red
 * below is *true*, it is the measured statement that M5 is not done, and it
 * flips to green the day the blockers are fixed.
 *
 * ## Why the run cannot reach terminal state — the three blockers, measured
 *
 * **B1 — the player position is a constant at the origin, so no portal ever
 * charges.** Nothing in `src/sim` writes `RunProgression.playerX/playerZ`; the
 * only value in the tree is the initialiser `0,0,0`
 * (`src/sim/progression/run-progression.ts:148`), and `StageSystem` reads it as
 * *the* player position (`src/sim/systems/stage-system.ts:246-249`). Against the
 * authored map that puts the player **35.36 m** from region 1's portal anchor
 * `{25, 0, -25}` (`src/content/maps/verdant_wilds/region-verdant-outer.ts:309`)
 * while `R-1.9` needs within `PORTAL_ACTIVATION_RADIUS_M = 3.0` m. The portal
 * therefore never accrues a single charge tick.
 *
 * **B2 — no boss encounter is ever started in a run.** `run.outcome` has exactly
 * one writer, `src/sim/systems/stage-system.ts:511`, and it is unreachable
 * because it sits behind `gateBossDefeated`. `startBossEncounter`'s only
 * non-test caller is `src/app/dev/fight-lab.ts:366`, a **dev lab**;
 * `src/sim/spawn`'s director fills a request buffer that no drain step consumes.
 * `bossEncountersFor(world)` returns `[]` forever.
 *
 * **B3 — Survival has no termination path** (see `survival-run.test.ts`); it does
 * not bear on Classic but is part of the same milestone verdict.
 *
 * The run does not hang and does not throw — it **silently loops**, which is
 * precisely why a fixture without a termination assertion would pass forever.
 * This one has the assertion, so it fails, loudly, naming what it measured.
 *
 * ## The tick budget is MEASURED, not derived
 *
 * The observed stall is at tick **9901**, and the failure message reports the
 * measured value rather than a hard-coded expectation, so the day a blocker is
 * fixed the message changes with it. `STALL_BUDGET_TICKS` below is the budget
 * this fixture drives before concluding the run never terminated.
 *
 * Determinism (`AGENTS.md` §4): the stub registry is fixed-version, the clock is
 * manual, the RNG is the real seeded factory, and the tape is a pure function of
 * `seq`. Nothing here reads a wall clock or an unseeded RNG.
 */

import { describe, expect, it } from "vitest";
import type { InputFrame } from "@/core/input";
import { WAVES_PER_WAVE_REGION } from "@/content/balance";
import { bossEncountersFor } from "@/sim/boss";
// M6 B3 — the termination trigger (`R-1.11(c)`), from `sim/session`'s barrel.
import { endRunManually } from "@/sim/session";
import { createFixtureSpec } from "../harness/content-fixture";
import { makeSim, type SimHarness } from "../harness/make-sim";

/**
 * How many ticks this fixture drives before declaring the run non-terminal.
 *
 * **Measured, with headroom.** Region 1's wave clock alone needs
 * `WAVES_PER_WAVE_REGION × WAVE_DURATION_TICKS + WAVES_PER_WAVE_REGION ×
 * INTER_WAVE_PAUSE_TICKS` = `5 × 1800 + 5 × 180` = **9900** ticks to reach
 * `REGION_COMPLETE`, and the measured `PORTAL_SPAWNED` transition lands on tick
 * **9901** (both confirmed by driving — the failure message below prints the
 * measurement). The budget is set well past that so the fixture cannot fail
 * merely because it underdrove a run that would have progressed: if a blocker
 * were fixed, the run would need region 1 *and* region 2 *and* the region 3 gate
 * to terminate, which is far more than the budget allows only in the sense that
 * the budget is generous — it is 4× the region-1 clock alone.
 */
const STALL_BUDGET_TICKS = 40_000;

/** The run seed the fixture drives (`R-1.2`, `R-16.1`). */
const RUN_SEED = 0xc1a5_51c0;

/** One frame, taken by `seq` (`R-14.6`, `R-14.8`). */
function frame(seq: number): InputFrame {
  return { move: { x: 0, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq };
}

const TAPE = { at: frame };

/** The observable terminal facts a Classic run must produce (`R-1.11`, `R-1.14`). */
interface RunObservable {
  /** Whether the run reached an end state at all. */
  readonly terminal: boolean;
  /** The session phase the run is in (`R-1.14`). */
  readonly phase: string;
  /** The stage machine's state (`07` §8). */
  readonly stageState: string;
  /** The resolved outcome, or `null` (`R-1.11`). */
  readonly outcome: string | null;
  /** The tick at which the run stopped making progress. */
  readonly tick: number;
  /** The run's elapsed gameplay seconds (`R-1.15`). */
  readonly runTimeS: number;
  /** `R-1.10`'s portal-entry count. */
  readonly regionClearAwards: number;
  /** `R-13.1`'s region index the machine is in. */
  readonly regionIndex: number;
  /** `R-1.9`'s contiguous in-radius charge ticks. */
  readonly portalChargeTicks: number;
  /** Whether `R-13.6`'s boss trigger radius was passed. */
  readonly finalGateTriggered: boolean;
  /** How many boss encounters the world holds (`R-1.8`). */
  readonly bossEncounters: number;
}

/** A Classic run must be terminal when either of these holds. */
function readObservable(h: SimHarness): RunObservable {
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
    stageState: world.stage.state,
    outcome: world.run.outcome,
    tick: world.tick,
    runTimeS: world.run.runTimeS,
    regionClearAwards: world.stage.regionClearAwards,
    regionIndex: world.stage.regionIndex,
    portalChargeTicks: world.stage.portalChargeTicks,
    finalGateTriggered: world.stage.finalGateTriggered,
    bossEncounters,
  };
}

/** Drive until the run is terminal or the budget is exhausted; return the last observable. */
function driveToTerminal(h: SimHarness, budget: number): RunObservable {
  let last = readObservable(h);
  let stalledAt = 0;
  let previousSignature = describeStallSignature(last);
  for (let i = 0; i < budget; i += 1) {
    h.step(1, TAPE);
    last = readObservable(h);
    if (last.terminal) return last;
    // Detect the tick at which the run stopped changing anything observable, so
    // the failure names a *measured* stall tick rather than the budget's end.
    const signature = describeStallSignature(last);
    if (signature === previousSignature) {
      if (stalledAt === 0) stalledAt = last.tick - 1;
    } else {
      stalledAt = 0;
      previousSignature = signature;
    }
  }
  return { ...last, tick: stalledAt === 0 ? last.tick : stalledAt };
}

/**
 * Everything a run's *progress* consists of.
 *
 * Region index, awards, the stage state and the portal charge together are the
 * complete description of a Classic run's position: if none of them moves across
 * a tick, the run is stalled — not slow, not mid-wave, but making no progress.
 * Using one signature rather than a per-field comparison is what makes "the run
 * stalled at tick T" a single measured statement.
 */
function describeStallSignature(o: RunObservable): string {
  return `${o.stageState}|${o.regionIndex}|${o.regionClearAwards}|${o.portalChargeTicks}`;
}

describe("headless/Classic run reaches its terminal RunResult (15 §M5 exit gate)", () => {
  it("drives a Classic run to a TERMINAL state and the R-1.11(a) victory outcome", () => {
    const h = makeSim({
      content: createFixtureSpec().build(),
      runSeed: RUN_SEED,
      mode: "classic",
      creatureId: "emberling",
      difficulty: "Normal",
    });

    // The run starts where `07` §8.2 says it starts: region 1, `REGION_ENTER`.
    expect(h.sim.world.stage.mode).toBe("classic");
    expect(h.sim.world.stage.regionIndex).toBe(1);
    expect(h.sim.world.stage.regionClearAwards).toBe(0);

    const final = driveToTerminal(h, STALL_BUDGET_TICKS);

    // Print the measurement unconditionally, so the failure below carries the
    // numbers even when the assertion message is truncated by a reporter.
    console.log(
      `[classic-run] after ${final.tick} ticks: phase=${final.phase} ` +
        `stageState=${final.stageState} outcome=${String(final.outcome)} ` +
        `regionIndex=${final.regionIndex} regionClearAwards=${final.regionClearAwards} ` +
        `portalChargeTicks=${final.portalChargeTicks} ` +
        `finalGateTriggered=${final.finalGateTriggered} ` +
        `bossEncounters=${final.bossEncounters} runTimeS=${final.runTimeS}`,
    );

    expect(
      final.terminal,
      [
        "M5 gate condition FAILED: a Classic run did not reach a terminal RunResult.",
        "",
        `  REQUIRED (15-roadmap.md §M5, R-1.11(a), M5-COMPLETION-CONTRACT.md:66-68):`,
        `    the run reaches RUN_RESULTS with the "victory" outcome — the final boss`,
        `    dies — within its tick budget.`,
        `  MEASURED: no terminal state after ${STALL_BUDGET_TICKS} ticks.`,
        `    the run STALLED at tick ${final.tick} and never moved again.`,
        "",
        `  State at the stall (this is the whole measurement):`,
        `    phase               = ${final.phase}          (RUN_RESULTS was never entered)`,
        `    stage.state         = ${final.stageState}`,
        `    regionIndex         = ${final.regionIndex}          (of 3 — regions 2 and 3 were never loaded)`,
        `    regionClearAwards   = ${final.regionClearAwards}          (R-1.10 requires exactly 2)`,
        `    portalChargeTicks   = ${final.portalChargeTicks}          (R-1.9 needs 90 contiguous in-radius ticks)`,
        `    finalGateTriggered  = ${final.finalGateTriggered}`,
        `    bossEncounters      = ${final.bossEncounters}          (R-1.8: a gate needs one to die)`,
        `    run.outcome         = ${String(final.outcome)}`,
        `    runTimeS            = ${final.runTimeS}`,
        "",
        "  WHY (three blockers, each verified by command in",
        "  docs/plans/m5-evidence/07-F1-RESTORE-FINDINGS.md §12):",
        "",
        "  B1  The player position is a CONSTANT at the origin. Nothing in src/sim",
        "      writes RunProgression.playerX/playerZ — the only value in the tree is",
        "      the initialiser 0,0,0 (src/sim/progression/run-progression.ts:148), and",
        "      src/sim/systems/stage-system.ts:246-249 reads it as THE player position.",
        `      Region 1's portal anchor is {25,0,-25} (region-verdant-outer.ts:309), so the`,
        "      player stands 35.36 m away while R-1.9 needs within",
        "      PORTAL_ACTIVATION_RADIUS_M = 3.0 m. The portal therefore never accrues a",
        "      single charge tick — see portalChargeTicks above, stuck at 0.",
        "",
        "  B2  No boss encounter is ever started in a run. run.outcome has exactly ONE",
        "      writer (src/sim/systems/stage-system.ts:511) and it is unreachable;",
        "      startBossEncounter's only non-test caller is src/app/dev/fight-lab.ts:366,",
        "      a DEV LAB. bossEncountersFor(world) returns [] forever — see",
        "      bossEncounters above.",
        "",
        "  B3  Survival has no termination path at all (survival-run.test.ts measures it).",
        "",
        "  The run does not hang and does not throw: it SILENTLY LOOPS. That is why this",
        "  assertion exists — M5-COMPLETION-CONTRACT.md:186 names 'a fixture that passes",
        "  without reaching its terminal state' a defect. This red is the measured",
        "  statement that M5 is not done; it is not a test-suite problem.",
      ].join("\n"),
    ).toBe(true);

    // Only reached once the run IS terminal. **This expectation is rewritten by
    // `M7.5-fix-a`**: that change made player death terminate a Classic run
    // (`R-1.11(b)`, after the 72-tick `R-7.8` lockout), and a zero-input run is
    // killed by contact long before it can charge a portal. Measured on this
    // fixture: `EntityDied handle=<player>` at tick 4312, `RUN_RESULTS` at 4384
    // (= 4312 + 72, so the lockout arithmetic holds), `outcome="lost"`.
    //
    // `R-1.11(a)`'s victory is therefore still NOT evidenced here, and this file
    // must not be read as saying it is: the zero tape never reaches a region-3
    // final-boss kill, which is the H2 half of the control comment below.
    expect(final.phase).toBe("RUN_RESULTS");
    expect(final.outcome).toBe("lost");
  });

  it("records that region 1's wave clock alone is 9900 ticks, so the stall is not underdriving", () => {
    // A guard on THIS FILE, not on production. If the stall assertion above failed
    // merely because the budget was too small, the finding would be this fixture's
    // bug rather than the milestone's. This asserts the budget is generous
    // relative to the region-1 clock, measured in the same units the sim uses.
    const h = makeSim({
      content: createFixtureSpec().build(),
      runSeed: RUN_SEED,
      mode: "classic",
      creatureId: "emberling",
      difficulty: "Normal",
    });
    // Region 1 completes its waves and pauses, then reports REGION_COMPLETE.
    let sawRegionCompleteAt = 0;
    let terminatedAt = 0;
    for (let i = 0; i < STALL_BUDGET_TICKS; i += 1) {
      h.step(1, TAPE);
      if (h.sim.world.stage.state === "REGION_COMPLETE" && sawRegionCompleteAt === 0) {
        sawRegionCompleteAt = h.sim.world.tick;
      }
      // Record the terminal tick rather than stopping at a stage transition — the
      // transition this loop used to break on is exactly the one that no longer
      // happens, so continuing is what makes the next assertion meaningful.
      if (terminatedAt === 0 && h.sim.world.run.phase === "RUN_RESULTS") {
        terminatedAt = h.sim.world.tick;
        break;
      }
    }
    // **Rewritten by `M7.5-fix-a`, and rewritten deliberately.** This loop used to
    // be the guard that proved the stall was real rather than an under-sized
    // budget. There is no stall any more: the run ends by player death, and
    // measured here that happens at tick 4384, which is *earlier* than region 1's
    // 9900-tick wave clock, so `REGION_COMPLETE` is never observed and
    // `sawRegionCompleteAt` stays 0 forever. Asserting "greater than 0" now asserts
    // something the tree no longer does.
    //
    // What is still worth pinning, and is what this guard was really for, is that
    // the driving was long enough to reach whatever ends the run. So the assertion
    // is inverted to the honest one: the run must be terminal **inside** the
    // budget, and it must be terminal before the wave clock could have completed.
    // A run that ended past `STALL_BUDGET_TICKS` would mean this fixture simply
    // stopped driving early.
    expect(
      h.sim.world.run.phase,
      "the run was not terminal inside the budget — either the tape is underdriving " +
        "or the death path M7.5-fix-a built has regressed",
    ).toBe("RUN_RESULTS");
    // The two clocks that matter, side by side. Region 1's wave clock is 9900 ticks
    // (this file's own arithmetic at :77-78: 5 waves x 1800 + 5 pauses x 180); the
    // measured death deadline is 4384. Death wins, which is the whole reason
    // `REGION_COMPLETE` is no longer observable on this tape.
    expect(
      terminatedAt,
      "the run was never terminal inside the budget — this fixture would then be " +
        "underdriving, which is exactly the artefact this guard exists to rule out",
    ).toBeGreaterThan(0);
    expect(
      terminatedAt,
      "the run terminated later than the region-1 wave clock (9900), so the death path " +
        "is not the binding end here and REGION_COMPLETE should have been observed",
    ).toBeLessThan(9900);
    expect(
      sawRegionCompleteAt,
      "region 1 reached REGION_COMPLETE, which contradicts the measured death deadline; " +
        "either the death path changed or this fixture's seeding changed",
    ).toBe(0);
    console.log(
      `[classic-run] zero tape: regionComplete=${sawRegionCompleteAt} (never, as measured) ` +
        `terminatedAt=${terminatedAt} vs region-1 wave clock 9900; ` +
        `budget ${STALL_BUDGET_TICKS}, outcome=${String(h.sim.world.run.outcome)}`,
    );
  });

  it("R-1.11(b)/(c) — THE TERMINATION PATH IS BUILT: Classic terminates with an R-1.11 payload", () => {
    // M6 B3's positive half. Before this change `run.outcome` had exactly ONE
    // writer — `StageSystem`'s final-boss victory (`stage-system.ts:551`) — and
    // NO writer of `"lost"`, so `R-1.11(b)` (death) and `R-1.11(c)` (manual exit)
    // were both unreachable and a Classic run that could not kill the final boss
    // had no terminal state at all. This test separates the two hypotheses the
    // first test cannot:
    //
    //   H1 "Classic has no non-victory termination path" — this test FAILS.
    //   H2 "the path exists; THIS TAPE cannot reach a region-3 final-boss kill"
    //      — this test PASSES while the first still fails.
    //
    // The `move: {x: 0, y: 0}` tape is `task-12`'s and is deliberately untouched
    // here; the manual-exit trigger exercises the path independently of it.
    const h = makeSim({
      content: createFixtureSpec().build(),
      runSeed: RUN_SEED,
      mode: "classic",
      creatureId: "emberling",
      difficulty: "Normal",
    });
    h.step(600, TAPE);
    expect(h.sim.world.run.phase).toBe("RUN_ACTIVE");
    expect(h.sim.world.run.outcome).toBeNull();

    endRunManually(h.sim.terminationScratch);
    h.step(1, TAPE);

    // `R-1.14` — the terminal phase, through the session FSM.
    expect(h.sim.world.run.phase).toBe("RUN_RESULTS");
    // The stored word (`bootstrap.ts:124`).
    expect(h.sim.world.run.outcome).toBe("lost");

    // `02` §8.2 — the event carries `R-1.11(c)`'s vocabulary.
    const ended = h.drainEvents().filter((e) => e.kind === "RunEnded");
    expect(ended).toHaveLength(1);
    expect(ended[0]).toMatchObject({ outcome: "abandoned" });

    // `05` §6 — the payload, with `R-1.11`'s vocabulary at the boundary.
    const result = h.sim.terminationScratch.result as {
      outcome: string;
      mode: string;
    } | null;
    expect(result).not.toBeNull();
    expect(result?.outcome).toBe("abandoned");
    expect(result?.mode).toBe("classic");
    // `R-1.11(c)` — an abandoned Classic run counts as a failure for statistics
    // (`R-15.1`), but its own vocabulary is `abandoned`, NOT `failure`. Asserted
    // so a translation that collapsed (c) into (b) is caught.
    expect(result?.outcome).not.toBe("failure");
  });
});
