/**
 * `R-3.1` / `R-3.2` — the player's ground speed and acceleration, measured per
 * tick from the position `PlayerMovementSystem` writes.
 *
 * Speed on tick `n` is `(position[n] - position[n-1]) × TICKS_PER_SECOND`; the
 * arena is open enough that no wall clamp interferes within these runs. The
 * system's rate constants are not exported, so the literals below are this
 * file's pin of `R-3.1`/`R-3.2`'s numbers; each expected value is the rule's own
 * arithmetic (`rate / 60`), so a changed rate in the system fails here.
 */
import { describe, expect, it } from "vitest";
import type { InputFrame } from "@/core/input";
import { TICKS_PER_SECOND } from "@/core/time";
import { PLAYER_MAX_SPEED_CAP_MPS, PLAYER_MAX_SPEED_MPS } from "@/sim/systems/movement-system";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim, type SimHarness } from "../../harness/make-sim";

/** R-3.2 rates, m/s². */
const ACCEL = 42;
const DECEL = 34;
const FRICTION = 26;
/** R-3.1 base speed, m/s. */
const MAX_SPEED = 6;

function classic(): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: 0xc1a5_51c0,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty: "Normal",
  });
}

function frame(moveY: number, seq: number): InputFrame {
  return { move: { x: 0, y: moveY }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq };
}

/** Step one tick with `moveY` input and return the forward (+Z) speed it produced. */
function stepSpeed(h: SimHarness, moveY: number): number {
  const p = h.sim.world.progression;
  const before = p.playerZ;
  h.step(1, { at: (seq) => frame(moveY, seq) });
  return (p.playerZ - before) * TICKS_PER_SECOND;
}

/** Drive forward until the speed has saturated; returns the saturated speed. */
function reachFullSpeed(h: SimHarness): number {
  let speed = 0;
  for (let i = 0; i < 30; i += 1) speed = stepSpeed(h, 1);
  return speed;
}

describe("R-3.1 base max speed", () => {
  it("R-3.1: held input saturates at 6 m/s and never exceeds it", () => {
    const h = classic();
    let peak = 0;
    for (let i = 0; i < 40; i += 1) peak = Math.max(peak, stepSpeed(h, 1));
    expect(peak).toBeCloseTo(MAX_SPEED, 9);
    expect(stepSpeed(h, 1)).toBeCloseTo(MAX_SPEED, 9);
  });

  it("R-3.1: the exported base speed is below the 14 m/s hard cap and drives the saturation speed", () => {
    expect(PLAYER_MAX_SPEED_MPS).toBe(MAX_SPEED);
    expect(PLAYER_MAX_SPEED_CAP_MPS).toBeGreaterThan(PLAYER_MAX_SPEED_MPS);
    expect(reachFullSpeed(classic())).toBeCloseTo(PLAYER_MAX_SPEED_MPS, 9);
  });
});

describe("R-3.2 ground acceleration, deceleration and friction", () => {
  it("R-3.2: from rest, speed rises by ACCEL / 60 each tick", () => {
    const h = classic();
    expect(stepSpeed(h, 1)).toBeCloseTo(ACCEL / TICKS_PER_SECOND, 9);
    expect(stepSpeed(h, 1)).toBeCloseTo((2 * ACCEL) / TICKS_PER_SECOND, 9);
    expect(stepSpeed(h, 1)).toBeCloseTo((3 * ACCEL) / TICKS_PER_SECOND, 9);
  });

  it("R-3.2: opposing input decelerates at DECEL / 60 per tick (not the acceleration rate)", () => {
    const h = classic();
    reachFullSpeed(h);
    expect(stepSpeed(h, -1)).toBeCloseTo(MAX_SPEED - DECEL / TICKS_PER_SECOND, 9);
    expect(stepSpeed(h, -1)).toBeCloseTo(MAX_SPEED - (2 * DECEL) / TICKS_PER_SECOND, 9);
  });

  it("R-3.2: with no input, speed decays at FRICTION / 60 per tick and stops exactly at zero", () => {
    const h = classic();
    reachFullSpeed(h);
    expect(stepSpeed(h, 0)).toBeCloseTo(MAX_SPEED - FRICTION / TICKS_PER_SECOND, 9);
    expect(stepSpeed(h, 0)).toBeCloseTo(MAX_SPEED - (2 * FRICTION) / TICKS_PER_SECOND, 9);

    const stopTicks = Math.ceil((MAX_SPEED * TICKS_PER_SECOND) / FRICTION);
    for (let i = 0; i < stopTicks; i += 1) stepSpeed(h, 0);
    expect(stepSpeed(h, 0)).toBe(0);
  });

  it("R-3.2: the three rates are distinct in effect (a swapped pair fails)", () => {
    const decel = classic();
    reachFullSpeed(decel);
    const slowedByInput = stepSpeed(decel, -1);

    const friction = classic();
    reachFullSpeed(friction);
    const slowedByNothing = stepSpeed(friction, 0);

    expect(slowedByNothing).toBeGreaterThan(slowedByInput);
  });
});
