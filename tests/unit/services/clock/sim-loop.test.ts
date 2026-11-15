import { describe, expect, it, vi } from "vitest";
import { TICKS_PER_SECOND } from "@/core/time";
import type { InputFrame } from "@/core/input";
import type { SessionPhase } from "@/core/content-enums";
import {
  MAX_SUB_STEPS,
  createSimLoop,
  type SessionControl,
  type SimLoopStepInput,
} from "@/services/clock/index";

// These tests pin the accumulator rules of `02` §3.1 against the rulebook:
// R-14.1 (fixed step), R-14.2 (clamp + discard-never-carry), R-14.6 (input
// latch), R-14.5/R-18.10 (visibilitychange). They assert observable behaviour,
// not an implementation shape: deleting the discard reset turns the "discards"
// case red (see the report's red run).
const TICK_DURATION = 1 / TICKS_PER_SECOND;

function frame(seq = 0): InputFrame {
  return { move: { x: 0, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq };
}

/**
 * A test double for the session seam (R-14.5, R-18.10). It records the phase
 * and whether `forcePause` was called; the real FSM is `sim/session`'s, and the
 * driver's obligation is only to call `forcePause` for the live phases.
 */
function stubSession(initial: SessionPhase): SessionControl & { paused: boolean } {
  const s = {
    phase: initial,
    paused: false,
    forcePause(): void {
      s.paused = true;
      s.phase = "PAUSED";
    },
  };
  return s;
}

/** Build a loop whose step callback records the input it was handed each tick. */
function recordingLoop(session?: ReturnType<typeof stubSession>) {
  const seen: SimLoopStepInput[] = [];
  const loop = createSimLoop({
    step: (dtTicks, input) => seen.push({ dtTicks, input }),
    ...(session ? { session } : {}),
  });
  return { loop, seen };
}

describe("services/clock/sim-loop — accumulator (R-14.1, R-14.2)", () => {
  it("runs no ticks for a sub-tick frame and keeps the leftover in the accumulator", () => {
    const { loop, seen } = recordingLoop();
    loop.frame(TICK_DURATION * 0.5, frame());
    expect(seen).toHaveLength(0);
    expect(loop.accumulator).toBeCloseTo(TICK_DURATION * 0.5, 12);
  });

  it("R-14.1: runs exactly n = floor(accumulator / tickDuration) whole ticks", () => {
    const { loop, seen } = recordingLoop();
    loop.frame(TICK_DURATION * 3, frame());
    expect(seen).toHaveLength(3);
    // Whole ticks consume their time: the leftover is strictly under one tick.
    expect(loop.accumulator).toBeGreaterThanOrEqual(0);
    expect(loop.accumulator).toBeLessThan(TICK_DURATION);
  });

  it("R-14.2: clamps an over-long frame to exactly MAX_SUB_STEPS ticks and DISCARDS the excess", () => {
    const { loop, seen } = recordingLoop();
    loop.frame(TICK_DURATION * 100, frame());
    expect(seen).toHaveLength(MAX_SUB_STEPS);
    // Discard-never-carry: the accumulator is reset for that frame (R-14.2).
    expect(loop.accumulator).toBe(0);
  });

  it("R-14.2: does not let the NEXT frame inherit clamped debt (a fresh frame starts clean)", () => {
    const { loop, seen } = recordingLoop();
    loop.frame(TICK_DURATION * 100, frame()); // clamped, excess discarded
    seen.length = 0;
    // A subsequent sub-tick frame must run zero ticks: no banked debt survives.
    loop.frame(TICK_DURATION * 0.5, frame());
    expect(seen).toHaveLength(0);
    expect(loop.accumulator).toBeCloseTo(TICK_DURATION * 0.5, 12);
  });

  it("R-14.2: a frame of exactly MAX_SUB_STEPS ticks plus a fraction is NOT clamped; one tick more is", () => {
    const within = recordingLoop();
    within.loop.frame(TICK_DURATION * (MAX_SUB_STEPS + 0.5), frame());
    expect(within.seen).toHaveLength(MAX_SUB_STEPS);
    // n == MAX_SUB_STEPS is legal, so its sub-tick remainder is carried, not discarded.
    expect(within.loop.accumulator).toBeCloseTo(TICK_DURATION * 0.5, 12);

    const beyond = recordingLoop();
    beyond.loop.frame(TICK_DURATION * (MAX_SUB_STEPS + 1.5), frame());
    expect(beyond.seen).toHaveLength(MAX_SUB_STEPS);
    expect(beyond.loop.accumulator).toBe(0);
  });

  it("recomputes n per frame with no per-frame state beyond the accumulator", () => {
    const { loop, seen } = recordingLoop();
    loop.frame(TICK_DURATION * 2, frame());
    loop.frame(TICK_DURATION * 2, frame());
    loop.frame(TICK_DURATION * 2, frame());
    expect(seen).toHaveLength(6);
  });

  it("reports alpha in [0,1) as accumulator / tickDuration (R-2.12)", () => {
    const { loop } = recordingLoop();
    loop.frame(TICK_DURATION * 1.5, frame());
    expect(loop.alpha).toBeGreaterThanOrEqual(0);
    expect(loop.alpha).toBeLessThan(1);
    expect(loop.alpha).toBeCloseTo(0.5, 12);

    // Across many frames of varied length the invariant must always hold,
    // including the clamped frames where the accumulator is reset to 0.
    for (let i = 0; i < 500; i += 1) {
      loop.frame((i % 7) * TICK_DURATION * 0.7, frame());
      expect(loop.alpha).toBeGreaterThanOrEqual(0);
      expect(loop.alpha).toBeLessThan(1);
    }
  });
});

describe("services/clock/sim-loop — input latch (R-14.6)", () => {
  it("hands the same latched frame to every tick it runs in the frame", () => {
    const { loop, seen } = recordingLoop();
    const f = frame(7);
    loop.frame(TICK_DURATION * 3, f);
    expect(seen).toHaveLength(3);
    for (const s of seen) {
      expect(s.input).toBe(f);
      // dtTicks is exactly 1 whole tick per step (R-14.12).
      expect(s.dtTicks).toBe(1);
    }
  });
});

describe("services/clock/sim-loop — the stepped-tick count it returns (R-14.12, R-18.2)", () => {
  it("returns 0 for a frame that steps no tick: a zero delta, or less than one whole tick (R-1.1)", () => {
    const { loop, seen } = recordingLoop();
    expect(loop.frame(0, frame())).toBe(0);
    expect(loop.frame(TICK_DURATION * 0.5, frame())).toBe(0);
    expect(seen).toHaveLength(0);
  });

  it("returns the frame's whole-tick count, with carried remainders counted once (R-14.12)", () => {
    const { loop } = recordingLoop();
    expect(loop.frame(TICK_DURATION * 3, frame())).toBe(3);
    expect(loop.frame(TICK_DURATION * 1.5, frame())).toBe(1);
    // The half-tick remainder carried into the 0.6 frame makes 1.1 ticks: one step.
    expect(loop.frame(TICK_DURATION * 0.6, frame())).toBe(1);
    expect(loop.frame(TICK_DURATION * 0.1, frame())).toBe(0);
  });

  it("returns the post-clamp count on a clamped frame, never the raw whole-tick count (R-14.2)", () => {
    const { loop, seen } = recordingLoop();
    expect(loop.frame(TICK_DURATION * 100, frame())).toBe(MAX_SUB_STEPS);
    expect(seen).toHaveLength(MAX_SUB_STEPS);
  });

  it("returns 0 on a disposed loop: it steps no tick", () => {
    const { loop, seen } = recordingLoop();
    loop.dispose();
    expect(loop.frame(TICK_DURATION * 2, frame())).toBe(0);
    expect(seen).toHaveLength(0);
  });
});

describe("services/clock/sim-loop — visibilitychange (R-14.5, R-18.10, R-18.9)", () => {
  it("R-14.5: force-enters PAUSED from RUN_ACTIVE while hidden and stays PAUSED on return", () => {
    const session = stubSession("RUN_ACTIVE");
    const { loop } = recordingLoop(session);
    loop.frame(TICK_DURATION, frame()); // some accumulator residue
    loop.onVisibilityChange(true);
    expect(session.phase).toBe("PAUSED");
    expect(session.paused).toBe(true);
    loop.onVisibilityChange(false);
    expect(session.phase).toBe("PAUSED"); // user must resume (02 §3.3)
    // On return the accumulator is reset to 0 — no banked real time (R-14.5).
    expect(loop.accumulator).toBe(0);
  });

  it("stays LEVEL_UP and does not force a pause when hidden mid-level-up (R-18.10)", () => {
    const session = stubSession("LEVEL_UP");
    const { loop } = recordingLoop(session);
    loop.frame(TICK_DURATION * 1.5, frame());
    loop.onVisibilityChange(true);
    expect(session.phase).toBe("LEVEL_UP");
    expect(session.paused).toBe(false);
    loop.onVisibilityChange(false);
    expect(loop.accumulator).toBe(0);
  });

  it("forces PAUSED from BOSS_INTRO and leaves PAUSED/RUN_RESULTS unchanged", () => {
    const boss = stubSession("BOSS_INTRO");
    const { loop: bossLoop } = recordingLoop(boss);
    bossLoop.onVisibilityChange(true);
    expect(boss.phase).toBe("PAUSED");

    for (const phase of ["PAUSED", "RUN_RESULTS"] as const) {
      const s = stubSession(phase);
      const { loop } = recordingLoop(s);
      loop.onVisibilityChange(true);
      expect(s.phase).toBe(phase);
      expect(s.paused).toBe(false);
    }
  });

  it("clears the accumulator when the session leaves RUN_ACTIVE (R-18.9)", () => {
    const session = stubSession("RUN_ACTIVE");
    const { loop } = recordingLoop(session);
    loop.frame(TICK_DURATION * 1.5, frame());
    expect(loop.accumulator).toBeGreaterThan(0);
    loop.onVisibilityChange(true);
    expect(loop.accumulator).toBe(0);
  });
});

describe("services/clock/sim-loop — pause (R-14.9)", () => {
  it("R-14.9: resuming after a pause banks no paused time, so the first frame runs only its own ticks", () => {
    const session = stubSession("RUN_ACTIVE");
    const { loop, seen } = recordingLoop(session);
    loop.frame(TICK_DURATION * 1.5, frame()); // one tick, 0.5 tick of residue
    seen.length = 0;

    loop.onVisibilityChange(true); // pause
    loop.onVisibilityChange(false); // resume
    expect(loop.accumulator).toBe(0);

    // 0.6 tick: with the 0.5-tick residue banked this would be 1.1 ticks and run one.
    loop.frame(TICK_DURATION * 0.6, frame());
    expect(seen).toHaveLength(0);
  });

  it("R-14.9: a long wall-clock gap spent paused never becomes more than MAX_SUB_STEPS catch-up ticks", () => {
    const session = stubSession("RUN_ACTIVE");
    const { loop, seen } = recordingLoop(session);
    loop.onVisibilityChange(true);
    loop.onVisibilityChange(false);
    loop.frame(60, frame()); // a minute of wall time arrives as one frame delta
    expect(seen).toHaveLength(MAX_SUB_STEPS);
    expect(loop.accumulator).toBe(0);
  });
});

describe("services/clock/sim-loop — disposal", () => {
  it("stops ticking after dispose", () => {
    const { loop, seen } = recordingLoop();
    loop.frame(TICK_DURATION * 2, frame());
    expect(seen).toHaveLength(2);
    loop.dispose();
    loop.frame(TICK_DURATION * 2, frame());
    expect(seen).toHaveLength(2);
  });

  it("does not advance sim state on a rejected (non-finite/negative) frame delta", () => {
    const stepSpy = vi.fn();
    const loop = createSimLoop({ step: stepSpy });
    expect(() => loop.frame(Number.NaN, frame())).toThrow(RangeError);
    expect(() => loop.frame(-TICK_DURATION, frame())).toThrow(RangeError);
    expect(stepSpy).not.toHaveBeenCalled();
  });
});

// Compile-time check that `SessionPhase` is the rulebook's union (R-1.14).
const _phase: SessionPhase = "RUN_ACTIVE";
void _phase;
