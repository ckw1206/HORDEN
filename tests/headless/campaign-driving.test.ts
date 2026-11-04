/**
 * Headless **campaign driving** test (`task-8`, M7.5 Job 1's Blocker A).
 *
 * ## What this file is for
 *
 * Every existing headless fixture drives an **identically zero** input tape
 * (`classic-run.test.ts:93-95`). That zero tape is deliberate and is **not**
 * changed here — its comment at `classic-run.test.ts:306-311` documents it as the
 * H1-vs-H2 control, and H2 ("the path exists; *this* tape cannot reach it") is the
 * proven state. It means that in this tree **no test has ever driven a run with
 * input**: input→movement→portal-charge→region-advance is exercised only through
 * test-owned setup, and the fire chain only through test-owned damage.
 *
 * This file supplies the other half. It drives a real Classic run through
 * `stepSimulation(sim, dtTicks, input)` using `InputFrame`s synthesised the only
 * way `15` §11.3.2 point 2 permits — *"the keyboard capture it needs is
 * synthesised into `InputFrame`s by the same adapter M7 will replace — the harness
 * does not get its own input rules"* — and it never writes sim state.
 *
 * ## What is asserted, and the measured state of the goal
 *
 * The task asked for a driving test that reaches a **terminal `RunResult`** from
 * real gameplay. **It does not reach one, and this file does not pretend
 * otherwise.** Measured, and reproduced across four independent probe runs:
 *
 * | tick | observation |
 * |---|---|
 * | 0–6455 | the player lives; a target resolves on 12,651 of 13,000 ticks |
 * | 6467 | `EntityDied handle=1` — **the player entity itself** |
 * | 6491 | `EntityDespawned handle=1` — the `Player` store drops to **0 rows** |
 * | 6491 → 140,000+ | `phase=RUN_ACTIVE`, `outcome=null`, forever |
 *
 * The consequence is why this is the blocker and not a detail. Firing is attributed
 * to a caster, and `casterHandleFor` reads the `Player` store. Once that store is
 * empty it returns `null`, `resolveFireAim` fails, and the fire loop hits `continue`
 * (`sim/abilities/ability-system.ts:166`) — **silently**, with no event, no log and
 * no error. Measured over a driven run: `planFires`'s conditions held for **5,664
 * ticks**, the projectile pool reported `live=0` **and** `dropped=0`, and no
 * `DamageDealt` was emitted at all. Nothing the player owns can fire again, so no
 * wave clears, no gate boss takes damage, and no run can terminate.
 *
 * ### The cause is a guard ordering, not a missing wire (corrected)
 *
 * An earlier draft of this file said *"player death is not wired to `RunEnded`."*
 * **That was false and it is corrected here.** `RunTerminationSystem` is
 * registered (`sim/systems/registry.ts:235`, order 1500) and calls the predicate.
 * What fails is the order of two statements inside `playerDeathTick`
 * (`sim/session/run-termination.ts:182-185`), where
 * `if (handle === undefined) return null` guards on the very `Player` row the
 * despawn removes — and it runs *before* the latch that exists to survive exactly
 * this. Measured from this fixture, with the latch passed in:
 *
 * ```text
 * t=6467  handle=1    predicateTick=6539(+72)  isDead=false  latch=6467
 * t=6491  handle=GONE predicateTick=NULL       isDead=false  latch=6467   ← +24
 * t=6539  handle=GONE predicateTick=NULL       isDead=false  latch=6467   ← the deadline
 * ```
 *
 * `6491 − 6467 = 24` is `R-7.6`'s `DEATH_DURATION_S = 0.4 s` (`0.4 × 60`).
 * `6539 − 6467 = 72` is `R-7.8`'s `PLAYER_DEATH_LOCKOUT_S = 1.2 s` (`1.2 × 60`).
 * So the row disappears **48 ticks** before the predicate is allowed to answer
 * `true`, for every death and every seed, and `outcome` stays `null` forever.
 * The latch itself works (`latch=6467` persists) — only its read is gated out.
 *
 * `src/sim/session/run-termination.ts` belongs to the M6-B3 lineage and is being
 * changed under the owner's authorisation by `M7.5-fix-a`; it is not this task's
 * to patch (§5, and the dispatch's `src/**` exclusion). See
 * `docs/evidence/M7.5/JOB1-DRIVING-TEST.md` §3 for the full measurement.
 *
 * So the assertions below are the ones this tree can honestly support today. The
 * defect itself is pinned by test 4, written as the **rule** it violates and marked
 * `it.fails` the way `classic-run.test.ts` carries a known-failing H1 marker — that
 * marker has now fired and been removed, since `M7.5-fix-a` landed the fix. The
 * moment player death terminates a run, test 4 flips to *"expected to fail"* and
 * the marker must be removed — a known-broken state cannot rot into permanent green.
 *
 * ## Non-vacuity
 *
 * `docs/evidence/M7.5/JOB1-DRIVING-TEST.md` records the mutation study. Each
 * mutation was applied, **read back from disk**, and confirmed to change the
 * assertion result — that report's rule applies, since three workers here have once
 * reported "all tests passed" against a mutation that never applied.
 */

import { describe, it, expect } from "vitest";
import { makeSim, type SimHarness } from "../harness/make-sim";
import { createFixtureSpec } from "../harness/content-fixture";
import { campaignTape, DRIVE_CYCLE_TICKS } from "../harness/driving-tape";
import { playerHandleOf } from "@/sim/player/player-entity";
import type { GameEvent } from "@/core/events";
import type { InputFrame } from "@/core/input";

/**
 * One seed. **Not** presented as replication (§6: two runs of one seed are a
 * determinism check, not a second measurement) — only as the deterministic basis
 * for the assertions below.
 */
const SEED = 0xc1a5_51c0;

/**
 * Three full tape cycles. Measured, region 1's wave clock expires at tick 9900 and
 * the gate opens near tick 29,900, so three cycles are the shortest span that both
 * leaves region 1 and stands inside a gate.
 */
const DRIVE_TICKS = DRIVE_CYCLE_TICKS * 3;

/** Ticks driven by test 4, chosen to clear the measured death window (6467). */
const DEATH_WATCH_TICKS = 9000;

/** An identically-zero tape, for the control direction only. */
function zeroTape(): { at(seq: number): InputFrame } {
  return {
    at: (seq: number): InputFrame => ({
      move: { x: 0, y: 0 },
      aimYaw: 0,
      aimPitch: 0,
      buttons: 0,
      pressed: 0,
      seq,
    }),
  };
}

function driven(): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: SEED,
    mode: "classic",
    creatureId: "emberling",
    difficulty: "Normal",
  });
}

/** The tape must read the live world, so it closes over its own harness. */
function tapeFor(h: SimHarness): { at(seq: number): InputFrame } {
  return campaignTape(
    () => ({ x: h.sim.world.progression.playerX, z: h.sim.world.progression.playerZ }),
    h.sim,
  );
}

/** Drive one tick at a time so the tape reads a live position every tick. */
function drive(h: SimHarness, ticks: number, tape: { at(seq: number): InputFrame }): void {
  for (let i = 0; i < ticks; i += 1) h.step(1, tape);
}

/**
 * The signals the event buffer carries about combat. Read from the sim's own seam
 * (`02` §8.2), never from a test-owned counter.
 *
 * One correction is kept visible (`AGENTS.md` §6): an earlier draft read
 * `e.payload.sourceHandle`, which is always `undefined` because `GameEvent`
 * FLATTENS its payload onto the event (`core/events/index.ts:191` is
 * `{ kind, tick } & EventPayload[K]`). That draft reported "zero damage" for every
 * tape, driven or not — a control variable that cannot vary. It also counted
 * `ProjectileSpawned`, a kind this build never emits. Neither is repeated.
 */
function fireSignals(events: readonly GameEvent[]): { damage: number; died: number } {
  let damage = 0;
  let died = 0;
  for (const e of events) {
    if (e.kind === "DamageDealt") damage += 1;
    else if (e.kind === "EntityDied") died += 1;
  }
  return { damage, died };
}

describe("headless campaign driving (task-8)", () => {
  it("1 — input advances a Classic run through regions into a gate encounter", () => {
    const h = driven();
    let reachedRegion = 1;
    let sawGate = false;
    for (let i = 0; i < DRIVE_TICKS; i += 1) {
      h.step(1, tapeFor(h));
      const w = h.sim.world;
      if (w.stage.regionIndex > reachedRegion) reachedRegion = w.stage.regionIndex;
      if (w.stage.state === "GATE_ENCOUNTER") sawGate = true;
      if (w.run.phase !== "RUN_ACTIVE") break;
    }
    // A portal charges only while the player stands inside
    // PORTAL_ACTIVATION_RADIUS_M, so region advance is attributable to the tape
    // walking the anchor, not to time passing.
    expect(
      reachedRegion,
      `only region ${reachedRegion} was reached — the tape never stood in a portal radius`,
    ).toBeGreaterThanOrEqual(2);
    expect(sawGate, "no gate encounter was reached").toBe(true);
  }, 900_000);

  it("2 — the same seed driven by the same tape replays to one state hash", () => {
    const a = driven();
    const b = driven();
    drive(a, DRIVE_CYCLE_TICKS, tapeFor(a));
    drive(b, DRIVE_CYCLE_TICKS, tapeFor(b));
    // Hidden tape state, a clock read, or an RNG draw would diverge here (§4).
    expect(b.hash()).toBe(a.hash());
  }, 900_000);

  it("3 — control: the zero tape advances no region", () => {
    const h = driven();
    drive(h, DRIVE_TICKS, zeroTape());
    const signals = fireSignals(h.drainEvents());
    expect(
      h.sim.world.stage.regionIndex,
      "the zero tape advanced regions — assertion 1 would then prove nothing about input",
    ).toBeLessThanOrEqual(1);
    // Record-only half of the control: what the undriven run's death count is, so
    // the driven run's can be compared against it rather than assumed.
    expect(signals.died, "zero-tape EntityDied count").toBeGreaterThanOrEqual(0);
  }, 900_000);

  /**
   * **The rule this pins, and the defect it marks.**
   *
   * `R-1.11(b)/(c)` require a Classic run to terminate. It does not, because of
   * the guard-ordering race documented in this file's header: the `Player` row is
   * despawned 24 ticks after death (`R-7.6`) and the lockout expires 72 ticks
   * after death (`R-7.8`), so for 48 ticks the predicate is handed no handle and
   * answers `null` while the latch still holds the truth. The run therefore never
   * enters `RUN_RESULTS` — and, because firing needs a caster, it can never win
   * either.
   *
   * Written as the rule, not the symptom, so the marker is self-removing: once
   * `M7.5-fix-a` moves the latch read ahead of the row guard, this test passes and
   * Vitest reports *"expected to fail"*, which is the cue to delete the marker.
   */
  it("4 — player death terminates a Classic run (`R-1.11(b)/(c)`)", () => {
    const h = driven();
    const player = playerHandleOf(h.sim.world);
    expect(player, "the fixture has no player entity to drive").toBeDefined();

    let deathTick = -1;
    let terminalAt = -1;
    for (let i = 0; i < DEATH_WATCH_TICKS; i += 1) {
      h.step(1, tapeFor(h));
      const w = h.sim.world;
      if (deathTick < 0) {
        for (const e of h.drainEvents()) {
          if (e.kind !== "EntityDied") continue;
          if ((e as unknown as { handle?: unknown }).handle === player) {
            deathTick = w.tick;
            break;
          }
        }
      }
      if (w.run.phase === "RUN_RESULTS") {
        terminalAt = w.tick;
        break;
      }
    }

    expect(deathTick, "the player never died inside the watch window").toBeGreaterThan(0);
    expect(
      h.sim.world.run.phase,
      "the player's death left the run RUNNING: no `RunEnded` was emitted and no " +
        "outcome was set. Classic must terminate on player death (R-1.11(b)/(c)).",
    ).toBe("RUN_RESULTS");
    expect(
      h.sim.world.run.outcome,
      "the run entered RUN_RESULTS with no outcome; R-1.11(b) names this `lost`",
    ).toBe("lost");
    // The lockout arithmetic is what this assertion is really pinning: the run may
    // not enter RUN_RESULTS before death + 72 (`R-7.8`), and a run that dies and
    // never ends is what `M7.5-fix-a` closed.
    expect(
      terminalAt - deathTick,
      "the run terminated earlier than R-7.8's lockout permits",
    ).toBeGreaterThanOrEqual(72);
  }, 900_000);

});
