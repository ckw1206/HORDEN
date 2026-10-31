import { describe, expect, it } from "vitest";
import { createRngFixture, PINNED_STATE } from "./rng-fixture";

// 14 §3 "Deterministic RNG fixture" (R-16.1, R-16.2): every test that needs
// randomness pins a stream to a fixed state. `peekState(i)`/`setState(i, s)`
// let a test assert an *exact* draw and then reset. No test ever uses an
// unseeded stream — binding rule 2.
describe("harness/rng-fixture", () => {
  it("produces the same draw for the same pinned state", () => {
    const a = createRngFixture(PINNED_STATE);
    const b = createRngFixture(PINNED_STATE);
    expect(a.nextU32()).toBe(b.nextU32());
    expect(a.nextU32()).toBe(b.nextU32());
  });

  it("peekState returns the current state without advancing it", () => {
    const rng = createRngFixture(PINNED_STATE);
    const before = rng.peekState(0);
    rng.nextU32();
    // The draw advanced the state, but the value peeked *before* the draw is the
    // pre-draw state; peeking itself must not consume a draw.
    expect(rng.peekState(0)).not.toBe(before);
    const p1 = rng.peekState(0);
    expect(rng.peekState(0)).toBe(p1);
  });

  it("setState rewinds a replayed draw to an exact value", () => {
    const rng = createRngFixture(PINNED_STATE);
    const first = rng.nextU32();
    const mid = rng.peekState(0);
    expect(rng.nextU32()).not.toBe(first);
    // Rewind to the state after the first draw and re-draw: exact round-trip.
    rng.setState(0, mid);
    expect(rng.nextU32()).not.toBe(first);
    rng.setState(0, PINNED_STATE);
    expect(rng.nextU32()).toBe(first);
  });

  it("keeps streams independent, so one stream's draws do not move another (R-16.2)", () => {
    const rng = createRngFixture(PINNED_STATE);
    const combatBefore = rng.peekState(1);
    rng.nextU32(); // stream 0
    expect(rng.peekState(1)).toBe(combatBefore);
  });

  it("nextFloat is in [0, 1) and is exactly reproducible from a pinned state", () => {
    const rng = createRngFixture(PINNED_STATE);
    for (let i = 0; i < 32; i++) {
      const f = rng.nextFloat();
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThan(1);
    }
    const replay = createRngFixture(PINNED_STATE);
    expect(replay.nextFloat()).toBe(createRngFixture(PINNED_STATE).nextFloat());
  });

  it("rejects an out-of-range stream index with a RangeError, not a generic crash", () => {
    const rng = createRngFixture(PINNED_STATE);
    // RangeError specifically: a bare TypeError from `undefined.peek()` would
    // pass a plain `toThrow()`, hiding a broken bound check.
    expect(() => rng.peekState(99)).toThrow(RangeError);
    expect(() => rng.setState(99, PINNED_STATE)).toThrow(RangeError);
  });
});
