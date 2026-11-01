/**
 * `tests/unit/progression/run-result.test.ts` — M6 B3's evidence for
 * `sim/progression/run-result` (`10-modules.md:386`, which names this module as
 * the owner of `RunResult`/`buildRunResult`; the file did not exist before this
 * change), holding the payload to `01` R-1.11, R-1.13 and `05` §6.
 *
 * ## The vocabulary defect this file pins
 *
 * `10:386` gives the module `R-1.11` and `R-1.13`. `R-1.11` (`01-core-rules.md:44`)
 * names the three Classic end conditions **`victory`**, **`failure`** and
 * **`abandoned`**, and `02` §8.2 owns `RunEnded`'s payload in that same vocabulary.
 * But `RunState.outcome` (`src/sim/bootstrap.ts:119`) is typed
 * `"won" | "lost" | null` — a second vocabulary for the same three states.
 *
 * **Resolution taken (option (i) of the brief).** The rulebook's vocabulary is
 * produced **at the `RunResult` boundary** through one total keyed translation,
 * `RULEBOOK_OUTCOME`, reached via `runOutcomeFor`. `RunState.outcome`'s type is
 * **not** changed: that is `sim/bootstrap.ts`, a file this change has no mandate to
 * retype, and `AGENTS.md` §8 asks for the smallest reversible option. The
 * divergence is recorded as a doc-amendment item (`A-B3-1` in
 * `docs/plans/m6-evidence/08-B3-REPORT.md`), **not** as a code comment —
 * `stage-system.ts:546-550` is that anti-pattern and this milestone names it.
 *
 * ## Both directions, per `AGENTS.md` §6
 *
 * `RULEBOOK_OUTCOME` is asserted forward (`"won"` ⇒ `victory`) and the
 * non-injective case is asserted explicitly, because the translation maps **two**
 * `R-1.11` clauses onto the one stored word `"lost"` and a test that only checked
 * the `"won"` row would not notice if `abandoned` were dropped.
 */

import { describe, expect, it } from "vitest";
import {
  KILLS_NOT_TALLIED,
  RULEBOOK_OUTCOME,
  RUN_OUTCOMES,
  buildRunResult,
  runOutcomeFor,
  type EssenceBySource,
  type RunResult,
} from "@/sim/progression";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim } from "../../harness/make-sim";

/** A live fixture run at `ticks`, which the caller then marks ended. */
function endedRun(
  ticks: number,
  stored: "won" | "lost",
  opts: { mode?: "classic" | "survival"; abandoned?: boolean; seed?: number } = {},
) {
  const h = makeSim({
    content: createFixtureSpec().build(),
    runSeed: opts.seed ?? 7,
    mode: opts.mode ?? "survival",
    creatureId: "fix_creature",
    difficulty: "Normal",
  });
  h.step(ticks);
  h.sim.world.run.outcome = stored;
  return h;
}

describe("runOutcomeFor — R-1.11's vocabulary at the payload boundary", () => {
  it("R-1.11(a)/(b): translates the stored word in the forward direction", () => {
    // R-1.11(a) "final boss dies -> victory"; (b) "player dies -> failure".
    expect(runOutcomeFor("won", false)).toBe("victory");
    expect(runOutcomeFor("lost", false)).toBe("failure");
  });

  it("R-1.11(c): an abandoned run is `abandoned`, NOT `failure` — the other direction", () => {
    // The discriminating case. `R-1.11(c)`: '"Exit run" from the pause menu ->
    // abandoned (counts as a failure for statistics, R-15.1)'. A translation that
    // collapsed (c) into (b) would pass every other test in this file and would
    // misreport every manual exit as a death.
    expect(runOutcomeFor("lost", true)).toBe("abandoned");
    // And the flag is INERT for a victory: (a) has no abandonment form.
    expect(runOutcomeFor("won", true)).toBe("victory");
  });

  it("R-1.11: an unresolved run has no outcome — the third state", () => {
    // The run is still going. `buildRunResult` must refuse rather than guess, so
    // `runOutcomeFor` is total over the three-valued input and returns `null` here.
    expect(runOutcomeFor(null, false)).toBeNull();
    expect(runOutcomeFor(null, true)).toBeNull();
  });

  it("RULEBOOK_OUTCOME is total over the stored vocabulary and matches R-1.11", () => {
    // Totality is the property that matters: a stored word with no rulebook row
    // would silently produce `undefined` and a `RunResult` with no outcome. The
    // record is keyed by the stored union, so TypeScript enforces it at compile
    // time; this asserts the VALUES, which the type cannot.
    expect(Object.keys(RULEBOOK_OUTCOME).sort()).toEqual(["lost", "won"]);
    expect(RULEBOOK_OUTCOME.won).toBe("victory");
    expect(RULEBOOK_OUTCOME.lost).toBe("failure");
    // The rulebook's three outcomes are exactly `02` §8.2's `RunEnded` vocabulary.
    expect([...RUN_OUTCOMES].sort()).toEqual(["abandoned", "failure", "victory"]);
  });
});

describe("buildRunResult — 05 §6's payload", () => {
  it("refuses an unresolved run (R-1.11 supplies the outcome)", () => {
    // The negative direction for the guard: a live run must THROW, not produce a
    // payload with a guessed outcome. A guard that returned a default would let a
    // `RunResult` exist for a run that has not ended.
    const h = endedRun(120, "lost");
    h.sim.world.run.outcome = null;
    expect(() => buildRunResult({ world: h.sim.world })).toThrow(RangeError);
  });

  it("R-1.11(b): produces the full 05 §6 payload with the rulebook's outcome", () => {
    const h = endedRun(600, "lost");
    const result = buildRunResult({ world: h.sim.world });

    expect(result.outcome).toBe("failure");
    expect(result.mode).toBe("survival");
    expect(result.runSeed).toBe(7);
    // `R-1.15` — the timer advanced while RUN_ACTIVE: 600 ticks at 60 Hz = 10 s.
    expect(result.runTimeS).toBeCloseTo(10, 5);
    expect(result.survivalSeconds).toBeCloseTo(10, 5);
    // `05` §6.4 — immutable.
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.killsByTier)).toBe(true);
    expect(Object.isFrozen(result.essenceBySource)).toBe(true);
    expect(Object.isFrozen(result.unlocksEarned)).toBe(true);
  });

  it("R-1.11(c): `abandoned` reaches the payload, not just the event", () => {
    // The discriminating case for the payload path: same stored word, different
    // flag, different outcome. Without this, a `buildRunResult` that ignored
    // `input.abandoned` would pass the test above.
    const h = endedRun(600, "lost");
    const failure = buildRunResult({ world: h.sim.world, abandoned: false });
    const abandoned = buildRunResult({ world: h.sim.world, abandoned: true });

    expect(failure.outcome).toBe("failure");
    expect(abandoned.outcome).toBe("abandoned");
    // Everything else about the two payloads is identical — the flag selects the
    // outcome and touches nothing else.
    expect(abandoned.score).toBe(failure.score);
    expect(abandoned.runTimeS).toBe(failure.runTimeS);
  });

  it("R-1.13: score = floor(10 × survivalSeconds) + killScore + bossScore", () => {
    // `R-1.13` with `SURVIVAL_SCORE_PER_SECOND = 10`. At 600 ticks the run is 10 s,
    // so the time term is exactly 100 and the assertion cannot pass by accident.
    const h = endedRun(600, "lost", { mode: "survival" });
    const result = buildRunResult({ world: h.sim.world });
    expect(result.survivalSeconds).toBeCloseTo(10, 5);
    // No kill or boss accumulator exists yet, so those terms are the sentinel and
    // the score is the time term alone. Asserted explicitly so a future change that
    // silently starts folding an untallied sentinel into the score is caught.
    expect(result.totalKills).toBe(KILLS_NOT_TALLIED);
    expect(result.bossesDefeated).toBe(KILLS_NOT_TALLIED);
    expect(result.score).toBe(100);
  });

  it("R-1.13 — THE CONTROL: the score varies with survival time", () => {
    // `AGENTS.md` §6: "verify your control variable actually varies the thing it
    // claims to vary." The control here is `runTimeS`. If `score` were a constant,
    // the test above would still pass at 600 ticks. 300 ticks (5 s) must score 50.
    const short = buildRunResult({ world: endedRun(300, "lost").sim.world });
    const long = buildRunResult({ world: endedRun(600, "lost").sim.world });
    expect(short.score).toBe(50);
    expect(long.score).toBe(100);
    expect(long.score).not.toBe(short.score);
  });

  it("R-1.12/05 §6.3: Survival's outcome is only failure or abandoned", () => {
    // `05:419` — "No regions, no victory (R-1.12). `outcome` is `'failure'` (death)
    // or `'abandoned'`." Asserted as a NEGATIVE, because that is the rule: the test
    // fails if a Survival payload ever reports `victory`, which a positive
    // "survival can end" assertion would not catch.
    const death = buildRunResult({ world: endedRun(600, "lost", { mode: "survival" }).sim.world });
    const quit = buildRunResult({
      world: endedRun(600, "lost", { mode: "survival" }).sim.world,
      abandoned: true,
    });
    expect(death.outcome).toBe("failure");
    expect(quit.outcome).toBe("abandoned");
    expect(death.outcome).not.toBe("victory");
    expect(quit.outcome).not.toBe("victory");
  });

  it("05 §6/§6.3: survivalSeconds equals runTimeS in BOTH modes, but scores only Survival", () => {
    // `05:374` and `:420` — "survivalSeconds: float; equals runTimeS (survival
    // basis, R-1.13)". The field is the survival *basis*, not a Survival-only
    // quantity: it is `runTimeS` in both modes, and `R-1.13`'s scoreboard is what
    // is mode-gated. The Classic half is the discriminating case — an
    // implementation that zeroed it for Classic fails here, and one that scored
    // Classic by it fails the `score` assertion.
    const classic = buildRunResult({ world: endedRun(600, "lost", { mode: "classic" }).sim.world });
    const survival = buildRunResult({
      world: endedRun(600, "lost", { mode: "survival" }).sim.world,
    });

    expect(classic.mode).toBe("classic");
    expect(classic.survivalSeconds).toBeCloseTo(10, 5);
    expect(classic.survivalSeconds).toBe(classic.runTimeS);
    // `R-1.13` is the SURVIVAL scoreboard: a Classic run is not scored by it.
    expect(classic.score).toBe(0);

    expect(survival.survivalSeconds).toBe(survival.runTimeS);
    expect(survival.score).toBe(100);
    expect(survival.score).not.toBe(classic.score);
  });

  it("R-9.1: killsByTier is zero-filled across all nine tiers in the owner's order", () => {
    // `05` §6's `killsByTier: Record<EnemyTier, number>` must be TOTAL: a missing
    // tier would be `undefined` at a read and a `NaN` in a sum. The nine members
    // are `R-9.1`'s, in the rulebook's order.
    const h = endedRun(600, "lost");
    const result = buildRunResult({
      world: h.sim.world,
      killsByTier: { basic: 3, elite: 1 } as Partial<Record<string, number>>,
    });
    const keys = Object.keys(result.killsByTier);
    expect(keys).toHaveLength(9);
    expect(keys).toEqual([
      "basic",
      "fast",
      "tank",
      "ranged",
      "explosive",
      "elite",
      "miniboss",
      "guardian",
      "finalboss",
    ]);
    // Supplied values land; absent ones are 0 once a tally EXISTS.
    expect(result.killsByTier.basic).toBe(3);
    expect(result.killsByTier.elite).toBe(1);
    expect(result.killsByTier.fast).toBe(0);
    expect(result.totalKills).toBe(4);
  });

  it("the untallied sentinel is distinguishable from a measured zero", () => {
    // The honesty property. `KILLS_NOT_TALLIED` must differ from `0`, or a payload
    // built without a tally would claim "the player killed nothing" — a fabricated
    // result. Both directions: no tally ⇒ sentinel; empty tally ⇒ real 0.
    expect(KILLS_NOT_TALLIED).not.toBe(0);
    const noTally = buildRunResult({ world: endedRun(600, "lost").sim.world });
    const emptyTally = buildRunResult({ world: endedRun(600, "lost").sim.world, killsByTier: {} });
    expect(noTally.totalKills).toBe(KILLS_NOT_TALLIED);
    expect(emptyTally.totalKills).toBe(0);
    expect(noTally.totalKills).not.toBe(emptyTally.totalKills);
  });

  it("05 §6.4: the payload carries the essence actually earned, by source", () => {
    // `essenceBySource` carries `05` §7.2's full shape. Only the `run` bucket is
    // populated, because `sim/progression/essence-ledger` (`10:385`) does not
    // exist yet — the same refusal `stage-system.ts:435` makes. The other four are
    // present at 0 so a consumer's read is total, and the `run` bucket tracks
    // `RunProgression.essenceEarned` rather than being invented.
    const h = endedRun(600, "lost");
    const result: RunResult = buildRunResult({ world: h.sim.world });
    const sources: (keyof EssenceBySource)[] = ["run", "kill", "regionClear", "skip", "xpCap"];
    expect(Object.keys(result.essenceBySource).sort()).toEqual([...sources].sort());

    const before = result.essenceBySource.run;
    expect(before).toBe(h.sim.world.progression.essenceEarned);
    expect(result.essenceEarned).toBe(before);
    // `unlocksEarned` is always empty: `content/unlocks` does not exist and `05`
    // §10.3 evaluates unlocks at settle. Asserted so the seam is visible.
    expect(result.unlocksEarned).toEqual([]);
  });

  it("R-16.4: two builds of the same ended run are deeply equal (no ordering dependence)", () => {
    // `AGENTS.md` §4 — no iteration-order dependence. Two calls over the same
    // world must agree exactly, and the KEY ORDER of the frozen records must agree
    // too, or a downstream `JSON.stringify` diff would be non-deterministic.
    const h = endedRun(600, "lost");
    const a = buildRunResult({ world: h.sim.world });
    const b = buildRunResult({ world: h.sim.world });

    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(Object.keys(a.killsByTier)).toEqual(Object.keys(b.killsByTier));
    expect(Object.keys(a.essenceBySource)).toEqual(Object.keys(b.essenceBySource));
  });

  it("R-1.11(a): a victory payload is reachable and reports `victory`", () => {
    // The third clause, so all three of `R-1.11`'s outcomes appear in this file.
    // `StageSystem@1350` writes the stored `"won"`; this asserts the boundary turns
    // it into the rulebook's word.
    const h = endedRun(600, "won", { mode: "classic" });
    const result = buildRunResult({ world: h.sim.world });
    expect(result.outcome).toBe("victory");
    expect(result.mode).toBe("classic");
    expect(RUN_OUTCOMES).toContain(result.outcome);
  });
});
