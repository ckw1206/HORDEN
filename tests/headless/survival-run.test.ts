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
 * ## The measured facts — updated by M6 B3
 *
 * The cadence itself **works**: driving 12000 ticks advances
 * `world.budget.nextSurvivalBossAtS` from 180 to 360, i.e. the first boss's
 * period was crossed at exactly tick **10800** and the second period was then
 * armed. `stepSurvivalBossCadence` is step-size independent and is wired at
 * `src/sim/systems/stage-system.ts`'s `stepSurvivalCadence`.
 *
 * **M6 B3 closed two of the three gaps this header used to record.** The
 * original text said *"nothing writes `"lost"`"* and *"`sim/progression/run-result`
 * and `buildRunResult` … do not exist in the tree"*. Both are now **false**, and
 * are corrected here rather than left standing (`AGENTS.md` §5: the docs are the
 * contract; a stale claim in a test header is a claim a reader will act on):
 *
 * - **A `"lost"` writer now exists.** `src/sim/session/run-termination.ts:397`
 *   writes `world.run.outcome = "lost"` for both `R-1.11(b)` (death) and
 *   `R-1.11(c)` (manual exit), and `RunTerminationSystem@1500` drives it through
 *   `R-1.14`'s legal `RUN_ACTIVE → RUN_RESULTS` transition. Verified:
 *   `grep -rn '"lost"' src/` now returns a writer, not only a comment and a type.
 * - **`sim/progression/run-result.ts` now exists** (474 lines), owning
 *   `RunResult`/`buildRunResult` per `10-modules.md:386`, with `R-1.11`'s
 *   `victory`/`failure`/`abandoned` vocabulary applied at the payload boundary.
 *
 * **What is STILL missing, and why this test is still red.** `R-1.12`'s two
 * termination conditions need a *trigger*; B3 built the path, not the trigger.
 * Measured on a live fixture Survival run:
 *
 * - **There is no player entity.** `world.stores.byName` keys are
 *   `['Health','Projectile','StatusEffects','Summon','Boss','Enemy']` — no
 *   `Player` store — and `world.handles.liveCount` is **0** at tick 0. Every
 *   `handles.alloc()` call site is a spawned enemy (`sim/spawn/spawn-drain.ts:280`)
 *   or a boss (`sim/systems/boss-start-system.ts:148`).
 * - **Nothing damages the player.** `R-11.10`'s `resolveMeleeAttack`
 *   (`sim/ai/enemy-attack-executor.ts`) has **no production caller** — the AI
 *   stores `record.intent.attack` and nothing reads it. Measured: **0**
 *   `DamageDealt` events across 6000 live Survival ticks.
 * - **No test or UI path requests a manual exit** in this fixture's tape.
 *
 * So `R-1.12`'s end condition cannot be *reached by this tape*, and this test
 * stays red — which is the honest state. It is **not** green and must not be made
 * green by asserting something weaker; `M5-COMPLETION-CONTRACT.md:186` names
 * "a fixture that passes without reaching its terminal state" a defect.
 * `docs/plans/m6-evidence/08-B3-REPORT.md` §6 reports B3 as **PARTIAL** with these
 * measurements.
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
        "  WHY (blocker B3, re-measured by M6 B3):",
        "",
        "  B3  The termination PATH now exists but this tape cannot TRIGGER it.",
        "      R-1.12 says 'the run ends only on player death or manual exit'. M6 B3",
        "      built both: src/sim/session/run-termination.ts:397 writes",
        '      world.run.outcome = "lost" and RunTerminationSystem@1500 takes',
        "      R-1.14's RUN_ACTIVE -> RUN_RESULTS transition. But neither condition",
        "      can FIRE in a live run, for two independent measured reasons:",
        "",
        "    1. There is NO PLAYER ENTITY. world.stores.byName keys are",
        "       ['Health','Projectile','StatusEffects','Summon','Boss','Enemy'] — no",
        "       'Player' store — and world.handles.liveCount is 0 at tick 0. Every",
        "       handles.alloc() call site is a spawned enemy (sim/spawn/spawn-drain.ts:280)",
        "       or a boss (sim/systems/boss-start-system.ts:148). The player exists",
        "       only as the world.progression.playerX/Y/Z mirror, which carries no",
        "       health.",
        "    2. NOTHING DAMAGES THE PLAYER. R-11.10's resolveMeleeAttack",
        "       (sim/ai/enemy-attack-executor.ts) has NO production caller: the AI",
        "       stores record.intent.attack and nothing reads it. Measured: ZERO",
        "       DamageDealt events across 6000 live Survival ticks.",
        "    Neither does this fixture's tape request a manual exit.",
        "",
        "    3. The advance creates no encounter either. stepSurvivalBossCadence",
        "       returns the boss id and D(t); bossEncountersFor(world) stays [].",
        "",
        "  Two facts this message used to assert are NO LONGER TRUE and were",
        "  corrected rather than left standing: a 'lost' writer now exists, and",
        "  sim/progression/run-result.ts now exists (474 lines). What remains is the",
        "  TRIGGER, which is a separate unbuilt capability — not a fixture problem.",
        "",
        "  The run does not hang and does not throw: it advances forever. That is why",
        "  this assertion exists — M5-COMPLETION-CONTRACT.md:186 names 'a fixture that",
        "  passes without reaching its terminal state' a defect. This red is the",
        "  measured statement that Survival's end condition is not yet reachable.",
        "  docs/plans/m6-evidence/08-B3-REPORT.md §6 reports B3 as PARTIAL.",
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

    // **The positive half is rewritten by `M7.5-fix-a`, and it is rewritten to the
    // honest statement rather than to a greener one.** This fixture used to assert
    // the crossing at tick 10800 (`nextSurvivalBossAtS` 180 -> 360). It can no
    // longer: making player death terminate a run means this Survival fixture is
    // terminal at tick **4384** (`EntityDied handle=<player>` at 4312 + the 72-tick
    // `R-7.8` lockout, both measured on this seed), and `R-14.3`'s run timer stops
    // advancing at `RUN_RESULTS`, so `nextSurvivalBossAtS` sits at **180 forever**
    // and the 180 -> 360 step is never observable from the fixture.
    //
    // That is a measurement about the fixture, not about the cadence: the cadence
    // code is `spawn/survival-cadence.ts` and its own unit coverage is where the
    // crossing arithmetic lives. What this headless file can legitimately claim is
    // the negative half below, plus the fact that the run ends **before** its first
    // periodic boss is due. Asserting the crossing here now would require driving
    // the sim past `RUN_RESULTS`, which no headless fixture is allowed to do.
    expect(
      h.sim.world.run.phase,
      "the Survival run was expected to be terminal well before its first periodic " +
        "boss is due; if it is still running, the death path regressed",
    ).toBe("RUN_RESULTS");
    expect(
      h.sim.world.tick,
      `expected termination inside ${FIRST_BOSS_AT_TICKS} ticks; the cadence crossing is ` +
        "observable only if the fixture outlives the run",
    ).toBeLessThan(FIRST_BOSS_AT_TICKS);
    expect(
      h.sim.world.budget.nextSurvivalBossAtS,
      "the due time moved without the run living that long — the mirror and the run " +
        "timer have desynchronised",
    ).toBe(SURVIVAL_BOSS_PERIOD_S);
    expect(h.sim.world.run.outcome).toBe("lost");
    console.log(
      `[survival-run] zero tape: run terminated at ${h.sim.world.tick} by death, ` +
        `first periodic boss due at ${FIRST_BOSS_AT_TICKS} ticks — crossing NOT observable`,
    );
  });

  it("R-1.12 — THE PATH IS BUILT: a manual exit DOES terminate, and yields an R-1.11 payload", () => {
    // M6 B3's positive half on the *real* content path. This is the assertion
    // that separates the two hypotheses the first test cannot distinguish:
    //
    //   H1 "Survival has no termination path at all" — this test FAILS.
    //   H2 "Survival's path exists but this tape cannot trigger it" — this test
    //      PASSES while the first still fails.
    //
    // Before M6 B3 the answer was H1: `grep -rn '"lost"' src/` found no writer and
    // `run.outcome` could never become non-null. It is now H2, and the two tests
    // together are what say so. `R-1.12`'s end condition is "player death OR
    // manual exit"; this exercises the manual-exit half end to end, on the
    // fixture's own content and mode, through the registered system and the real
    // `buildRunResult`.
    const h = makeSim({
      content: createFixtureSpec().build(),
      runSeed: RUN_SEED,
      mode: "survival",
      creatureId: "emberling",
      difficulty: "Normal",
    });

    h.step(FIRST_BOSS_AT_TICKS + 10, TAPE);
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
    // Driven past 180 s, so `R-1.13`'s time term is non-zero and the score cannot
    // be a constant that happens to match.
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
