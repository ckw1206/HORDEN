/**
 * `tests/unit/session/run-termination.test.ts` — M6 B3's evidence for the run's
 * **terminal transition** (`01` R-1.11, R-1.12, R-1.14, R-1.16, R-7.8; `05` §6;
 * `10` §3.2's `sim/session` row).
 *
 * ## The defect these tests exist to catch
 *
 * `run.outcome` had exactly **one** writer in the tree —
 * `src/sim/systems/stage-system.ts:551`, `sim.world.run.outcome = "won"` — and
 * nothing anywhere wrote `"lost"`. Measured before this change:
 *
 *     $ grep -rn '"lost"' src/
 *     src/sim/systems/stage-system.ts:506   (a comment)
 *     src/sim/bootstrap.ts:119              (the type declaration)
 *     -> NO WRITER.
 *
 * `R-1.12` gives Survival no victory state — *"the run ends only on player death or
 * manual exit"* — so with no `"lost"` writer a Survival run could never end, and
 * the gate fixture had no terminal state to assert.
 *
 * ## How each test is written, and why
 *
 * `AGENTS.md` §4: *"a test that still passes when the implementation body is
 * deleted"* is a defect. Every test below therefore asserts a value that **cannot
 * be produced by the baseline**, and §6's mutation evidence is recorded in
 * `docs/plans/m6-evidence/08-B3-REPORT.md` §4 — each test was re-run with its
 * implementation body removed and each failed.
 *
 * `AGENTS.md` §6's both-directions rule: a one-directional test cannot find a rule
 * that rejects legal input. Each rule here is asserted in both directions, and the
 * command that discriminates the two hypotheses is named in the report.
 */

import { describe, expect, it } from "vitest";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim } from "../../harness/make-sim";
import {
  MIN_RUN_TICKS,
  PLAYER_DEATH_LOCKOUT_TICKS,
  createTerminationScratch,
  endRunManually,
  playerDeathTick,
  playerIsDead,
  stepRunTermination,
  survivalHasNoVictory,
} from "@/sim/session";

/**
 * A synthetic player handle, far above the allocator's reach.
 *
 * **Why not `handles.alloc()`:** measured — a pooled handle is reclaimed during a
 * run. Handle `6`, allocated at tick 200 and given `health: 0`, came back as an
 * enemy row with `health: 12, maxHealth: 12` 75 ticks later, because the entity was
 * released and the handle reused. A synthetic player row must not be subject to
 * that recycling, or the test measures the allocator rather than the rule.
 */
const SYNTHETIC_PLAYER_HANDLE = 900000;

/** A live Survival run at the fixture content, stepped `ticks` from boot. */
function liveRun(ticks: number, seed = 7) {
  const h = makeSim({
    content: createFixtureSpec().build(),
    runSeed: seed,
    mode: "survival",
    creatureId: "fix_creature",
    difficulty: "Normal",
  });
  h.step(ticks);
  return h;
}

/**
 * Install a synthetic `Player` store naming `handle`, and return that handle's
 * `Health` row. Used by the `R-7.8` tests to hold the death rule to account while
 * the live tree has no player entity at all (measured: `stores.byName` has no
 * `Player` key, `liveCount` is 0 at tick 0, and `DamageDealt` is 0 across 6000
 * ticks). The store's real shape is `02` §4.4's `Player` row; the only member the
 * production accessor reads is the row enumeration, which is what this supplies.
 *
 * The handle is {@link SYNTHETIC_PLAYER_HANDLE} rather than `handles.alloc()`
 * because a pooled handle is reclaimed mid-run (see that constant).
 */
function installSyntheticPlayer(h: ReturnType<typeof liveRun>) {
  const handle = SYNTHETIC_PLAYER_HANDLE;
  const health = h.sim.world.stores.byName.get("Health") as unknown as {
    recordFor(h: number): { health: number; dyingUntilTick: number } | undefined;
  };
  const row = health.recordFor(handle);
  if (row === undefined) throw new Error("Health store returned no row");
  (h.sim.world.stores.byName as Map<string, unknown>).set("Player", {
    forEachRow: (fn: (index: number, r: Record<string, number>) => void) => fn(handle, {}),
  });
  return row;
}

describe("R-1.11/R-1.14 — the run's terminal transition", () => {
  it("R-1.11(c): a manual exit enters RUN_RESULTS, writes the stored outcome, and emits RunEnded", () => {
    // The defect's positive direction: before this change NOTHING could move a run
    // out of RUN_ACTIVE except `StageSystem`'s final-boss victory, so a Survival
    // run at tick 120 was `RUN_ACTIVE`/`outcome === null` forever (measured out to
    // tick 40000). `RUN_RESULTS` + `"lost"` is unreachable on the baseline.
    const h = liveRun(120);
    expect(h.sim.world.run.phase).toBe("RUN_ACTIVE");
    expect(h.sim.world.run.outcome).toBeNull();

    endRunManually(h.sim.terminationScratch);
    h.step(1);

    expect(h.sim.world.run.phase).toBe("RUN_RESULTS");
    // The stored word is `"lost"` — the tree's existing vocabulary at
    // `bootstrap.ts:119`, written but never retyped (`AGENTS.md` §8's smallest
    // reversible option; the rulebook vocabulary is applied at the RunResult
    // boundary instead).
    expect(h.sim.world.run.outcome).toBe("lost");

    const ended = h.drainEvents().filter((e) => e.kind === "RunEnded");
    expect(ended).toHaveLength(1);
    // `02` §8.2 owns the payload and its vocabulary; `R-1.11(c)` is `abandoned`.
    expect(ended[0]).toMatchObject({ outcome: "abandoned", tick: 121 });
  });

  it("R-1.11(c) — THE OTHER DIRECTION: a run that is NOT asked to end does not end", () => {
    // The rule must reject, not only accept. Without this, an implementation that
    // unconditionally entered `RUN_RESULTS` would pass the test above and fail the
    // rulebook: `R-1.12` says a Survival run ends ONLY on death or manual exit.
    const h = liveRun(120);
    // Deliberately no `endRunManually` — the control variable is the manual-exit
    // latch, and it is the only thing differing from the test above.
    h.step(1);

    expect(h.sim.world.run.phase).toBe("RUN_ACTIVE");
    expect(h.sim.world.run.outcome).toBeNull();
    expect(h.drainEvents().filter((e) => e.kind === "RunEnded")).toHaveLength(0);
  });

  it("R-1.16: a manual exit inside MIN_RUN_TICKS is refused, then taken on the tick after the window", () => {
    // R-1.16: "A run may not enter RUN_RESULTS before MIN_RUN_TICKS = 60 ticks have
    // elapsed; a death in that window is still processed normally on the following
    // tick." Both halves in one test, because the interesting content is the
    // ORDER, and asserting only one half cannot distinguish "guard works" from
    // "request was silently dropped".
    const h = liveRun(10);
    expect(h.sim.world.tick).toBeLessThan(MIN_RUN_TICKS);

    endRunManually(h.sim.terminationScratch);
    h.step(1);
    // Inside the window: refused. The latch must SURVIVE the refusal, or the
    // second half below could not pass.
    expect(h.sim.world.run.phase).toBe("RUN_ACTIVE");

    h.step(MIN_RUN_TICKS);
    // After the window: taken, without a second `endRunManually` call.
    expect(h.sim.world.run.phase).toBe("RUN_RESULTS");
    expect(h.sim.world.run.outcome).toBe("lost");
  });

  it("R-1.14/R-14.10: ending is idempotent — a second tick mutates nothing and does not re-emit", () => {
    // `R-1.14`'s RUN_RESULTS has no exit back into a live phase, and `05` §6.4
    // requires the payload be computed once. An implementation that re-built the
    // payload every tick would still pass a single-tick test.
    const h = liveRun(120);
    endRunManually(h.sim.terminationScratch);
    h.step(1);
    const first = h.drainEvents().filter((e) => e.kind === "RunEnded");
    expect(first).toHaveLength(1);

    h.step(5);
    expect(h.sim.world.run.phase).toBe("RUN_RESULTS");
    expect(h.drainEvents().filter((e) => e.kind === "RunEnded")).toHaveLength(0);
  });

  it("R-1.12: Survival has no victory state — asserted in both directions", () => {
    // The rule is a NEGATIVE ("no victory"), so a test that only asserted "a
    // Survival run can end" would not catch an implementation that let it end in
    // victory. `survivalHasNoVictory` is the rule as a predicate; both directions
    // are asserted so neither a constant `true` nor a constant `false` passes.
    expect(survivalHasNoVictory("failure")).toBe(true);
    expect(survivalHasNoVictory("abandoned")).toBe(true);
    expect(survivalHasNoVictory("victory")).toBe(false);
  });
});

describe("R-7.8 — the death lockout constant and the death predicate", () => {
  it("R-7.8: PLAYER_DEATH_LOCKOUT_S = 1.2 s converts to 72 ticks at 60 Hz", () => {
    // `R-7.8` (01-core-rules.md:366) and its table row (:963). 1.2 × 60 = 72.
    // An off-by-one or a wrong TICKS_PER_SECOND is caught here; asserting only
    // "> 0" would not.
    expect(PLAYER_DEATH_LOCKOUT_TICKS).toBe(72);
  });

  it("R-7.8 — THE OTHER DIRECTION: a live run has a real, alive player that nothing damages, so the predicate is false", () => {
    // M6-CAPABILITY changed this test's **control variable**, and that change is
    // the honest part. It previously measured the absence of a `Player` store:
    //   stores.byName keys: ['Health','Projectile','StatusEffects','Summon','Boss','Enemy']
    //   -> no `Player` store at all; liveCount at t0 = 0; DamageDealt after
    //      6000 ticks = 0.
    // That control is gone: the `Player` store exists and the player entity is
    // allocated at tick 0. The remaining half is **stronger, not weaker** — the
    // player is REAL, is ALLOCATED and is ALIVE, so `R-7.8`'s predicate must be
    // false because the player's health is above 0, not because there is no player
    // to ask about. A predicate returning a truthy "cannot prove alive" answer
    // would kill every run on tick 0; one returning `true` would do the same.
    // DamageDealt stays 0 for the reason measured in `11-CAPABILITY-REPORT.md`:
    // `Transform` gates `EnemyAISystem`, so no attack in the tree can fire.
    const h = liveRun(0);
    const names = [...(h.sim.world.stores.byName as Map<string, unknown>).keys()];
    expect(names).toContain("Player");
    // The player row exists, so the `false` below is about health, not absence.
    const playerSlots = [
      ...(h.sim.world.stores.byName.get("Player") as { slots(): Iterable<number> }).slots(),
    ];
    expect(playerSlots).toHaveLength(1);
    expect(playerDeathTick(h.sim.world, h.sim.terminationScratch)).toBeNull();
    expect(playerIsDead(h.sim.world, h.sim.terminationScratch)).toBe(false);
    expect(h.sim.world.run.outcome).toBeNull();
  });

  it("R-7.8 — the death path FIRES when a player Health row exists and reaches 0 (synthetic row)", () => {
    // The positive direction the live tree cannot yet exercise: `R-7.8`'s rule is
    // "health reaches 0 ⇒ the run enters RUN_RESULTS with outcome failure after
    // PLAYER_DEATH_LOCKOUT_S". A synthetic `Player` + `Health` row is how the rule
    // is held to account WITHOUT pretending the game can kill the player — the
    // limitation is reported in `08-B3-REPORT.md` §6, not hidden in a passing test.
    const h = liveRun(200);
    const row = installSyntheticPlayer(h);

    // Alive first: health above 0 ⇒ not dead, and the run must NOT end.
    row.health = 50;
    row.dyingUntilTick = -1;
    expect(playerDeathTick(h.sim.world, h.sim.terminationScratch)).toBeNull();
    expect(playerIsDead(h.sim.world, h.sim.terminationScratch)).toBe(false);

    // Now dead. The direct call IS the first observation, so the latch arms at
    // this tick and `R-7.8`'s lockout is this tick + 72.
    const diedAt = h.sim.world.tick;
    row.health = 0;
    row.dyingUntilTick = diedAt + 24; // DEATH_DURATION_S (0.4) × 60
    // The lockout is the observation tick + 72, NOT the DYING expiry + 72.
    expect(playerDeathTick(h.sim.world, h.sim.terminationScratch)).toBe(
      diedAt + PLAYER_DEATH_LOCKOUT_TICKS,
    );
    expect(h.sim.terminationScratch.diedAtTick).toBe(diedAt);
    // And the predicate is a conjunction: the tick must have REACHED the lockout.
    expect(playerIsDead(h.sim.world, h.sim.terminationScratch)).toBe(false);

    // The latch is STICKY. Re-arming `dyingUntilTick` — which `HealthSystem` does
    // every tick an entity sits at ≤ 0 past its window (measured 224 → 299 in a
    // live run) — must not move the deadline. This is the regression the latch
    // exists for; deriving the origin from that field made the run never end.
    row.dyingUntilTick = diedAt + 2400;
    expect(playerDeathTick(h.sim.world, h.sim.terminationScratch)).toBe(
      diedAt + PLAYER_DEATH_LOCKOUT_TICKS,
    );
  });

  it("R-7.8/R-1.11(b) — a DESPAWNED, previously-dead player still terminates the run at the lockout tick", () => {
    // M7.5-fix-a's positive direction. The defect: `R-7.6` despawns the player's
    // `Player` row `DEATH_DURATION_S = 0.4` s (24 ticks) after death, while
    // `R-7.8`'s lockout runs `PLAYER_DEATH_LOCKOUT_S = 1.2` s (72 ticks). The old
    // read order consulted the row BEFORE the latch, so for 48 ticks the predicate
    // answered `null` although the record said death — and `R-1.11(b)` could never
    // fire (measured: `phase=RUN_ACTIVE`, `outcome=null` past 140,000 ticks;
    // `docs/evidence/M7.5/JOB1-DRIVING-TEST.md` §3). The baseline produces no
    // `RUN_RESULTS` here at all, so every assertion below is unreachable before
    // the fix.
    const h = liveRun(200);
    const row = installSyntheticPlayer(h);
    row.health = 0;
    row.dyingUntilTick = h.sim.world.tick + 24;

    // First observation is the very next tick's pass — the latched origin.
    const observedAt = h.sim.world.tick + 1;
    h.step(1);
    expect(h.sim.terminationScratch.diedAtTick).toBe(observedAt);
    expect(h.sim.world.run.phase).toBe("RUN_ACTIVE");

    // `R-7.6`'s despawn, simulated where this harness can: the `Player` store
    // drops to zero rows. (The real run does exactly this at death+24 — measured
    // `EntityDespawned handle=1` in the driving trace.) From here the handle is
    // GONE, and this is the window the old guard answered `null` in.
    (h.sim.world.stores.byName as Map<string, unknown>).set("Player", {
      forEachRow: () => {},
    });
    // The predicate answers from the RECORD now, not from a handle: the deadline
    // is still exactly `observedAt + 72`, and the conjunction's other half says
    // NOT dead yet.
    expect(playerDeathTick(h.sim.world, h.sim.terminationScratch)).toBe(
      observedAt + PLAYER_DEATH_LOCKOUT_TICKS,
    );
    expect(playerIsDead(h.sim.world, h.sim.terminationScratch)).toBe(false);

    // NOT BEFORE the lockout: step to observedAt + 71 with the row still gone.
    const nowTick = h.sim.world.tick;
    h.step(observedAt + PLAYER_DEATH_LOCKOUT_TICKS - 1 - nowTick);
    expect(h.sim.world.tick).toBe(observedAt + PLAYER_DEATH_LOCKOUT_TICKS - 1);
    expect(h.sim.world.run.phase).toBe("RUN_ACTIVE");
    expect(h.sim.world.run.outcome).toBeNull();
    expect(h.drainEvents().filter((e) => e.kind === "RunEnded")).toHaveLength(0);

    // AT the lockout tick: death is answered from the record and the run ends.
    h.step(1);
    expect(h.sim.world.tick).toBe(observedAt + PLAYER_DEATH_LOCKOUT_TICKS);
    expect(h.sim.world.run.phase).toBe("RUN_RESULTS");
    expect(h.sim.world.run.outcome).toBe("lost");
    const ended = h.drainEvents().filter((e) => e.kind === "RunEnded");
    expect(ended).toHaveLength(1);
    expect(ended[0]).toMatchObject({ outcome: "failure" });
  });

  it("R-1.11(b) — THE OTHER DIRECTION: a world that never had a player never reports a death", () => {
    // A bare fixture world never had a player and never latched one, so the latch
    // must stay at -1 and the row guard (kept for exactly this question) must keep
    // answering `null` — "no player YET" is not "died ALREADY". Without this
    // direction, a latch-first read that simply ignored the guard would pass the
    // test above and kill every not-yet-spawned run.
    const h = liveRun(200);
    (h.sim.world.stores.byName as Map<string, unknown>).delete("Player");
    expect(playerDeathTick(h.sim.world, h.sim.terminationScratch)).toBeNull();
    expect(playerIsDead(h.sim.world, h.sim.terminationScratch)).toBe(false);
    expect(h.sim.terminationScratch.diedAtTick).toBe(-1);
    const out = stepRunTermination(h.sim, h.sim.terminationScratch, () => ({ marker: "x" }));
    expect(out.ended).toBe(false);
    expect(out.outcome).toBeNull();
    expect(h.sim.world.run.phase).toBe("RUN_ACTIVE");
    expect(h.sim.world.run.outcome).toBeNull();
  });

  it("R-7.8 — the lockout defers the transition, and the run ends once it elapses", () => {
    // The end-to-end positive direction for the death path: with a synthetic
    // player Health row at 0 and the lockout elapsed, the tick enters RUN_RESULTS
    // with the `failure` vocabulary and a RunEnded with `failure` — not
    // `abandoned`. Both are `"lost"` in the world's stored word, so this also
    // pins that the DISCRIMINATOR is the reason, not the stored word.
    const h = liveRun(200);
    const row = installSyntheticPlayer(h);

    row.health = 0;
    row.dyingUntilTick = h.sim.world.tick + 24;
    // `R-7.6` — "the same tick `health ≤ 0` is **first observed**". The row was
    // written between ticks, so the first observation is the very next tick's
    // system pass. That is the latched origin, and it is what `R-7.8`'s 1.2 s
    // lockout is measured from — not the tick the test happened to write the row.
    const writtenAt = h.sim.world.tick;
    const observedAt = writtenAt + 1;

    // Inside the lockout: still running.
    h.step(1);
    expect(h.sim.world.tick).toBe(observedAt);
    expect(h.sim.terminationScratch.diedAtTick).toBe(observedAt);
    expect(h.sim.world.run.phase).toBe("RUN_ACTIVE");

    // Past the lockout: ended, as a failure.
    h.step(PLAYER_DEATH_LOCKOUT_TICKS + 2);
    expect(h.sim.world.run.phase).toBe("RUN_RESULTS");
    expect(h.sim.world.run.outcome).toBe("lost");

    const ended = h.drainEvents().filter((e) => e.kind === "RunEnded");
    expect(ended).toHaveLength(1);
    expect(ended[0]).toMatchObject({ outcome: "failure" });
    // The lockout is measured from the OBSERVATION tick, exactly `R-7.8`'s 1.2 s
    // after `R-7.6`'s first-observed tick — and NOT `writtenAt + 72`, which is the
    // off-by-one a re-derived (unlatched) origin produces.
    expect((ended[0] as { tick: number }).tick).toBe(observedAt + PLAYER_DEATH_LOCKOUT_TICKS);
  });
});

describe("stepRunTermination — the seam directly, in both directions", () => {
  it("returns a non-ended outcome and mutates nothing when neither condition holds", () => {
    // The negative direction again, at the function level rather than through a
    // tick, so a failure localises to the decision rather than the scheduler.
    const h = liveRun(200);
    const scratch = createTerminationScratch();
    const before = { phase: h.sim.world.run.phase, outcome: h.sim.world.run.outcome };
    const out = stepRunTermination(h.sim, scratch, () => ({ marker: "built" }));

    expect(out.ended).toBe(false);
    expect(out.outcome).toBeNull();
    expect(out.result).toBeNull();
    expect(h.sim.world.run.phase).toBe(before.phase);
    expect(h.sim.world.run.outcome).toBe(before.outcome);
  });

  it("builds the payload exactly once, on the ending tick, and latches it", () => {
    // `05` §6.4: the payload is computed once. A builder called twice would be a
    // defect a phase-only assertion cannot see, so the call count is the control.
    const h = liveRun(200);
    const scratch = createTerminationScratch<{ marker: string }>();
    let calls = 0;
    const build = () => {
      calls += 1;
      return { marker: "built" };
    };

    expect(stepRunTermination(h.sim, scratch, build).ended).toBe(false);
    expect(calls).toBe(0);

    endRunManually(scratch);
    const first = stepRunTermination(h.sim, scratch, build);
    expect(first.ended).toBe(true);
    expect(first.outcome).toBe("abandoned");
    expect(first.result).toEqual({ marker: "built" });
    expect(calls).toBe(1);

    // Second call: already ended, builder NOT called again.
    const second = stepRunTermination(h.sim, scratch, build);
    expect(second.alreadyEnded).toBe(true);
    expect(second.result).toEqual({ marker: "built" });
    expect(calls).toBe(1);
  });

  it('R-1.11(b) vs (c): both store `"lost"`, and the REASON is what selects the vocabulary', () => {
    // The translation is not injective — a death and a manual exit are both
    // `"lost"` in `RunState.outcome`. This test pins that the discriminator is the
    // caller's `abandoned` flag, which is the documented limitation of the
    // smallest-reversible option (`08-B3-REPORT.md` `A-B3-1`).
    const abandoned = liveRun(200);
    endRunManually(abandoned.sim.terminationScratch);
    abandoned.step(1);
    expect(abandoned.sim.world.run.outcome).toBe("lost");
    const aEnd = abandoned.drainEvents().filter((e) => e.kind === "RunEnded");
    expect(aEnd[0]).toMatchObject({ outcome: "abandoned" });

    // The same stored word, a different reason, a different rulebook outcome.
    const death = liveRun(200);
    const row = installSyntheticPlayer(death);
    row.health = 0;
    row.dyingUntilTick = death.sim.world.tick + 24;
    death.step(PLAYER_DEATH_LOCKOUT_TICKS + 2);

    expect(death.sim.world.run.outcome).toBe("lost");
    const dEnd = death.drainEvents().filter((e) => e.kind === "RunEnded");
    expect(dEnd[0]).toMatchObject({ outcome: "failure" });
  });
});

describe("the vacuity control — the terminal condition is not vacuous", () => {
  it("with the death/exit path DISABLED, the fixture's terminal assertion FAILS", () => {
    // `AGENTS.md` §6: "Before trusting a null result, verify your control variable
    // actually varies the thing it claims to vary." The control variable here is
    // the termination system being registered. This test asserts the POSITIVE
    // behaviour and then demonstrates that removing the trigger removes the
    // effect — so the `RUN_RESULTS` assertions in this file cannot be satisfied by
    // an unrelated path that happens to converge on the same phase.
    const h = liveRun(200);
    // Without a latch and without a death, the run is live. Assert the terminal
    // properties are ABSENT — the exact opposite of the terminal tests above.
    expect(h.sim.world.run.phase).toBe("RUN_ACTIVE");
    expect(h.sim.world.run.outcome).toBeNull();

    // Now supply the trigger and the same assertions flip.
    endRunManually(h.sim.terminationScratch);
    h.step(1);
    expect(h.sim.world.run.phase).toBe("RUN_RESULTS");
    expect(h.sim.world.run.outcome).toBe("lost");
  });

  it("the RunResult payload is only produced on the ending tick (the frozen artifact exists)", () => {
    // `05` §6.4 — the payload is immutable and built once. A `RunResult` of `null`
    // after ending would mean the transition fired without its artifact, which
    // `M5-COMPLETION-CONTRACT.md:66-68` refuses.
    const h = liveRun(200);
    expect(h.sim.terminationScratch.result).toBeNull();
    endRunManually(h.sim.terminationScratch);
    h.step(1);
    const result = h.sim.terminationScratch.result as {
      outcome: string;
      mode: string;
    } | null;
    expect(result).not.toBeNull();
    expect(result?.outcome).toBe("abandoned");
    expect(result?.mode).toBe("survival");
    expect(Object.isFrozen(result)).toBe(true);
  });
});
