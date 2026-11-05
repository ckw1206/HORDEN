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
 * real gameplay. **It does today.** Test 4 measures one end to end from ordinary
 * driven gameplay on the `DEATH_SEED` basis: natural death at tick 6,467, then
 * `RUN_RESULTS` with outcome `"lost"` at 6,539 — death + 72, `R-7.8`'s lockout
 * (`classic-death-driving.test.ts` pins the same replay independently, and
 * `GATE-HANG-FIX.md` §3.2 re-verified it byte-stable after the gate-tick fix).
 * Test 1 measures the campaign end: region 2 by tick ≤ 10,000 and a live
 * `GATE_ENCOUNTER` entered at tick 19,892 (`TAPE-RECLOCK.md` E6/E8; the fix's
 * 4/4 run is `GATE-HANG-FIX.md` §3.6).
 *
 * ### HISTORICAL — the state at drafting time (before `M7.5-fix-a` and the tape re-clock)
 *
 * When this file was written, a driven run could die and still never terminate.
 * Measured then, reproduced across four independent probe runs — the trace below
 * is the pre-fix state, **not** the state today:
 *
 * | tick | observation (pre-fix, historical) |
 * |---|---|
 * | 0–6455 | the player lives; a target resolves on 12,651 of 13,000 ticks |
 * | 6467 | `EntityDied handle=1` — **the player entity itself** |
 * | 6491 | `EntityDespawned handle=1` — the `Player` store drops to **0 rows** |
 * | 6491 → 140,000+ | `phase=RUN_ACTIVE`, `outcome=null`, forever — pre-fix; the latch read is fixed now and the run ends at 6,539 |
 *
 * The consequence is why this *was* the blocker, not a detail. Firing is
 * attributed to a caster, and `casterHandleFor` reads the `Player` store. Once
 * that store was empty it returned `null`, `resolveFireAim` failed, and the fire
 * loop hit `continue` (`sim/abilities/ability-system.ts:166`) — **silently**,
 * with no event, no log and no error. Measured over a driven run at drafting:
 * `planFires`'s conditions held for **5,664 ticks**, the projectile pool reported
 * `live=0` **and** `dropped=0`, and no `DamageDealt` was emitted at all. Nothing
 * the player owned could fire again, so no wave cleared, no gate boss took
 * damage, and no run could terminate.
 *
 * ### The cause was a guard ordering, not a missing wire (corrected)
 *
 * An earlier draft of this file said *"player death is not wired to `RunEnded`."*
 * **That was false and it is corrected here.** `RunTerminationSystem` is
 * registered (`sim/systems/registry.ts:235`, order 1500) and calls the predicate.
 * What failed was the order of two statements inside `playerDeathTick`
 * (`sim/session/run-termination.ts:182-185`), where
 * `if (handle === undefined) return null` guarded on the very `Player` row the
 * despawn removes — and it ran *before* the latch that exists to survive exactly
 * this. Measured from this fixture at drafting, with the latch passed in:
 *
 * ```text
 * t=6467  handle=1    predicateTick=6539(+72)  isDead=false  latch=6467
 * t=6491  handle=GONE predicateTick=NULL       isDead=false  latch=6467   ← +24
 * t=6539  handle=GONE predicateTick=NULL       isDead=false  latch=6467   ← the deadline
 * ```
 *
 * `6491 − 6467 = 24` is `R-7.6`'s `DEATH_DURATION_S = 0.4 s` (`0.4 × 60`).
 * `6539 − 6467 = 72` is `R-7.8`'s `PLAYER_DEATH_LOCKOUT_S = 1.2 s` (`1.2 × 60`).
 * So the row disappeared **48 ticks** before the predicate was allowed to answer
 * `true` — for every death and every seed **at drafting**, and `outcome` stayed
 * `null`. The latch itself worked (`latch=6467` persisted); only its read was
 * gated out, and `M7.5-fix-a` moved that read ahead of the row guard.
 *
 * The patch lived in `src/sim/session/run-termination.ts` (M6-B3 lineage) and
 * landed under the owner's authorisation as `M7.5-fix-a` — it was never this
 * task's to patch (§5, and the dispatch's `src/**` exclusion). The full
 * measurement is `docs/evidence/M7.5/JOB1-DRIVING-TEST.md` §3.
 *
 * The assertions below are what this tree supports today. Test 4 pins the
 * **closed** state as the rule it violated: it was carried `it.fails` while the
 * defect was open, the marker fired and was removed when `M7.5-fix-a` landed —
 * exactly the self-removal discipline `classic-run.test.ts`'s H1 marker follows,
 * so a known-broken state could not rot into permanent green.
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
 *
 * **Tape re-clock (`docs/evidence/M7.5/TAPE-RECLOCK.md`):** this fixture's
 * survival concession is a seed choice — `0x0f0f0f0f` **survives the whole driven
 * window** under the final 7,000/5,000 tape: alive at tick 15,000 (E6) and past
 * tick 19,500 into the region-2 gate (E8). (The earlier "death at 10,566" figure
 * was measured on the intermediate 9,600/500 tape in E4 and is superseded.) On
 * `DEATH_SEED` the same tape's first 7,000 FIGHT ticks are bit-identical to the
 * old one, so that seed's melee death at 6,467 stands unchanged. The concession
 * is the smallest legal and fully reversible: run-config level, no gameplay rule
 * reads, no production change. `classic-death-driving` keeps `0xc1a551c0` and is
 * unaffected.
 */
const SEED = 0x0f0f_0f0f;

/**
 * The death-basis seed, used only by test 4. It is `classic-death-driving`'s
 * basis: under the re-clocked tape the first 7,000 FIGHT ticks are bit-identical
 * to the old tape for this seed, so its measured natural death (6,467; run ends
 * 6,539) is still what the death-termination rule is watched against
 * (`docs/evidence/M7.5/TAPE-RECLOCK.md` E5/E6).
 */
const DEATH_SEED = 0xc1a5_51c0;

/**
 * Four full tape cycles (48,000 ticks). Measured, post tape re-clock: region 1's
 * wave clock expires at tick 9,901, the run enters region 2 by tick ≤ 10,000
 * (`TAPE-RECLOCK.md` E6) and enters `GATE_ENCOUNTER` at tick 19,892 (E8; the
 * fix's live-encounter trace is `GATE-HANG-FIX.md` §1 bug B). Two cycles (24,000)
 * would be the shortest span those numbers cite — four is kept as deliberate
 * headroom: both signals latch on first sight, so the extra cycles buy tolerance
 * to any future leg re-timing at the cost of wall time only (test 1 measures
 * 18,686 ms for the full drive, `GATE-HANG-FIX.md` §3.6).
 */
const DRIVE_TICKS = DRIVE_CYCLE_TICKS * 4;

/** Ticks driven by test 4, chosen to clear the measured death window (6,467)
 * of its `DEATH_SEED` basis. */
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

/**
 * The death-basis fixture for test 4: `DEATH_SEED` at Normal, where the player
 * is killed by ordinary enemy contact inside `DEATH_WATCH_TICKS`. Tests 1–3 use
 * the survival seed; test 4 pins the termination rule, so it watches the seed
 * whose death is measured and short.
 */
function drivenDeath(): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: DEATH_SEED,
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
   * **The rule this pins — and the defect it marks CLOSED.**
   *
   * `R-1.11(b)/(c)` require a Classic run to terminate on player death. It once
   * did not, because of the guard-ordering race the HISTORICAL section above
   * measures: the `Player` row despawns 24 ticks after death (`R-7.6`) and the
   * lockout expires 72 ticks after death (`R-7.8`), so for 48 ticks the predicate
   * was handed no handle and answered `null` while the latch still held the truth.
   * `M7.5-fix-a` moved the latch read ahead of the row guard, and this test
   * measures the closed state end to end: a natural death inside the watch
   * window, `RUN_RESULTS`, outcome `"lost"`, and termination no earlier than
   * death + 72. That last assertion is the falsifier — a termination that ignored
   * `R-7.8`'s lockout fails here even though the run "ends", and a run that never
   * ends fails the `RUN_RESULTS` read.
   */
  it("4 — player death terminates a Classic run (`R-1.11(b)/(c)`)", () => {
    const h = drivenDeath();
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
