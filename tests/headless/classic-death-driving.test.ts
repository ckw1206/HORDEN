/**
 * Headless **Classic death driving** — the acceptance observable for `R-1.11(b)`.
 *
 * Live driving of a real Classic run exposes the defect this test guards
 * against, if the run-termination predicate consults the `Player` row before the
 * latch:
 *
 * | tick | event |
 * |---|---|
 * | death | `EntityDied handle=1` — the player |
 * | death + 24 | `EntityDespawned handle=1` — the `Player` store drops to **0 rows** |
 * | death + 24 onward | `phase=RUN_ACTIVE`, `outcome=null`, forever |
 *
 * `R-7.6`'s despawn (24 ticks) lands **48 ticks before** `R-7.8`'s lockout (72
 * ticks) expires, and the predicate consulted the row before the latch — so every
 * death, every seed, left the run alive. `sim/session/run-termination`'s
 * `playerDeathTick` therefore reads the latch first, so the answer comes from the record,
 * not from a handle that no longer exists.
 *
 * ## What this file proves
 *
 * A **real driven Classic run** — fixture content, the sanctioned `campaignTape`
 * input seam (never a state write), seed `0xc1a5_51c0`, the same basis
 * `campaign-driving.test.ts` measures — in which the player is killed by ordinary
 * enemy contact and the run then enters `RUN_RESULTS` with a non-null outcome,
 * **at or after death + 72 and never before**. Both halves matter: "at/after" is
 * the fix firing; "never before" is `R-7.8`'s lockout still respected.
 *
 * And because the run is verified to end while the `Player` store still has zero
 * rows (the despawn is `R-7.6`'s and completes long before the lockout), the
 * ending is only reachable through the latch — the handle is gone.
 *
 * ## Non-vacuity
 *
 * The mutation that restores the row guard ahead of the
 * latch read makes this test fail; the unit-level twin in
 * `tests/unit/session/run-termination.test.ts` fails under it too. Under that
 * mutation this file's assertions are unreachable on ANY seed (the trace above),
 * which is the strongest negative direction this tree can offer.
 */

import { describe, it, expect } from "vitest";
import { makeSim, type SimHarness } from "../harness/make-sim";
import { createFixtureSpec } from "../harness/content-fixture";
import { campaignTape } from "../harness/driving-tape";
import { playerHandleOf } from "@/sim/player/player-entity";
import { PLAYER_DEATH_LOCKOUT_TICKS } from "@/sim/session";
import type { InputFrame } from "@/core/input";

/** The same deterministic basis `campaign-driving.test.ts` measures. */
const SEED = 0xc1a5_51c0;

/**
 * Watch window for the natural death. Measured on this seed/tape/content: the
 * player dies at tick 6127; 9,000 is the window the
 * existing `DEATH_WATCH_TICKS` already uses.
 */
const DEATH_WATCH_TICKS = 9000;

/** Ticks allowed after the lockout for the transition to be observed. */
const TERMINATE_GRACE_TICKS = 200;

function driven(): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: SEED,
    mode: "classic",
    creatureId: "emberling",
    difficulty: "Normal",
    answerLevelUps: true,
  });
}

/**
 * The session phases of a run that has not ended (`R-1.14`): live play, and the
 * level-up screen a kill can open (`R-9.8`). `answerLevelUps` answers each screen
 * with a skip, standing in for the level-up UI the sim does not have yet.
 */
const LIVE_PHASES: readonly string[] = ["RUN_ACTIVE", "LEVEL_UP"];

/** The tape reads the live world, so it closes over its own harness. */
function tapeFor(h: SimHarness): { at(seq: number): InputFrame } {
  return campaignTape(
    () => ({ x: h.sim.world.progression.playerX, z: h.sim.world.progression.playerZ }),
    h.sim,
  );
}

describe("M7.5-fix-a — player death terminates a driven Classic run (R-1.11(b))", () => {
  it(
    "a driven Classic run whose player dies reaches RUN_RESULTS with an outcome, " +
      "not before death + 72 and not never",
    () => {
      const h = driven();
      const tape = tapeFor(h);
      const player = playerHandleOf(h.sim.world);
      expect(player, "the fixture has no player entity to drive").toBeDefined();

      // --- phase 1: drive until the player dies of ordinary enemy contact.
      let deathTick = -1;
      for (let i = 0; i < DEATH_WATCH_TICKS && deathTick < 0; i += 1) {
        h.step(1, tape);
        for (const e of h.drainEvents()) {
          if (e.kind === "EntityDied" && (e as unknown as { handle?: unknown }).handle === player) {
            deathTick = e.tick;
          }
        }
        expect(LIVE_PHASES, "run ended before the player died").toContain(h.sim.world.run.phase);
      }
      expect(deathTick, "the player never died inside the watch window").toBeGreaterThan(0);

      // --- phase 2: inside the lockout the run must still be running, EVERY tick,
      // right up to death + 71. The despawn (`Player` store → 0 rows at +24) lands
      // inside this window: it is exactly the window a row-first guard answers `null`
      // in, so the row must be gone here while the phase says RUNNING.
      while (h.sim.world.tick < deathTick + PLAYER_DEATH_LOCKOUT_TICKS - 1) {
        h.step(1, tape);
        h.drainEvents();
        expect(LIVE_PHASES, `terminated before tick ${deathTick + 72}`).toContain(
          h.sim.world.run.phase,
        );
        expect(h.sim.world.run.outcome).toBeNull();
      }

      // The handle must already be gone at death + 71 (despawn was +24), so the
      // `RUN_ACTIVE` above is NOT "the predicate saw a live handle" — the only
      // way this run can now end is by answering from the latch.
      expect(
        playerHandleOf(h.sim.world),
        "player row had not despawned by death+71",
      ).toBeUndefined();

      // --- phase 3: the transition itself, at or immediately after death + 72.
      let endTick = -1;
      const deadline = deathTick + PLAYER_DEATH_LOCKOUT_TICKS + TERMINATE_GRACE_TICKS;
      while (h.sim.world.tick < deadline) {
        h.step(1, tape);
        h.drainEvents();
        if (h.sim.world.run.phase === "RUN_RESULTS") {
          endTick = h.sim.world.tick;
          break;
        }
      }
      expect(endTick, `run never terminated after death at ${deathTick}`).toBeGreaterThan(0);
      expect(endTick).toBeGreaterThanOrEqual(deathTick + PLAYER_DEATH_LOCKOUT_TICKS);

      // The observable: `RUN_RESULTS`, a non-null outcome, and the `failure`
      // vocabulary of R-1.11(b) — in a run that really ran.
      expect(h.sim.world.run.phase).toBe("RUN_RESULTS");
      expect(h.sim.world.run.outcome).toBe("lost");

      // `R-7.8`'s lockout is measured from the death tick: the RunEnded event
      // carries the ending tick; with the lockout honoured exactly, the first
      // legal ending tick is death + 72 and it may lag by at most the grace.
      // (Events were drained per tick above; re-read via the frozen payload.)
      const result = h.sim.terminationScratch.result as { outcome: string } | null;
      if (result === null) throw new Error("no RunResult payload was built on the ending tick");
      expect(result.outcome).toBe("failure");

      // And the ending happened with the `Player` store empty — proof it was the
      // latch, not a handle, that answered.
      expect(playerHandleOf(h.sim.world)).toBeUndefined();
    },
    900_000,
  );
});
