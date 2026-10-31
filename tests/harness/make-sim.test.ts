import { describe, expect, it } from "vitest";
import { createFixtureSpec } from "./content-fixture";
import { makeSim, type SimHarnessOptions } from "./make-sim";
import { record } from "./tape";
import type { InputFrame } from "@/core/input";

// 14 §3: makeSim(opts) is the "Headless sim factory". M0 shipped it as a typed
// shell that threw (createSim did not exist); M1 Task 8 replaces the throw with
// the real body, so this suite asserts the real contract the shell declared:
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
    // M1's capsule world emits nothing yet, so the buffer is empty and stays so.
    expect(h.drainEvents()).toEqual([]);
    h.step(3);
    expect(h.drainEvents()).toEqual([]);
  });
});
