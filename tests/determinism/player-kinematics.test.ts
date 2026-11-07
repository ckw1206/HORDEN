/**
 * `tests/determinism/player-kinematics` — `R-16.3`/`R-16.5`: the kinematic controller (`R-3.4`–
 * `R-3.10`, `R-3.14`–`R-3.17`) is a pure function of the seed and the input tape.
 *
 * - The same tape run twice gives the same hash at every tick, and the hash moves tick to tick
 *   (so the equality is not a constant).
 * - A tape whose single jump press is one tick later gives a different hash by the end, so the
 *   hash does observe the jump (the control that the tape is not ignored).
 * - A tape with a dash gives a different hash from the same tape without it.
 *
 * Fixed seed, fixed clock, the real stream factory; no wall clock.
 */
import { describe, expect, it } from "vitest";
import { INPUT_BUTTON, type InputFrame } from "@/core/input";
import { createFixtureSpec } from "../harness/content-fixture";
import { makeSim } from "../harness/make-sim";

const TICKS = 240;

function tape(jumpAt: number, dashAt: number): (seq: number) => InputFrame {
  return (seq) => {
    const jump = seq === jumpAt;
    const dash = seq === dashAt;
    const held = seq >= jumpAt && seq < jumpAt + 15;
    return {
      move: { x: seq < 120 ? 1 : 0, y: 1 },
      aimYaw: 0.3,
      aimPitch: 0,
      buttons: (held ? INPUT_BUTTON.JUMP : 0) | (dash ? INPUT_BUTTON.DASH : 0),
      pressed: (jump ? INPUT_BUTTON.JUMP : 0) | (dash ? INPUT_BUTTON.DASH : 0),
      seq,
    };
  };
}

function hashes(jumpAt: number, dashAt: number): bigint[] {
  const h = makeSim({
    content: createFixtureSpec().build(),
    runSeed: 0x5eed_0201,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty: "Normal",
  });
  const at = tape(jumpAt, dashAt);
  const out: bigint[] = [];
  for (let i = 0; i < TICKS; i += 1) {
    h.step(1, { at });
    out.push(h.hash());
  }
  return out;
}

describe("player kinematics determinism", () => {
  it("R-16.5: the same jump-and-dash tape twice hashes equal at every tick, and the hash moves", () => {
    const a = hashes(30, 70);
    const b = hashes(30, 70);
    expect(b).toEqual(a);
    expect(new Set(a).size).toBeGreaterThan(TICKS / 2);
  });

  it("R-16.5: moving the jump press by one tick changes the final hash", () => {
    expect(hashes(31, 70)[TICKS - 1]).not.toBe(hashes(30, 70)[TICKS - 1]);
  });

  it("R-16.5: removing the dash changes the final hash", () => {
    expect(hashes(30, -1)[TICKS - 1]).not.toBe(hashes(30, 70)[TICKS - 1]);
  });
});
