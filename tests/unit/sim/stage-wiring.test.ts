/**
 * `tests/unit/sim/stage-wiring` — the wiring acceptance suite.
 *
 * **What this file exists to prove.** `src/sim/stage/**` and `src/sim/session/**`
 * need a caller: `World` must hold a `stage` member and `Sim` a `session` member,
 * or a run could not advance a region. Correct but unreachable modules are
 * `AGENTS.md` §3's "a rule with no check is a rule that will be dropped
 * silently", with the check present and the *caller* absent. This suite is the
 * caller's evidence, and every one of its
 * tests must fail when the corresponding implementation body is deleted (§4).
 *
 * Each `describe` names the ruling or acceptance criterion it holds, so a
 * failure points at the decision it violates rather than at a line.
 */

import { dropBossLoot } from "@/sim/loot";
import { createOrb } from "@/sim/progression/xp-orb";
import { placePortal } from "@/sim/stage/portal";
import { requireRegion } from "@/content/maps";
import { describe, expect, it } from "vitest";
import { makeSim, type SimHarness } from "../../harness/make-sim";
import { createFixtureSpec } from "../../harness/content-fixture";
import { runTimerAdvances, type SystemId } from "@/sim/systems/system-def";
import { REGISTRY, maskIncludes } from "@/sim/systems/registry";
import { RunTimer } from "@/sim/systems/run-timer";
import { StageSystem } from "@/sim/systems/stage-system";
import type { SessionPhase } from "@/sim/session";
// The victory write lives in `stepFinalRegion`, so the refusal
// test needs one scripted DEAD final-boss encounter, started through the
// production `startBossEncounter` — never a store literal.
import { startBossEncounter } from "@/sim/boss";
import { BOSS_DEFS } from "@/content/bosses";
import { NULL_HANDLE } from "@/core/ecs";
import { setInvulnerable } from "@/sim/combat";
import { healthStoreFor } from "@/sim/systems/health-system";
import { playerHandleOf } from "@/sim/player";

/**
 * The phases `01-core-rules.md` R-14.3's matrix columns name, in the table's own
 * order. `BOOTSTRAP` is deliberately **not** here: R-14.3 gives it no column, so
 * no mask may include it — asserted below rather than assumed.
 */
const MATRIX_PHASES: readonly SessionPhase[] = [
  "BOOTSTRAP",
  "RUN_ACTIVE",
  "LEVEL_UP",
  "PAUSED",
  "REGION_TRANSITION",
  "BOSS_INTRO",
  "RUN_RESULTS",
];

/** A deterministic classic run over the fixture content. */
function classic() {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: 0x5eed0001,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty: "Normal",
    answerLevelUps: true,
  });
}

/** A deterministic survival run over the fixture content. */
function survival() {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: 0x5eed0001,
    mode: "survival",
    creatureId: "fix_creature",
    difficulty: "Normal",
    answerLevelUps: true,
  });
}

/**
 * Script the fixture condition the stage-machine windows below need (see
 * `survival-run.test.ts`'s header for the measurement). The
 * melee path reaches the player entity in any zero-tape run, and the run turns terminal at
 * the death deadline — `R-7.8`'s lockout plus the observation tick. From that
 * tick `R-14.3`'s mask freezes `StageSystem`, and this file's windows that
 * live past the deadline (region 1's wave clock alone is 9900 ticks; the
 * Survival cadence's first crossing 10801) stop advancing. The stage machine,
 * not the death path, is these fixtures' subject: the fixture scripts `R-7.5`
 * invulnerability through the production setter — one deterministic integer
 * store write, seed-pinned, no clock — so the run stays `RUN_ACTIVE` across
 * the window under test. Death itself is owned by `survival-run.test.ts` and
 * `classic-death-driving.test.ts`; nothing in those fixtures depends on this
 * script, so keeping these fixtures alive cannot hide it.
 */
function keepStageWindowAlive(h: SimHarness): void {
  const player = playerHandleOf(h.sim.world);
  if (player !== undefined) setInvulnerable(healthStoreFor(h.sim.world).recordFor(player), 1e12);
}

describe("acceptance 1 — a headless run ACTUALLY advances stage state, observable from the world", () => {
  it("a classic run walks region 1's five waves and opens the portal", () => {
    // The core falsifier. A run that never advances the machine
    // leaves it at `REGION_ENTER` forever and this fails on the first assertion.
    const h = classic();
    keepStageWindowAlive(h);
    const stage = h.sim.world.stage;

    // `07` §8's opening state for a classic run: region 1, no wave yet. Asserted
    // rather than assumed, so a machine that started mid-flow would be caught.
    expect(stage.state).toBe("REGION_ENTER");
    expect(stage.regionIndex).toBe(1);
    expect(stage.waveIndex).toBe(0);

    h.step(1);
    // One live tick drives `REGION_ENTER` -> `WAVE_ACTIVE` (`07` §8.1).
    expect(stage.state).toBe("WAVE_ACTIVE");
    expect(stage.waveIndex).toBe(1);

    // Walk out region 1's five waves. `WAVES_PER_WAVE_REGION` waves with an
    // inter-wave pause between them, so the tick budget is the machine's own
    // constants rather than a magic number: stop when the wave counter has
    // reached five AND the machine has left `WAVE_ACTIVE`.
    let guard = 0;
    while (!(stage.waveIndex >= 5 && stage.state !== "WAVE_ACTIVE")) {
      h.step(1);
      guard += 1;
      if (guard > 40_000) throw new Error("region 1 never completed five waves");
    }
    // Five waves ran, and the machine reached the `R-1.10` region-clear beat.
    expect(stage.waveIndex).toBe(5);
    expect(stage.regionIndex).toBe(1);

    // Continue until the portal is live: `R-1.9`'s spawn follows
    // `REGION_COMPLETE` in a region whose kind bears a portal.
    guard = 0;
    while (!stage.portalLive) {
      h.step(1);
      guard += 1;
      if (guard > 40_000) throw new Error("the region-1 portal never spawned");
    }
    // The portal is live and uncharged; the machine is in `PORTAL_SPAWNED`.
    expect(stage.portalLive).toBe(true);
    expect(stage.portalChargeTicks).toBe(0);
    expect(stage.state).toBe("PORTAL_SPAWNED");
    // Region 1 is still region 1 — the portal has not been consumed yet, so this
    // is not a machine that skipped straight to the next region.
    expect(stage.regionIndex).toBe(1);
  });

  it("the run's own `regionIndex` owner is the stage machine, and the run state has no copy", () => {
    // Adjudication 2.2's second half. `RunState` carried a `regionIndex` that
    // duplicated `StageFsm.regionIndex`; two fields holding one number is the
    // defect `AGENTS.md` §1 names. The duplicate is deleted, so the machine is
    // the single owner and there is no second value to drift.
    const h = classic();
    expect("regionIndex" in h.sim.world.run).toBe(false);
    expect(h.sim.world.stage.regionIndex).toBe(1);
  });
});

describe("acceptance 2 — R-14.3 phase masks, table-driven over every phase, ASSERTING THE NON-TICKING SET", () => {
  /**
   * R-14.3's matrix, transcribed from `01-core-rules.md`'s rows for the two
   * systems — the `tick` verdict per phase, for **every** phase including
   * `BOOTSTRAP`.
   *
   * The non-ticking cells are the point. A mask that named every phase would
   * satisfy a test that only checked where a system *does* tick; the frozen set
   * is what makes the mask a rule rather than a formality.
   */
  const R_14_3: Readonly<Record<string, Readonly<Record<string, boolean>>>> = {
    RunTimer: {
      BOOTSTRAP: false, // R-14.3 gives BOOTSTRAP no column, so no mask may include it.
      RUN_ACTIVE: true,
      LEVEL_UP: false,
      PAUSED: false,
      REGION_TRANSITION: false,
      BOSS_INTRO: true,
      RUN_RESULTS: false,
    },
    StageSystem: {
      BOOTSTRAP: false,
      RUN_ACTIVE: true,
      LEVEL_UP: false,
      PAUSED: false,
      REGION_TRANSITION: true,
      BOSS_INTRO: true,
      RUN_RESULTS: false,
    },
  };

  // Drive the whole table, one row per system, one assertion per phase. A
  // regressed mask fails on the specific phase and system.
  for (const [systemId, expected] of Object.entries(R_14_3)) {
    for (const phase of MATRIX_PHASES) {
      const want = expected[phase];
      if (want === undefined) throw new Error(`${systemId} has no expectation for ${phase}`);
      it(`${systemId} ${want ? "ticks" : "is FROZEN"} in ${phase}`, () => {
        // `maskIncludes` is the scheduler's own predicate, so this asserts what
        // the tick loop will actually do, not a re-derivation of the bit maths.
        expect(maskIncludesFor(systemId, phase)).toBe(want);
      });
    }
  }

  it("neither mask includes BOOTSTRAP (R-14.3 gives it no column)", () => {
    for (const systemId of ["RunTimer", "StageSystem"]) {
      expect(maskIncludesFor(systemId, "BOOTSTRAP"), `${systemId} must not tick in BOOTSTRAP`).toBe(
        false,
      );
    }
  });

  it("the frozen sets are non-empty, so a mask naming every phase cannot pass", () => {
    // The anti-vacuity control for the table above: if both masks were the full
    // set, every "is FROZEN" row would fail — but this asserts the property
    // directly, so a future edit that widened a mask to all phases fails here
    // with a message naming the reason.
    for (const systemId of ["RunTimer", "StageSystem"]) {
      const frozen = MATRIX_PHASES.filter((p) => !maskIncludesFor(systemId, p));
      expect(frozen.length, `${systemId} must be frozen in at least one phase`).toBeGreaterThan(0);
    }
  });
});

describe("acceptance 3 — BOTH directions: each system ticks where it must and NOT where it must not", () => {
  it("RunTimer advances in RUN_ACTIVE and BOSS_INTRO, and NOT in REGION_TRANSITION", () => {
    // The `R-1.15` predicate, in both directions. `runTimerAdvances` is the
    // function `RunTimer`'s body calls, so this is the same decision the system
    // makes — asserted at the decision point and again through the system below.
    expect(runTimerAdvances("RUN_ACTIVE")).toBe(true);
    expect(runTimerAdvances("BOSS_INTRO")).toBe(true);

    expect(runTimerAdvances("REGION_TRANSITION")).toBe(false);
    expect(runTimerAdvances("LEVEL_UP")).toBe(false);
    expect(runTimerAdvances("PAUSED")).toBe(false);
    expect(runTimerAdvances("RUN_RESULTS")).toBe(false);
  });

  it("the registered RunTimer is the tick's runTimeS writer, in RUN_ACTIVE", () => {
    const h = classic();
    const before = h.sim.world.run.runTimeS;
    h.step(1);
    // One tick advanced the clock by exactly one tick's worth of seconds.
    expect(h.sim.world.run.runTimeS).toBeGreaterThan(before);
    expect(h.sim.world.run.runTimeS).toBeCloseTo(1 / 60, 12);
  });

  it("RunTimer does NOT advance runTimeS in REGION_TRANSITION or PAUSED", () => {
    const h = classic();
    h.step(1);
    const frozen = h.sim.world.run.runTimeS;

    // Drive the world's phase directly to a frozen phase and tick. `RunTimer`
    // must not move the clock; this is the direction a mask-only test cannot
    // reach, because it exercises the system's own guard rather than its mask.
    h.sim.world.run.phase = "PAUSED";
    h.step(5);
    expect(h.sim.world.run.runTimeS).toBe(frozen);

    h.sim.world.run.phase = "REGION_TRANSITION";
    h.step(5);
    expect(h.sim.world.run.runTimeS).toBe(frozen);

    // And it resumes, so the guard is a gate rather than a one-way latch.
    h.sim.world.run.phase = "RUN_ACTIVE";
    h.step(5);
    expect(h.sim.world.run.runTimeS).toBeGreaterThan(frozen);
  });

  it("StageSystem ticks in RUN_ACTIVE, BOSS_INTRO and REGION_TRANSITION", () => {
    for (const phase of ["RUN_ACTIVE", "BOSS_INTRO", "REGION_TRANSITION"] as const) {
      const def = REGISTRY.defs.find((d) => d.id === "StageSystem");
      expect(def, "StageSystem must be registered").toBeDefined();
      expect(maskIncludesFor("StageSystem", phase), `StageSystem must tick in ${phase}`).toBe(true);
    }
  });

  it("StageSystem is FROZEN in LEVEL_UP, PAUSED and RUN_RESULTS", () => {
    for (const phase of ["LEVEL_UP", "PAUSED", "RUN_RESULTS"] as const) {
      expect(maskIncludesFor("StageSystem", phase), `StageSystem must NOT tick in ${phase}`).toBe(
        false,
      );
    }
  });
});

describe("adjudication 2.1 — order keys place each system in its rank, and the registry stays a total ascending order", () => {
  it("RunTimer sits below the lowest gameplay key (rank 2, order 50)", () => {
    // Rank 2 in `02` §5.3 means strictly before every gameplay row, and
    // `EnemyAISystem` holds the lowest of those at 200. Below it is the whole
    // requirement; 50 is a multiple of ORDER_GAP/2 that collides with nothing.
    expect(RunTimer.order).toBeLessThan(200);
    expect(RunTimer.order).toBeGreaterThan(0);
  });

  it("StageSystem sits strictly between BossSystem and RewardSystem (rank 15, order 1350)", () => {
    // The window is the requirement: after `BossSystem` so the machine reads this
    // tick's boss death, before the reward row so the reward step reads the stage
    // state the machine just moved. 1300 < order < 1400.
    const boss = REGISTRY.defs.find((d) => d.id === "BossSystem");
    const reward = REGISTRY.defs.find((d) => d.id === "RewardSystem");
    expect(boss, "BossSystem must be registered").toBeDefined();
    expect(reward, "RewardSystem must be registered").toBeDefined();

    expect(StageSystem.order).toBeGreaterThan(boss!.order);
    expect(StageSystem.order).toBeLessThan(reward!.order);
    // The ruled integer, pinned so a later edit that still satisfies the
    // window but moves the documented key fails loudly (the doc records 1350).
    expect(StageSystem.order).toBe(1350);
    expect(RunTimer.order).toBe(50);
  });

  it("the registered order is strictly ascending and collision-free with both rows inserted", () => {
    const orders = REGISTRY.defs.map((d) => d.order);
    const ascending = orders.every((o, i) => i === 0 || o > (orders[i - 1] ?? o));
    expect(ascending, `orders must strictly ascend: ${orders.join(", ")}`).toBe(true);
    expect(new Set(orders).size).toBe(orders.length);
    // Both new rows are present exactly once — an append that replaced an entry
    // would keep the order ascending while dropping a system.
    expect(REGISTRY.defs.filter((d) => d.id === "RunTimer")).toHaveLength(1);
    expect(REGISTRY.defs.filter((d) => d.id === "StageSystem")).toHaveLength(1);
  });
});

/**
 * Strip `//` line comments and `/* ... *\/` block comments from a source file.
 *
 * The scans below assert that a piece of CODE is absent. An implementation that
 * *documents* the deleted line in a comment — which is what the implementation does,
 * so that the next reader knows why the line is gone — would otherwise be
 * reported as still containing it. Stripping first makes the scan assert the
 * property it claims to assert.
 */
function stripComments(source: string): string {
  // A character scan rather than a regex chain. The regex version was WRONG and
  // silently so: the block pattern `\/\*[\s\S]*?\*\/` is non-greedy but
  // unanchored, so a file whose doc comment is NOT followed by another block
  // comment had its entire remainder swallowed on the first match — the re-export
  // line it then failed to find was present in the file the whole time. A scan
  // tracks string and comment state explicitly and cannot over-consume.
  let out = "";
  let i = 0;
  while (i < source.length) {
    const two = source.slice(i, i + 2);
    if (two === "//") {
      while (i < source.length && source[i] !== "\n") i += 1;
      continue;
    }
    if (two === "/*") {
      i += 2;
      while (i < source.length && source.slice(i, i + 2) !== "*/") i += 1;
      i += 2;
      continue;
    }
    // Keep string and template literals intact so a `//` inside one is not
    // mistaken for a comment.
    const ch = source[i];
    if (ch === '"' || ch === "'" || ch === "`") {
      out += ch;
      i += 1;
      while (i < source.length && source[i] !== ch) {
        if (source[i] === "\\") {
          out += source[i] ?? "";
          i += 1;
        }
        out += source[i] ?? "";
        i += 1;
      }
      out += source[i] ?? "";
      i += 1;
      continue;
    }
    out += ch ?? "";
    i += 1;
  }
  return out;
}

/**
 * The scheduler's predicate for a registered system id and phase, read from the
 * **registry** rather than from the imported descriptor — so this checks the mask
 * the tick loop will consult, which is the only one that matters.
 *
 * The predicate is `maskIncludes`, which is literally the body of
 * `SystemRegistry.run`'s loop; calling anything else here would test a
 * re-derivation instead of the scheduler.
 */
function maskIncludesFor(systemId: string, phase: SessionPhase): boolean {
  const def = REGISTRY.defs.find((d) => d.id === (systemId as SystemId));
  if (def === undefined) throw new Error(`${systemId} is not registered`);
  return maskIncludes(def.phaseMask, phase);
}

describe("adjudication 2.3 — `run.phase` has one writer, and it is the R-1.14 seam", () => {
  it("no module outside the session seam assigns `run.phase` directly", async () => {
    // A bare assignment in `src/` would make the FSM's transition table
    // advisory. This reads the sources and asserts the assignment is gone — an
    // invariant a behavioural test cannot hold, because a direct write and a seam
    // write are indistinguishable from the outside when the edge is legal.
    const { readFileSync, readdirSync, statSync } = await import("node:fs");
    const { join } = await import("node:path");

    const offenders: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) {
          walk(full);
          continue;
        }
        if (!full.endsWith(".ts")) continue;
        // The session module is the seam: it is allowed to hold the setter, and
        // `bootstrap` wires the setter into it.
        if (full.includes("/sim/session/")) continue;
        if (full.includes("/sim/bootstrap.ts")) continue;
        const source = stripComments(readFileSync(full, "utf8"));
        if (/world\.run\.phase\s*=[^=]/.test(source)) offenders.push(full);
      }
    };
    walk(join(process.cwd(), "src"));
    expect(
      offenders,
      `these modules assign world.run.phase directly, bypassing the R-1.14 seam: ${offenders.join(", ")}`,
    ).toEqual([]);
  });

  it("the level-up FSM's phase moves reach the world through the seam, and an illegal move is refused", () => {
    // The behavioural half. A level-up drives `RUN_ACTIVE` -> `LEVEL_UP` through
    // `sim.session`; that edge is in R-1.14's table, so it is *performed*. Then
    // the seam refuses an edge the table does not list, proving the write is
    // checked rather than merely routed.
    const h = classic();
    h.step(1);
    expect(h.sim.world.run.phase).toBe("RUN_ACTIVE");

    // The seam is bound to the live world: writing through it moves the world.
    h.sim.session.transition("LEVEL_UP");
    expect(h.sim.world.run.phase).toBe("LEVEL_UP");
    // The level-up `R-9.8` gate is exactly this phase, so the move is the one
    // the level-up FSM asks for.
    h.sim.session.transition("RUN_ACTIVE");
    expect(h.sim.world.run.phase).toBe("RUN_ACTIVE");

    // The other direction: an edge outside the table is refused and the world is
    // not moved. `RUN_ACTIVE -> RUN_RESULTS` is not a legal transition.
    expect(() => h.sim.session.transition("RUN_RESULTS")).toThrow();
    expect(h.sim.world.run.phase).toBe("RUN_ACTIVE");
  });
});

describe("adjudication 2.4 — the inline advance is deleted and RunTimer is the registered writer", () => {
  it("`sim/step` no longer advances runTimeS itself", async () => {
    // Read the source, because the observable is identical either way when the
    // phase is `RUN_ACTIVE` — which is exactly why this needs its own check.
    const { readFileSync } = await import("node:fs");
    const source = stripComments(readFileSync("src/sim/step.ts", "utf8"));
    expect(source).not.toMatch(/runTimeS\s*\+=/);
    // And the predicate is still re-exported from its historical public path, so
    // existing consumers were not broken by moving its caller.
    expect(source).toMatch(/export\s*\{\s*runTimerAdvances\s*\}/);
  });

  it("RunTimer is registered and is the descriptor the scheduler holds", () => {
    const def = REGISTRY.defs.find((d) => d.id === "RunTimer");
    expect(def, "RunTimer must be registered").toBeDefined();
    // The registry holds this descriptor, not a copy of it.
    expect(def).toBe(RunTimer);
  });

  it("nothing else in `src/` advances runTimeS", async () => {
    const { readFileSync, readdirSync, statSync } = await import("node:fs");
    const { join } = await import("node:path");
    const offenders: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) {
          walk(full);
          continue;
        }
        if (!full.endsWith(".ts")) continue;
        if (full.endsWith("/systems/run-timer.ts")) continue;
        const source = stripComments(readFileSync(full, "utf8"));
        if (/world\.run\.runTimeS\s*(\+=|=)/.test(source)) offenders.push(full);
      }
    };
    walk(join(process.cwd(), "src"));
    expect(offenders, `runTimeS has more than one writer: ${offenders.join(", ")}`).toEqual([]);
  });
});

describe("adjudication 2.5 — the Survival BOSS cadence is wired, and the ELITE cadence is advanced exactly once", () => {
  it("a survival run holds WAVE_ACTIVE on its single arena and never enters the region machine", () => {
    // `R-1.12`: Survival has no victory and no region progression. `07` §8.1
    // starts it *in* `WAVE_ACTIVE` — the honest description of an endless arena
    // already running — and `stepStageClock` returns 0 immediately for survival
    // (`stage-fsm.ts`), so the wave clock is deliberately not driven. Asserting
    // the absence is the point: a StageSystem that ran the classic wave clock in
    // survival would advance `waveIndex` here and fail.
    const h = survival();
    const stage = h.sim.world.stage;
    expect(stage.mode).toBe("survival");
    expect(stage.state).toBe("WAVE_ACTIVE");
    // Survival holds a single arena: no region index, and no wave progression.
    expect(stage.regionIndex).toBe(0);

    h.step(600);
    // Ten seconds of ticks and the machine has not left its arena or advanced a
    // wave — the `R-1.12` shape, not a stalled classic run.
    expect(stage.state).toBe("WAVE_ACTIVE");
    expect(stage.waveIndex).toBe(0);
    expect(stage.waveElapsedTicks).toBe(0);
    expect(stage.portalLive).toBe(false);
    expect(["REGION_ENTER", "WAVE_ACTIVE"]).toContain(stage.state);
  });

  it("the survival BOSS cadence actually advances, on the hashed director state, while the run is live", () => {
    // Adjudication 2.5's boss half, and **the assertion a mutation proved was
    // missing**: deleting the `stepSurvivalBossCadence` call entirely left every
    // test in this suite green, because the version of this test that existed
    // then only read `runTimeS` — which `RunTimer` advances with or without the
    // cadence. That test could not distinguish "the cadence is wired" from "the
    // cadence is dead", so its agreement with expectation was worth nothing
    // (`AGENTS.md` §6: pick an expected value that cannot coincide with the buggy
    // one).
    //
    // The cadence's real observable is the director's hashed boss-cycle state:
    // `nextSurvivalBossAtS` (run seconds at which the next boss is due) and
    // `bossCycleIndex` (position in `SURVIVAL_BOSS_CYCLE`). R-1.12 sets the period
    // at `SURVIVAL_BOSS_PERIOD_S = 180` s and the cycle at two bosses, so the
    // expectations below are the rule's own arithmetic.
    const h = survival();
    keepStageWindowAlive(h);
    const budget = h.sim.world.budget;

    // One tick: the `R-1.12` cadence is seeded and mirrored onto the director
    // state. `SURVIVAL_BOSS_PERIOD_S = 180`, so the first boss is due at 180 s and
    // no cycle has been consumed. Before the mirror was made unconditional this
    // read `0` — the stale observable the surviving mutation exposed.
    h.step(1);
    expect(budget.nextSurvivalBossAtS).toBe(180);
    expect(budget.bossCycleIndex).toBe(0);

    // Cross the first period boundary. `runTimeS` is integer seconds here (the
    // timer advances in whole ticks), so this is unambiguously past 180 s.
    h.step(181 * 60);
    // The cadence fired: the next boss is now due a full period later, and the
    // cycle index moved to the second boss of the pair. Both are what
    // `stepSurvivalBossCadence` writes and nothing else in the tick writes, so a
    // deleted call leaves these at 180 and 0 and this fails.
    expect(budget.nextSurvivalBossAtS).toBe(360);
    expect(budget.bossCycleIndex).toBe(1);

    // Cross the second period: the cycle wraps (`index % 2`), which pins that the
    // advance is a modulo over the declared cycle rather than an unbounded
    // counter — a cadence that never wrapped would read 2 here.
    h.step(180 * 60);
    expect(budget.nextSurvivalBossAtS).toBe(540);
    expect(budget.bossCycleIndex).toBe(0);
  });

  it("the survival cadence is NOT advanced once the phase freezes the system (R-14.3, both directions)", () => {
    const h = survival();
    keepStageWindowAlive(h);
    // Past the first periodic boss's R-12.9 intro, whose only exit is RUN_ACTIVE.
    h.step(184 * 60);
    const nextAt = h.sim.world.budget.nextSurvivalBossAtS;
    const cycle = h.sim.world.budget.bossCycleIndex;
    const runTimeS = h.sim.world.run.runTimeS;
    expect(nextAt).toBe(360);

    // PAUSED is not in StageSystem's mask, so neither the clock nor the cadence
    // can move — the frozen direction.
    h.sim.session.transition("PAUSED");
    h.step(400 * 60);
    expect(h.sim.world.run.runTimeS).toBe(runTimeS);
    expect(h.sim.world.budget.nextSurvivalBossAtS).toBe(nextAt);
    expect(h.sim.world.budget.bossCycleIndex).toBe(cycle);

    // And it resumes, so the freeze is a gate rather than a one-way stop. One
    // more period (`SURVIVAL_BOSS_PERIOD_S`) elapses, which crosses exactly the
    // next boundary: the next-boss second moves from 360 to 540 and the cycle
    // index wraps back to 0. The next-boss second is asserted exactly, because
    // the modulo makes the index alone a weak signal. The window is one period,
    // not more: a simulated survival run costs more per tick the longer it runs,
    // so a longer window only added time, not evidence.
    h.sim.session.transition("RUN_ACTIVE");
    h.step(181 * 60);
    expect(h.sim.world.run.runTimeS).toBeGreaterThan(runTimeS);
    expect(h.sim.world.budget.nextSurvivalBossAtS).toBe(540);
    expect(h.sim.world.budget.bossCycleIndex).toBe(0);
  });

  it("`stepSurvivalEliteCadence` has NO caller in `src/` (the elite path is the director's)", async () => {
    // The falsifier for the double-count. The director advances the elite window
    // in its own body (`spawn-director.ts`'s survival branch), so a second
    // caller anywhere in `src/` is the defect — and this is checkable statically
    // in a way a value comparison is not, because the two advances may coincide
    // on the ticks a test happens to sample.
    const { readFileSync, readdirSync, statSync } = await import("node:fs");
    const { join } = await import("node:path");
    const callers: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) {
          walk(full);
          continue;
        }
        if (!full.endsWith(".ts")) continue;
        // Its declaration site and its own barrel are not call sites.
        if (full.endsWith("/spawn/survival-cadence.ts")) continue;
        if (full.endsWith("/spawn/index.ts")) continue;
        const source = readFileSync(full, "utf8");
        if (/stepSurvivalEliteCadence\s*\(/.test(source)) callers.push(full);
      }
    };
    walk(join(process.cwd(), "src"));
    expect(
      callers,
      `stepSurvivalEliteCadence must have no caller (the director advances the elite window): ${callers.join(", ")}`,
    ).toEqual([]);
  });
});

describe("adjudication 2.7 — StageSystem is the caller that completes the stage machine", () => {
  it("`stepStageClock` alone does NOT reach the gate/portal/transition states — the system does", async () => {
    // The claim being pinned: the stage clock's own stepper deliberately stops at
    // wave progression, and `GATE_ENCOUNTER`/`PORTAL_*`/`REGION_TRANSITION`/
    // `FINAL_REGION` have no driver inside `sim/stage`. If that ever changes,
    // `StageSystem` would be a second driver and this fails — so the assertion is
    // about *who* is responsible, not merely about what happens.
    const stage = await import("@/sim/stage");
    const fsm = stage.createStageFsm("classic", "region_verdant_outer");
    // Drive a very long clock without the system: the machine must not reach a
    // portal state, because the clock does not drive it.
    for (let i = 0; i < 200_000; i += 1) stage.stepStageClock(fsm, 1);
    expect(fsm.portalLive).toBe(false);
    expect(["REGION_ENTER", "WAVE_ACTIVE", "WAVE_COMPLETE", "REGION_COMPLETE"]).toContain(
      fsm.state,
    );
  });

  it("StageSystem IS registered and reaches the portal state on a live run", () => {
    // The positive half of the pair above: the system, running in the registry,
    // does reach the state the clock alone cannot.
    const h = classic();
    keepStageWindowAlive(h);
    let guard = 0;
    while (!h.sim.world.stage.portalLive) {
      h.step(1);
      guard += 1;
      if (guard > 40_000) throw new Error("StageSystem never opened the portal");
    }
    expect(h.sim.world.stage.portalLive).toBe(true);
    expect(h.sim.world.stage.state).toBe("PORTAL_SPAWNED");
  });
});

describe("fix 5 (S1-F1) — the R-1.11(a) victory is offered, not forced", () => {
  it("a REFUSED R-1.16 transition leaves outcome, stage state and phase untouched — then the offer succeeds", () => {
    // The scripted setup for the one case static reading called unreachable:
    // the final boss is already dead inside `MIN_RUN_TICKS = 60`. Writing
    // `run.outcome = "won"` BEFORE asking the session FSM would leave a torn world
    // on a refusal at tick < 60: outcome "won" with phase still `RUN_ACTIVE`, so
    // `stepFinalRegion` uses `tryTransition` first (mirrors `stepRunTermination`).
    const h = makeSim({
      content: createFixtureSpec().build(),
      runSeed: 0x5eed05f1,
      mode: "classic",
      creatureId: "fix_creature",
      difficulty: "Normal",
      answerLevelUps: true,
    });
    const world = h.sim.world;

    // One live tick first: systems registered, tick 1 < R-1.16's window.
    h.step(1);

    // Script the endgame: machine parked in region 3's `FINAL_REGION`, its gate
    // boss dead. Both halves of the victory conjunction are then true at tick 1.
    world.stage.regionId = "region_rootheart_sanctum";
    world.stage.state = "FINAL_REGION";
    // Region 3's `playerStart` (D-271, R-13.6) is where the final boss anchors its spawn.
    world.progression.playerX = -36;
    world.progression.playerZ = 0;
    const finalBoss = BOSS_DEFS.find((def) => def.isFinal);
    if (finalBoss === undefined) throw new Error("fixture lost the final boss record");
    const bossHandle = world.handles.alloc();
    const encounter = startBossEncounter(world, finalBoss, 1, NULL_HANDLE, bossHandle);
    encounter.fsm.health = 0; // `gateBossDefeated`'s own predicate.
    // Past its R-12.9 intro: a dead boss is never in INTRO, so the session stays RUN_ACTIVE.
    encounter.fsm.state = "DEAD";
    encounter.fsm.deathTicksLeft = 120; // its R-7.6 death sequence outlasts the window below

    // **The refusal half.** The offer is made and turned down; NOTHING is written.
    // (`SystemDef.run`'s declared arity is `(sim, input)` — `registry.ts`
    // calls it that way; `StageSystem` ignores the frame, so a neutral zero
    // frame stands in for this system's silent tick.)
    StageSystem.run(h.sim, {
      move: { x: 0, y: 0 },
      aimYaw: 0,
      aimPitch: 0,
      buttons: 0,
      pressed: 0,
      seq: world.tick,
    });
    expect(world.run.phase, "R-1.16 refuses RUN_RESULTS before tick 60").toBe("RUN_ACTIVE");
    expect(world.run.outcome, "a refused transition must not pre-write the outcome").toBeNull();
    expect(world.stage.state, "the stage machine must not claim RUN_COMPLETE either").toBe(
      "FINAL_REGION",
    );

    // **The success half:** the same offer, made again once the window has closed,
    // lands — outcome written, phase moved, machine complete, in that order.
    h.step(60);
    expect(world.run.outcome).toBe("won");
    expect(world.run.phase).toBe("RUN_RESULTS");
    expect(world.stage.state).toBe("RUN_COMPLETE");
  });

  it("R-23.12, R-23.14: the final boss's drops are collected into the ledger when the victory lands", () => {
    const h = makeSim({
      content: createFixtureSpec().build(),
      runSeed: 0x5eed05f2,
      mode: "classic",
      creatureId: "fix_creature",
      difficulty: "Normal",
      answerLevelUps: true,
    });
    const world = h.sim.world;
    h.step(1);
    world.stage.regionId = "region_rootheart_sanctum";
    world.stage.state = "FINAL_REGION";
    world.progression.playerX = -36;
    world.progression.playerZ = 0;
    const finalBoss = BOSS_DEFS.find((def) => def.isFinal);
    if (finalBoss === undefined) throw new Error("fixture lost the final boss record");
    const bossHandle = world.handles.alloc();
    const encounter = startBossEncounter(world, finalBoss, 1, NULL_HANDLE, bossHandle);
    encounter.fsm.health = 0;
    encounter.fsm.state = "DEAD";
    encounter.fsm.deathTicksLeft = 120;
    // The boss's drops lie far from the player, outside any pickup radius.
    dropBossLoot(world, h.sim.events, true, 0, 0);
    expect(world.loot.pickups.length).toBeGreaterThan(0);
    expect(world.loot.ledger.gold).toBe(0);
    h.step(60);
    expect(world.run.outcome).toBe("won");
    expect(world.loot.pickups.length).toBe(0);
    expect(world.loot.ledger.gold).toBeGreaterThanOrEqual(150);
    expect(world.loot.ledger.aetherCores).toBeGreaterThanOrEqual(3);
  });
});

describe("the portal's charge vacuums the ground (R-23.30)", () => {
  it("every orb and pickup left on the ground is marked vacuumed when the charge begins, and not before", () => {
    const h = classic();
    keepStageWindowAlive(h);
    const world = h.sim.world;
    const stage = world.stage;
    let guard = 0;
    while (!stage.portalLive) {
      h.step(1);
      guard += 1;
      if (guard > 40_000) throw new Error("the region-1 portal never spawned");
    }
    // Loot and an orb far from the player and from the portal.
    dropBossLoot(world, h.sim.events, true, 0, 0);
    const orbs = world.progression.orbs;
    const orb = createOrb();
    orb.value = 5;
    orb.x = 60;
    orb.z = 60;
    orbs.push(orb);
    h.step(2);
    expect(stage.state).toBe("PORTAL_SPAWNED");
    expect(orb.magnetState, "not vacuumed before the charge").not.toBe("vacuumed");

    // Step onto the portal.
    const portal = placePortal(requireRegion(stage.regionId));
    world.progression.playerX = portal.x;
    world.progression.playerZ = portal.z;
    h.step(2);
    expect(stage.state).toBe("PORTAL_CHARGING");
    expect(orb.magnetState).toBe("vacuumed");
    for (const p of world.loot.pickups) expect(p.magnetState).toBe("vacuumed");
  });
});
