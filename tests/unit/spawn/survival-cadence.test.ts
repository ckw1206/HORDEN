// `R-1.12`'s Survival cadence — the boss half (`15` §6's serialization note:
// M5's claim on `sim/spawn/**` is **the Survival cadence only**).
//
// **Why this file exists.** `spawn-director.ts` declares
// `nextSurvivalBossAtS` and `bossCycleIndex` (`06` §7.8's shape) but M4's frozen
// director never advanced either: `R-1.12`'s *"a periodic boss spawns every
// `SURVIVAL_BOSS_PERIOD_S`"* and its cycle order were declared state with no
// behaviour behind them. This file is the gate for that behaviour and is written
// against **constants imported from their `content/balance` declaration site**
// (`AGENTS.md` §1) — no value below is re-typed.
//
// **Both directions (`AGENTS.md` §6).** Every claim here is asserted in the
// direction that would falsify it as well as the one that would confirm it: the
// boss is due *at* the period and not due *before* it; the cycle advances *and*
// wraps; Classic is unaffected as well as Survival being affected.
//
// **Vacuity (`AGENTS.md` §4).** Each test below fails if the implementation body
// is deleted, because each asserts a value the implementation is the only source
// of — a tick-derived number, a cycle id, or a scaled stat — rather than merely
// that a call returns without throwing.

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  DIFFICULTY_MAX,
  SURVIVAL_BOSS_CYCLE,
  SURVIVAL_BOSS_PERIOD_S,
  SURVIVAL_ELITE_BUDGET_MULT,
  SURVIVAL_ELITE_PERIOD_S,
  SURVIVAL_ELITE_WINDOW_S,
  type SurvivalBossId,
} from "@/content/balance";
import { SURVIVAL_BOSS_ENRAGE_AFTER_S } from "@/content/bosses";
import { TICKS_PER_SECOND } from "@/core/time";
import type { RunMode } from "@/core/content-enums";
import { difficulty } from "@/sim/spawn";
import {
  createSpawnDirectorState,
  createSurvivalCadenceState,
  survivalBossDue,
  stepSurvivalBossCadence,
  stepSurvivalEliteCadence,
  survivalBossEnrageAfterS,
  survivalBossForCycleIndex,
  type SurvivalCadenceState,
} from "@/sim/spawn";

/** The module under test, read from disk for the duplicate-declaration check. */
const SURVIVAL_CADENCE_SRC = resolve(
  import.meta.dirname,
  "../../../src/sim/spawn/survival-cadence.ts",
);

/** A fresh Survival cadence state, with no registry view (the fallback path). */
function newState(): SurvivalCadenceState {
  return createSurvivalCadenceState();
}

/** Ticks for a whole number of seconds at the fixed `R-16.3` timestep. */
function ticks(seconds: number): number {
  return seconds * TICKS_PER_SECOND;
}

/**
 * Drives the boss cadence one tick at a time for `seconds` of run time, exactly
 * as the fixed-timestep loop would, and returns the run seconds each boss fired
 * at.
 *
 * **Units.** `runTimeS` (`R-1.15`) is in **seconds** and `dtTicks` in **ticks**;
 * this helper is the one place that keeps them consistent, so a test cannot
 * silently compare a tick index against a second.
 */
function driveTicks(
  state: SurvivalCadenceState,
  seconds: number,
  mode: RunMode = "survival",
): number[] {
  const fired: number[] = [];
  for (let tick = 1; tick <= ticks(seconds); tick += 1) {
    const runTimeS = tick / TICKS_PER_SECOND;
    const advance = stepSurvivalBossCadence(state, mode, 1, runTimeS);
    if (advance.spawned) fired.push(runTimeS);
  }
  return fired;
}

describe("R-1.12 Survival boss period", () => {
  it("R-1.12: the first boss is due at SURVIVAL_BOSS_PERIOD_S, and not before", () => {
    // Both directions: the value is the constant, and the interval strictly
    // before it must NOT be due. A `>=` written against the wrong side, or an
    // implementation that fires on tick 1, fails one of the two.
    const state = newState();
    expect(state.nextSurvivalBossAtS).toBe(SURVIVAL_BOSS_PERIOD_S);

    // One tick short of the period: nothing fires and the due time is held.
    const justBeforeS = SURVIVAL_BOSS_PERIOD_S - 1 / TICKS_PER_SECOND;
    expect(survivalBossDue(state, justBeforeS)).toBe(false);
    expect(state.bossesSpawned).toBe(0);
    expect(state.nextSurvivalBossAtS).toBe(SURVIVAL_BOSS_PERIOD_S);

    // Driving the whole interval tick by tick: not due at any tick before the
    // period, then due exactly at it.
    for (let tick = 1; tick < ticks(SURVIVAL_BOSS_PERIOD_S); tick += 1) {
      expect(survivalBossDue(state, tick / TICKS_PER_SECOND)).toBe(false);
    }
    expect(survivalBossDue(state, SURVIVAL_BOSS_PERIOD_S)).toBe(true);

    // And the due time is *consumed* by a step, not merely reported: the
    // predicate above is true again only after another whole period. This half
    // is what fails if `stepSurvivalBossCadence`'s body is deleted.
    const advance = stepSurvivalBossCadence(state, "survival", 1, SURVIVAL_BOSS_PERIOD_S);
    expect(advance.spawned).toBe(true);
    expect(advance.bossId).toBe(SURVIVAL_BOSS_CYCLE[0]);
    expect(survivalBossDue(state, SURVIVAL_BOSS_PERIOD_S + 1)).toBe(false);
    expect(survivalBossDue(state, SURVIVAL_BOSS_PERIOD_S * 2)).toBe(true);
  });

  it("R-1.12: a boss is not due before its period, measured tick by tick", () => {
    // A dedicated falsification of the whole interval: no boss may fire at any
    // tick in `[0, SURVIVAL_BOSS_PERIOD_S)`. An implementation that fired on the
    // first tick, or used the wrong period, fails here rather than in a test
    // that merely reads the seed value.
    const state = newState();
    for (let tick = 0; tick < ticks(SURVIVAL_BOSS_PERIOD_S); tick += 1) {
      const advance = stepSurvivalBossCadence(state, "survival", 1, tick / TICKS_PER_SECOND);
      expect(advance.spawned).toBe(false);
    }
    expect(state.bossesSpawned).toBe(0);
    expect(state.bossCycleIndex).toBe(0);
    expect(state.nextSurvivalBossAtS).toBe(SURVIVAL_BOSS_PERIOD_S);

    // The other direction, in the same test: one tick beyond the period the
    // boss DOES fire. Without this the loop above is satisfied by a step that
    // never fires at all (`AGENTS.md` §6's one-directional probe).
    const atPeriod = stepSurvivalBossCadence(state, "survival", 1, SURVIVAL_BOSS_PERIOD_S);
    expect(atPeriod.spawned).toBe(true);
    expect(atPeriod.bossId).toBe(SURVIVAL_BOSS_CYCLE[0]);
    expect(state.bossesSpawned).toBe(1);
  });

  it("R-1.12: the boss period is SURVIVAL_BOSS_PERIOD_S, read from its declaration site", () => {
    // Pins the value the implementation must be reading. `01` R-1.12 and the
    // balance table both fix 180 s; a re-typed literal in `sim/**` that drifted
    // from L1 would fail here.
    expect(SURVIVAL_BOSS_PERIOD_S).toBe(180);
    expect(newState().nextSurvivalBossAtS).toBe(SURVIVAL_BOSS_PERIOD_S);
  });

  it("R-1.12: two periods produce two bosses, at the right run times", () => {
    const state = newState();
    // Drive tick by tick over two periods, recording the run second each fires.
    // Both directions at once: fires exactly twice, at the period boundaries,
    // and not a third time.
    const fired = driveTicks(state, SURVIVAL_BOSS_PERIOD_S * 2 + 1);

    expect(fired).toEqual([SURVIVAL_BOSS_PERIOD_S, SURVIVAL_BOSS_PERIOD_S * 2]);
    expect(state.bossesSpawned).toBe(2);
    expect(state.nextSurvivalBossAtS).toBe(SURVIVAL_BOSS_PERIOD_S * 3);
  });

  it("R-1.12: a huge single step crosses every period it spans, not just one", () => {
    // The cadence must owe the bosses for the time that actually passed, the
    // same way `stepWaveClock` owes waves for a large `dt`. A single-step
    // implementation would report one boss for six periods of run time.
    const state = newState();
    const sixPeriodsS = SURVIVAL_BOSS_PERIOD_S * 6;
    const advance = stepSurvivalBossCadence(state, "survival", ticks(sixPeriodsS), sixPeriodsS);
    expect(advance.count).toBe(6);
    expect(state.bossesSpawned).toBe(6);
    expect(state.nextSurvivalBossAtS).toBe(SURVIVAL_BOSS_PERIOD_S * 7);
  });
});

describe("R-1.12 Survival boss cycle order", () => {
  it("R-1.12: the first periodic boss is guardian_rootbeast", () => {
    // The rule's order is data (`SURVIVAL_BOSS_CYCLE`); this asserts the cadence
    // actually *spawns* its head first, which the declaration alone cannot show.
    const state = newState();
    const advance = stepSurvivalBossCadence(
      state,
      "survival",
      ticks(SURVIVAL_BOSS_PERIOD_S),
      SURVIVAL_BOSS_PERIOD_S,
    );
    expect(advance.spawned).toBe(true);
    expect(advance.bossId).toBe("guardian_rootbeast");
    expect(advance.bossId).toBe(SURVIVAL_BOSS_CYCLE[0]);
    expect(state.bossCycleIndex).toBe(1);
  });

  it("R-1.12: consecutive periods draw guardian then finalboss — order, not just the first", () => {
    // `§6`'s both-directions requirement for the acceptance criterion: the
    // SECOND boss must be the other id. Asserting only the first would pass for
    // an implementation that always returns index 0.
    const state = newState();
    const drawn: string[] = [];

    for (let tick = 1; tick <= ticks(SURVIVAL_BOSS_PERIOD_S * 3); tick += 1) {
      const advance = stepSurvivalBossCadence(state, "survival", 1, tick / TICKS_PER_SECOND);
      if (advance.spawned) drawn.push(advance.bossId);
    }

    expect(drawn).toEqual(["guardian_rootbeast", "finalboss_rootheart", "guardian_rootbeast"]);
    // Three draws from index 0 leave the index at 3 % 2 = 1 — the cycle wrapped,
    // so the NEXT boss is `finalboss_rootheart` (`SURVIVAL_BOSS_CYCLE[1]`).
    expect(state.bossCycleIndex).toBe(1);
    expect(survivalBossForCycleIndex(state.bossCycleIndex)).toBe(SURVIVAL_BOSS_CYCLE[1]);
  });

  it("R-1.12: the cycle wraps rather than running off the end", () => {
    // Every index resolves; the lookup is total and never `undefined`.
    for (let index = 0; index < 10; index += 1) {
      const id = survivalBossForCycleIndex(index);
      expect(SURVIVAL_BOSS_CYCLE).toContain(id);
    }
    expect(survivalBossForCycleIndex(0)).toBe(SURVIVAL_BOSS_CYCLE[0]);
    expect(survivalBossForCycleIndex(1)).toBe(SURVIVAL_BOSS_CYCLE[1]);
    // 2 wraps to the head, and so does any later index.
    expect(survivalBossForCycleIndex(2)).toBe(SURVIVAL_BOSS_CYCLE[0]);
    expect(survivalBossForCycleIndex(7)).toBe(SURVIVAL_BOSS_CYCLE[1]);
  });

  it("R-1.12: a negative cycle index is clamped to the head, not read out of bounds", () => {
    // Total, like `regionMult`'s negative-region clamp: no legal run produces
    // one, and a clamp keeps the function total without inventing a value.
    expect(survivalBossForCycleIndex(-1)).toBe(SURVIVAL_BOSS_CYCLE[0]);
    expect(survivalBossForCycleIndex(-5)).toBe(SURVIVAL_BOSS_CYCLE[0]);
    // `NaN` cannot slip through the guard into an `undefined` read either.
    expect(survivalBossForCycleIndex(Number.NaN)).toBe(SURVIVAL_BOSS_CYCLE[0]);

    // And a state seeded with a negative index draws a real id rather than
    // `undefined` — the property the clamp exists for.
    const state = createSurvivalCadenceState();
    state.bossCycleIndex = -3;
    const advance = stepSurvivalBossCadence(
      state,
      "survival",
      ticks(SURVIVAL_BOSS_PERIOD_S),
      SURVIVAL_BOSS_PERIOD_S,
    );
    expect(SURVIVAL_BOSS_CYCLE).toContain(advance.bossId);
    expect(advance.bossId).toBe(SURVIVAL_BOSS_CYCLE[0]);
    // And the state advanced by one from the clamped head, which a body that
    // returned the head without advancing cannot reproduce.
    expect(state.bossCycleIndex).toBe(1);
    expect(state.bossesSpawned).toBe(1);
  });
});

describe("R-1.12 Survival boss scaling and enrage", () => {
  it("R-12.11: a Survival boss scales by D(t) at spawn", () => {
    // `R-12.11`: "in Survival, `D(t)` at spawn". `R-11.5`'s time ramp at
    // `t = SURVIVAL_BOSS_PERIOD_S` with the Survival region term fixed at 1.0,
    // level 1, Normal setting. Asserted against `difficulty()` — the `R-11.5`
    // owner — so this cannot drift into a private re-derivation of the formula
    // (`06` §13's recorded defect), and a body that returned run time or a
    // constant would fail the equality.
    const state = newState();
    const advance = stepSurvivalBossCadence(
      state,
      "survival",
      ticks(SURVIVAL_BOSS_PERIOD_S),
      SURVIVAL_BOSS_PERIOD_S,
    );

    expect(advance.spawned).toBe(true);
    expect(advance.spawnedAtS).toBe(SURVIVAL_BOSS_PERIOD_S);
    expect(advance.difficultyScalar).toBe(
      difficulty({
        runTimeS: SURVIVAL_BOSS_PERIOD_S,
        regionIndex: 0,
        playerLevel: 1,
        setting: "normal",
      }),
    );
    // `D` is a ramp, so at 180 s it is strictly above 1 — and far below the
    // `R-18.19` clamp, which is asserted separately.
    expect(advance.difficultyScalar).toBeGreaterThan(1);
  });

  it("R-18.19: a very long Survival run's boss D plateaus at DIFFICULTY_MAX", () => {
    // `R-18.19`: "`D` is clamped at `DIFFICULTY_MAX`, so a very long Survival run
    // plateaus rather than diverging numerically." Drive far past the ramp and
    // assert the ceiling is reached and held — both directions on the clamp.
    const state = newState();
    const farS = SURVIVAL_BOSS_PERIOD_S * 200;
    const advance = stepSurvivalBossCadence(state, "survival", ticks(farS), farS);

    expect(advance.difficultyScalar).toBe(DIFFICULTY_MAX);
    expect(Number.isFinite(advance.difficultyScalar)).toBe(true);
  });

  it("R-1.12: SURVIVAL_BOSS_ENRAGE_AFTER_S is imported, not re-typed", () => {
    // The enrage timer is content's value (`src/content/bosses/constants.ts`).
    // The sim reads it downward; it declares no copy of it.
    expect(survivalBossEnrageAfterS()).toBe(SURVIVAL_BOSS_ENRAGE_AFTER_S);

    // Declared once: `sim/**` must contain no second declaration of any
    // Survival balance constant (`AGENTS.md` §1 — the milestone's repeat defect).
    // Measured by reading the module's own source, so a re-typed literal in a
    // future edit is caught rather than trusted.
    const source = readFileSync(SURVIVAL_CADENCE_SRC, "utf8");
    const declarations = source.match(/export const SURVIVAL_[A-Z_]+\s*=/g) ?? [];
    expect(declarations).toEqual([]);
    // And no bare numeric literal of the rule's own values appears as a constant
    // (the values themselves are pinned to the rulebook in `tests/unit/rule-values.test.ts`).
    expect(source).not.toMatch(new RegExp(`=\\s*${SURVIVAL_BOSS_ENRAGE_AFTER_S}\\b`));
    expect(source).not.toMatch(new RegExp(`=\\s*${SURVIVAL_BOSS_PERIOD_S}\\b`));
  });

  it("R-1.12: bosses award no region Essence", () => {
    // `R-1.12`: "Bosses do not award region Essence." The cadence's advance
    // carries no Essence field at all — the property is structural, so this
    // asserts the shape rather than a runtime zero.
    const state = newState();
    const advance = stepSurvivalBossCadence(
      state,
      "survival",
      ticks(SURVIVAL_BOSS_PERIOD_S),
      SURVIVAL_BOSS_PERIOD_S,
    );
    expect(Object.keys(advance).sort()).toEqual([
      "bossId",
      "count",
      "difficultyScalar",
      "spawned",
      "spawnedAtS",
    ]);
    expect("essence" in advance).toBe(false);

    // And no Essence-like field appears on the cadence state, before or after a
    // run: `R-1.12` gives bosses no region Essence, and a counter here would be
    // a second, competing source of it.
    for (const key of Object.keys(state)) {
      expect(key.toLowerCase()).not.toContain("essence");
    }
    driveTicks(state, SURVIVAL_BOSS_PERIOD_S);
    for (const key of Object.keys(state)) {
      expect(key.toLowerCase()).not.toContain("essence");
    }
  });
});

describe("R-1.12 Survival elite cadence (window opens every period, inbound and outbound)", () => {
  it("R-1.12: the elite window is inactive before the period and active at it", () => {
    // Both directions on the *cadence* entry point (the arithmetic itself is
    // `stepSurvivalEliteWindow`'s and is covered in `spawn-waves.test.ts`).
    const state = newState();

    // **Measured boundary.** 3600 ticks of 1/60 s sum to just *under* 60 s, so
    // the window opens on tick `ticks(SURVIVAL_ELITE_PERIOD_S) + 1` — tick 3601,
    // i.e. 60.0167 s. Asserted by measuring the opener rather than assuming it,
    // because "the period" and "the tick that reaches the period" are different
    // numbers and only the second one is observable.
    const openerTick = ticks(SURVIVAL_ELITE_PERIOD_S) + 1;

    // Inactive at every tick strictly before the opener.
    for (let tick = 1; tick < openerTick; tick += 1) {
      stepSurvivalEliteCadence(state, 1);
      expect(state.eliteWindow.active).toBe(false);
      expect(state.eliteWindowMult).toBe(1.0);
    }

    // The opener tick opens it, at the full window length...
    stepSurvivalEliteCadence(state, 1);
    expect(state.eliteWindow.active).toBe(true);
    expect(state.eliteWindow.remainingS).toBe(SURVIVAL_ELITE_WINDOW_S);
    expect(state.eliteWindowMult).toBe(SURVIVAL_ELITE_BUDGET_MULT);

    // ...and it stays open for the window's full duration of further ticks, so
    // the window is exactly as long as `R-1.12` says rather than a tick short.
    for (let tick = 1; tick < ticks(SURVIVAL_ELITE_WINDOW_S); tick += 1) {
      stepSurvivalEliteCadence(state, 1);
      expect(state.eliteWindow.active).toBe(true);
    }

    // And it closes again, so the window is bounded rather than sticky.
    stepSurvivalEliteCadence(state, 1);
    expect(state.eliteWindow.active).toBe(false);
    expect(state.eliteWindowMult).toBe(1.0);
  });

  it("R-1.12: the elite window applies SURVIVAL_ELITE_BUDGET_MULT while active", () => {
    const state = newState();
    expect(state.eliteWindowMult).toBe(1.0);

    // Drive to the first opening.
    for (let tick = 0; tick <= ticks(SURVIVAL_ELITE_PERIOD_S); tick += 1) {
      stepSurvivalEliteCadence(state, 1);
    }
    expect(state.eliteWindow.active).toBe(true);
    expect(state.eliteWindowMult).toBe(SURVIVAL_ELITE_BUDGET_MULT);
    expect(state.eliteWindowMult).toBe(2.0);
  });

  it("R-1.12: the elite window reopens on the next period", () => {
    // Cadence, not a one-shot: two openings over two periods.
    const state = newState();
    let opens = 0;
    let wasActive = false;
    for (let tick = 0; tick < ticks(SURVIVAL_ELITE_PERIOD_S * 2 + 2); tick += 1) {
      stepSurvivalEliteCadence(state, 1);
      if (!wasActive && state.eliteWindow.active) opens += 1;
      wasActive = state.eliteWindow.active;
    }
    expect(opens).toBe(2);
  });

  it("R-1.12: the cadence state adopts the director's declared boss fields", () => {
    // `06` §7.8's shape already carries `nextSurvivalBossAtS`/`bossCycleIndex`;
    // the cadence state is seeded from them, so the director's declared fields
    // are what the cadence actually runs on rather than a parallel copy.
    const director = createSpawnDirectorState("survival", 0);
    expect(director.nextSurvivalBossAtS).toBe(0);
    expect(director.bossCycleIndex).toBe(0);

    const adopted = createSurvivalCadenceState(director);
    expect(adopted.nextSurvivalBossAtS).toBe(SURVIVAL_BOSS_PERIOD_S);
    expect(adopted.bossCycleIndex).toBe(director.bossCycleIndex);

    // The adopted index is the one the cadence *uses*: seeding at index 1 makes
    // the first boss the second cycle entry, not the head. A constructor that
    // ignored its argument would draw `guardian_rootbeast` here.
    director.bossCycleIndex = 1;
    const fromSecond = createSurvivalCadenceState(director);
    const advance = stepSurvivalBossCadence(
      fromSecond,
      "survival",
      ticks(SURVIVAL_BOSS_PERIOD_S),
      SURVIVAL_BOSS_PERIOD_S,
    );
    expect(advance.bossId).toBe(SURVIVAL_BOSS_CYCLE[1]);
    expect(advance.bossId).toBe("finalboss_rootheart");
  });
});

describe("R-1.12 mode selection: Classic is unaffected", () => {
  it("R-1.12: Classic never spawns a Survival boss and never opens the elite window", () => {
    // Both directions: Survival fires (above), Classic must not. A mode check
    // that was dropped would spawn Survival bosses in a Classic run, which
    // `R-1.12` scopes to `RUN_MODE_SURVIVAL` alone.
    const state = newState();

    for (let tick = 1; tick <= ticks(SURVIVAL_BOSS_PERIOD_S * 2) + 1; tick += 1) {
      const advance = stepSurvivalBossCadence(
        state,
        "classic" as RunMode,
        1,
        tick / TICKS_PER_SECOND,
      );
      expect(advance.spawned).toBe(false);
      stepSurvivalEliteCadence(state, 1, "classic" as RunMode);
      expect(state.eliteWindow.active).toBe(false);
    }

    expect(state.bossesSpawned).toBe(0);
    expect(state.eliteWindowMult).toBe(1.0);
    expect(state.nextSurvivalBossAtS).toBe(SURVIVAL_BOSS_PERIOD_S);

    // The control: the SAME state and time under Survival does fire, so the
    // Classic result above is a mode decision and not a dead assertion.
    const survivalState = newState();
    const fired = driveTicks(survivalState, SURVIVAL_BOSS_PERIOD_S * 2 + 1);
    expect(fired).toHaveLength(2);
  });

  it("R-1.12: a Classic run leaves the cycle index and next-boss field untouched", () => {
    const state = newState();
    const elapsedS = SURVIVAL_BOSS_PERIOD_S * 3;
    const advance = stepSurvivalBossCadence(state, "classic" as RunMode, ticks(elapsedS), elapsedS);
    expect(advance.spawned).toBe(false);
    expect(advance.count).toBe(0);
    expect(state.bossCycleIndex).toBe(0);
    expect(state.bossesSpawned).toBe(0);
    expect(state.nextSurvivalBossAtS).toBe(SURVIVAL_BOSS_PERIOD_S);

    // Control: three periods of Survival at the same run time yields three
    // bosses and advances the index, so "untouched" is a mode effect.
    const s2 = newState();
    const a2 = stepSurvivalBossCadence(s2, "survival", ticks(elapsedS), elapsedS);
    expect(a2.count).toBe(3);
    expect(s2.bossCycleIndex).toBe(3 % SURVIVAL_BOSS_CYCLE.length);
  });
});

describe("R-1.12 termination: there is no victory state", () => {
  it("R-1.12: the cadence exposes no victory or completion flag of any kind", () => {
    // `R-1.12`: "The run ends only on player death or manual exit. There is no
    // victory state." A cadence that grew an `ended`/`victory`/`complete` field
    // would be inventing the state the rule forbids, so the shape is asserted
    // rather than trusted.
    const state = newState();
    const banned = ["victory", "won", "ended", "complete", "completed", "finished", "gameOver"];
    for (const key of Object.keys(state)) {
      for (const word of banned) {
        expect(key.toLowerCase().includes(word.toLowerCase())).toBe(false);
      }
    }

    // And it keeps firing past any plausible "end" — driven tick by tick over
    // six periods, so an implementation that stopped after N bosses is caught.
    const fired = driveTicks(state, SURVIVAL_BOSS_PERIOD_S * 6);
    expect(fired).toHaveLength(6);
    expect(state.bossesSpawned).toBe(6);
  });
});

describe("R-16.3 determinism of the cadence", () => {
  it("R-16.3: two identical tick sequences produce identical state", () => {
    // The cadence is a pure function of the tick count and the run mode. Two
    // runs of the same seed must agree (`AGENTS.md` §4).
    const runOnce = (): SurvivalCadenceState => {
      const state = newState();
      for (let tick = 1; tick <= ticks(SURVIVAL_BOSS_PERIOD_S * 2); tick += 1) {
        stepSurvivalBossCadence(state, "survival", 1, tick / TICKS_PER_SECOND);
        stepSurvivalEliteCadence(state, 1);
      }
      return state;
    };

    const a = runOnce();
    const b = runOnce();
    // Non-vacuity: the runs must have actually produced bosses, or "identical"
    // is satisfied by two runs that did nothing (`AGENTS.md` §4/§6).
    expect(a.bossesSpawned).toBe(2);
    expect(a.bossesSpawned).toBeGreaterThan(0);
    expect(a.bossCycleIndex).toBe(b.bossCycleIndex);
    expect(a.bossesSpawned).toBe(b.bossesSpawned);
    expect(a.nextSurvivalBossAtS).toBe(b.nextSurvivalBossAtS);
    expect(a.eliteWindow.active).toBe(b.eliteWindow.active);
    expect(a.eliteWindow.remainingS).toBe(b.eliteWindow.remainingS);
    expect(a.eliteWindowMult).toBe(b.eliteWindowMult);
  });

  it("R-16.3: the cadence does not depend on being called in one large step", () => {
    // Step-size independence: one 360 s step and 360 one-second steps must
    // produce the same boss count and cycle index. A drifting implementation
    // (one that resets on a threshold rather than a period) diverges here.
    const twoPeriodsS = SURVIVAL_BOSS_PERIOD_S * 2;
    const stepped = newState();
    for (let tick = 1; tick <= ticks(twoPeriodsS); tick += 1) {
      stepSurvivalBossCadence(stepped, "survival", 1, tick / TICKS_PER_SECOND);
    }

    const oneShot = newState();
    stepSurvivalBossCadence(oneShot, "survival", ticks(twoPeriodsS), twoPeriodsS);

    // Non-vacuity first: two bosses were produced, so the equality below is a
    // claim about behaviour rather than about two empty runs.
    expect(stepped.bossesSpawned).toBe(2);
    expect(oneShot.bossesSpawned).toBe(stepped.bossesSpawned);
    expect(oneShot.bossCycleIndex).toBe(stepped.bossCycleIndex);
    expect(oneShot.nextSurvivalBossAtS).toBe(stepped.nextSurvivalBossAtS);
  });
});

// A compile-time guard: `survivalBossForCycleIndex` must return a member of the
// declared cycle union (`content/balance`'s `SurvivalBossId`), so a value drawn
// from the cadence is assignable to the union the content records use. If the
// cycle's type ever widened to `string` this would still compile, so the value
// is also pinned at runtime by the tests above.
const _typeGuard: SurvivalBossId = survivalBossForCycleIndex(0);
void _typeGuard;
