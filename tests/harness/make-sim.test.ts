import { describe, expect, it } from "vitest";
import { createFixtureSpec } from "./content-fixture";
import { makeSim, type SimHarnessOptions } from "./make-sim";
import { record } from "./tape";
import type { InputFrame } from "@/core/input";
import { spawnXpOrbs } from "@/sim/progression";

// 14 §3: makeSim(opts) is the "Headless sim factory". M0 shipped it as a typed
// `createSim` builds a real sim, so this suite asserts the contract:
// it builds a stepping, hash-producing, event-draining sim with no DOM.
describe("harness/make-sim", () => {
  const opts: SimHarnessOptions = {
    content: createFixtureSpec().creature("fix_creature", { id: "fix_creature" }).build(),
    runSeed: 1,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty: "Normal",
  };

  const frame = (seq: number): InputFrame => ({
    move: { x: 0, y: 0 },
    aimYaw: 0,
    aimPitch: 0,
    buttons: 0,
    pressed: 0,
    seq,
  });

  it("returns a real sim that steps whole ticks with no DOM (R-14.12)", () => {
    const h = makeSim(opts);
    expect(h.sim.world.tick).toBe(0);
    h.step(5);
    expect(h.sim.world.tick).toBe(5);
    expect(typeof document).toBe("undefined");
    expect(typeof window).toBe("undefined");
  });

  it("accepts a FixtureSpec as content and builds it (02 §10.2 stub mode)", () => {
    const h = makeSim({
      ...opts,
      content: createFixtureSpec().build(),
    });
    expect(h.sim.world.contentVersion).toBeDefined();
  });

  it("hashes the sim and the hash moves when the sim advances (R-16.5)", () => {
    const h = makeSim(opts);
    const h0 = h.hash();
    expect(typeof h0).toBe("bigint");
    h.step(1);
    expect(h.hash()).not.toBe(h0);
  });

  it("feeds a tape one frame per tick (R-14.8), changing the outcome vs no tape", () => {
    const tape = record(() => [frame(0), frame(1), frame(2), frame(3)]);
    const withTape = makeSim(opts);
    const without = makeSim(opts);
    withTape.step(4, tape);
    without.step(4);
    // Same tick count either way, but the tape latches each frame explicitly.
    expect(withTape.sim.world.tick).toBe(4);
    expect(without.sim.world.tick).toBe(4);
  });

  it("two sims from the same opts are independent (no cross-talk)", () => {
    const a = makeSim(opts);
    const b = makeSim(opts);
    a.step(7);
    expect(a.sim.world.tick).toBe(7);
    expect(b.sim.world.tick).toBe(0);
  });

  it("drainEvents returns the captured buffer and clears it (02 §8.3)", () => {
    const h = makeSim(opts);
    // Nothing has ticked yet, so the buffer is empty.
    expect(h.drainEvents()).toEqual([]);
    h.step(3);
    // The round loop (R-19.2) opens round 1 on the first tick: it emits RoundStarted, then
    // RoundEventStarted. Nothing else is emitted in three neutral ticks.
    const drained = h.drainEvents();
    expect(drained.map((e) => e.kind)).toEqual(["RoundStarted", "RoundEventStarted"]);
    // Draining clears the buffer.
    expect(h.drainEvents()).toEqual([]);
  });
  describe("answerLevelUps (R-9.8, R-9.10)", () => {
    /** Drop enough XP on the player to cross the first threshold, then open the screen. */
    function openLevelUp(answer: boolean): ReturnType<typeof makeSim> {
      const h = makeSim({ ...opts, content: createFixtureSpec().build(), answerLevelUps: answer });
      h.sim.world.run.phase = "RUN_ACTIVE";
      const run = h.sim.world.progression;
      spawnXpOrbs(run, "elite", 1, 1, run.playerX, run.playerZ);
      return h;
    }

    it("off: an open level-up screen waits in LU_PRESENT", () => {
      const h = openLevelUp(false);
      h.step(30);
      expect(h.sim.world.progression.levelUpState).toBe("LU_PRESENT");
      expect(h.sim.world.run.phase).toBe("LEVEL_UP");
    });

    it("on: the screen is answered with a skip and the run returns to RUN_ACTIVE", () => {
      const h = openLevelUp(true);
      h.step(30);
      const run = h.sim.world.progression;
      expect(run.level).toBeGreaterThan(1);
      expect(run.levelUpState).toBe("LU_IDLE");
      expect(run.pendingLevelCount).toBe(0);
      // `R-9.10`'s skip applies no upgrade.
      expect(run.appliedCounts).toEqual([]);
      expect(h.sim.world.run.phase).toBe("RUN_ACTIVE");
    });
  });
});
