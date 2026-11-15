/**
 * The zero-tick handoff end to end: a rising edge latched on a rendered frame
 * that stepped no tick still reaches exactly one tick. Rules protected: R-18.2
 * (a `pressed` bit is consumed by exactly one tick), R-14.6 (every tick of a
 * frame reads that frame's one latched input), R-14.12 (`dtTicks` = 1), R-1.1
 * (the fixed 60 Hz tick — here fed by a 120 Hz display, whose alternating
 * frames step no tick at all).
 *
 * Real modules only: the input service, the fixed-timestep loop, and the sim's
 * per-`seq` edge dedupe, wired as the run driver wires them — sample, hand the
 * latched frame to the loop, report the loop's stepped-tick count back.
 */
import { describe, expect, it } from "vitest";
import { INPUT_BUTTON } from "@/core/input";
import { createInputService } from "@/services/input";
import { TICK_DURATION, createSimLoop } from "@/services/clock";
import { takeEdgesForTick, type InputEdgeScratch } from "@/sim/input-edges";

// A 120 Hz display feeding the 60 Hz sim: every other rendered frame holds no
// whole tick in the accumulator and steps zero ticks (R-1.1).
const DISPLAY_FRAME = TICK_DURATION / 2;

class FakeWindow extends EventTarget {}

class FakeDocument extends EventTarget {
  pointerLockElement: unknown = null;
  hidden = false;
  readonly defaultView: FakeWindow = new FakeWindow();
  exitPointerLock(): void {
    this.pointerLockElement = null;
  }
}

class FakeElement extends EventTarget {
  constructor(readonly ownerDocument: FakeDocument) {
    super();
  }
  focus(): void {}
}

function makeRig() {
  const doc = new FakeDocument();
  const el = new FakeElement(doc);
  const input = createInputService({
    target: el as unknown as HTMLElement,
    onPauseRequest: () => undefined,
  });
  // Gameplay keys are live only in a live phase (`08` §10.1).
  input.setSessionPhase("RUN_ACTIVE");
  // What a `sim` system consumes per tick: the dedupe that hands each bit to
  // the first tick reading the frame and to no later one (R-18.2).
  const scratch: InputEdgeScratch = { lastSeqKey: 0 };
  const edgesPerTick: number[] = [];
  const loop = createSimLoop({
    step: (dtTicks, latched) => {
      expect(dtTicks).toBe(1); // R-14.12
      edgesPerTick.push(takeEdgesForTick(scratch, latched));
    },
  });
  return {
    edgesPerTick,
    /** One rendered frame, wired the way the run driver wires it (R-14.6). */
    drive(seconds: number): void {
      const latched = input.sampleFrame();
      input.noteTicksStepped(loop.frame(seconds, latched));
    },
    pressJump(): void {
      const e = new Event("keydown", { cancelable: true });
      Object.assign(e, {
        code: "Space",
        repeat: false,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
      });
      doc.dispatchEvent(e);
    },
  };
}

describe("a press latched on a zero-tick frame reaches exactly one tick (R-18.2, R-14.6, R-1.1)", () => {
  it("a jump latched on a 120 Hz frame that stepped no tick is taken once when the next tick runs", () => {
    const r = makeRig();
    r.drive(0); // the driver's first frame: no real time has passed, zero ticks

    r.pressJump();
    r.drive(DISPLAY_FRAME); // zero-tick frame: no tick ran, so nothing read the press
    expect(r.edgesPerTick).toEqual([]);

    r.drive(DISPLAY_FRAME); // the carry makes a whole tick: the re-offered edge arrives
    expect(r.edgesPerTick).toEqual([INPUT_BUTTON.JUMP]);

    // No later frame sees the edge again.
    for (let i = 0; i < 8; i += 1) r.drive(DISPLAY_FRAME);
    expect(r.edgesPerTick.filter((e) => (e & INPUT_BUTTON.JUMP) !== 0)).toHaveLength(1);
  });

  it("a re-offered edge landing in a multi-tick frame is taken by that frame's first tick only (R-14.6)", () => {
    const r = makeRig();
    r.drive(0);
    r.pressJump();
    r.drive(TICK_DURATION * 0.4); // zero ticks: the press returns to the service
    expect(r.edgesPerTick).toEqual([]);
    // 3.3 ticks carried: three ticks share the one re-offered frame (R-14.6),
    // and only the first may take the edge (R-18.2).
    r.drive(TICK_DURATION * 2.9);
    expect(r.edgesPerTick).toEqual([INPUT_BUTTON.JUMP, 0, 0]);
  });

  it("a press outlives as many zero-tick frames as the display needs before the sim's next tick", () => {
    const r = makeRig();
    r.drive(0);
    r.pressJump();
    r.drive(TICK_DURATION * 0.4); // zero ticks: 0.4 of a tick carried
    r.drive(TICK_DURATION * 0.3); // zero ticks: 0.7 of a tick carried
    expect(r.edgesPerTick).toEqual([]);
    r.drive(TICK_DURATION * 0.6); // 1.3 ticks carried: the press is taken, once
    expect(r.edgesPerTick).toEqual([INPUT_BUTTON.JUMP]);
  });
});
