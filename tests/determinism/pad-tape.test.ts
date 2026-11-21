/**
 * `tests/determinism/pad-tape` — a pad-driven session replays byte-identically, and a pad
 * and a keyboard that mean the same thing give the same `InputFrame`s and the same
 * `R-16.5` hash (R-33.7, R-14.8, R-16.5; `docs/design/research/gamepad-design.md` §2.9).
 *
 * The sim sees only the `InputFrame` (R-14.8), so a pad can only move the hash through the
 * frames it produces. This file records those frames from the real input service over a
 * `FakePadSource`, replays them twice, and runs the vacuity controls the other tapes carry.
 */

import { describe, expect, it } from "vitest";
import type { InputFrame } from "@/core/input";
import { INPUT_BUTTON } from "@/core/input";
import { PAD_BUTTON } from "@/services/input";
import { makePadRig, press, release, stick, setTrigger } from "../harness/fake-pad-source";
import {
  FIX_VERSION,
  GOLDEN_RUN_SEED,
  NEUTRAL_INPUT,
  replayTape,
  type ReplayFixture,
} from "./replay-harness";

function fixtureOf(frames: readonly InputFrame[]): ReplayFixture {
  const copy = frames.map((f) => ({ ...f, move: { ...f.move } }));
  return {
    header: { runSeed: GOLDEN_RUN_SEED, contentVersion: FIX_VERSION, expectedHash: 0n },
    tape: {
      frames: copy,
      at: (seq: number) => copy.find((f) => f.seq === seq) ?? copy[copy.length - 1]!,
    },
    config: {
      mode: "classic",
      difficulty: "Normal",
      creatureId: "fix_creature",
      reduceMotion: false,
    },
  };
}

/** A scripted pad session: walk forward, jump, strafe while turning, fire the ultimate, dash. */
function recordPadSession(): InputFrame[] {
  const rig = makePadRig();
  rig.live();
  const pad = rig.source.connect();
  rig.step(2);
  stick(pad, 0, -1);
  rig.step(28);
  press(pad, PAD_BUTTON.BOTTOM);
  rig.step();
  release(pad, PAD_BUTTON.BOTTOM);
  stick(pad, 0.8, -0.3, 0.7, 0.2);
  rig.step(30);
  setTrigger(pad, PAD_BUTTON.RIGHT_TRIGGER, 1);
  rig.step();
  setTrigger(pad, PAD_BUTTON.RIGHT_TRIGGER, 0);
  press(pad, PAD_BUTTON.RIGHT_BUMPER);
  rig.step(2);
  release(pad, PAD_BUTTON.RIGHT_BUMPER);
  stick(pad, 0, 0);
  rig.step(20);
  return rig.frames;
}

describe("pad tape (R-14.8, R-16.5)", () => {
  it("R-14.8: the scripted pad session produces frames with moves, edges and a turning camera", () => {
    const frames = recordPadSession();
    expect(frames.some((f) => f.move.y > 0)).toBe(true);
    expect(frames.some((f) => (f.pressed & INPUT_BUTTON.JUMP) !== 0)).toBe(true);
    expect(frames.some((f) => (f.pressed & INPUT_BUTTON.ULTIMATE) !== 0)).toBe(true);
    expect(frames.some((f) => (f.pressed & INPUT_BUTTON.DASH) !== 0)).toBe(true);
    // The right stick was pushed right, which turns the view right: yaw falls (`09` §5.3).
    expect(frames[frames.length - 1]!.aimYaw).toBeLessThan(0);
  });

  it("R-16.5: two recordings of the pad session are the same tape, and two replays hash identically", () => {
    const a = recordPadSession();
    const b = recordPadSession();
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    const runA = replayTape(fixtureOf(a));
    const runB = replayTape(fixtureOf(b));
    expect(runB.hash).toBe(runA.hash);
    expect(runA.ticks).toBe(a.length);
  });

  it("R-16.5: the vacuity controls: a mutated pad frame and a neutral tape both hash differently", () => {
    const frames = recordPadSession();
    const base = replayTape(fixtureOf(frames)).hash;
    const mutated = frames.map((f) => ({ ...f, move: { ...f.move } }));
    const at = mutated.findIndex((f) => f.move.y > 0);
    mutated[at]!.move = { x: -mutated[at]!.move.y, y: 0 };
    mutated[at + 1]!.move = { x: -1, y: 0 };
    expect(replayTape(fixtureOf(mutated)).hash).not.toBe(base);
    const neutral = frames.map((f) => ({ ...NEUTRAL_INPUT, seq: f.seq }));
    expect(replayTape(fixtureOf(neutral)).hash).not.toBe(base);
  });

  it("R-14.8: a pad and a keyboard with the same intent produce the same frames and the same hash", () => {
    const pad = makePadRig();
    pad.live();
    const padDev = pad.source.connect();
    pad.step(2);
    stick(padDev, 0, -1);
    pad.step(20);
    press(padDev, PAD_BUTTON.BOTTOM);
    pad.step();
    release(padDev, PAD_BUTTON.BOTTOM);
    stick(padDev, 1, 0);
    pad.step(20);
    stick(padDev, 0, 0);
    press(padDev, PAD_BUTTON.RIGHT_BUMPER);
    pad.step();
    release(padDev, PAD_BUTTON.RIGHT_BUMPER);
    pad.step(5);

    const keys = makePadRig();
    keys.live();
    keys.step(2);
    keys.key("KeyW");
    keys.step(20);
    keys.key("Space");
    keys.step();
    keys.keyUp("Space");
    keys.keyUp("KeyW");
    keys.key("KeyD");
    keys.step(20);
    keys.keyUp("KeyD");
    keys.key("ShiftLeft");
    keys.step();
    keys.keyUp("ShiftLeft");
    keys.step(5);

    expect(pad.frames.length).toBe(keys.frames.length);
    expect(
      pad.frames.filter((f, i) => JSON.stringify(f) !== JSON.stringify(keys.frames[i])),
    ).toEqual([]);
    expect(replayTape(fixtureOf(pad.frames)).hash).toBe(replayTape(fixtureOf(keys.frames)).hash);
  });
});
