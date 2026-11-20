import { describe, expect, it } from "vitest";
import { PAD_BUTTON, createPadState } from "@/services/input";
import { readGamepad } from "@/services/input/pad/pad-state";
import { classifyPad } from "@/services/input/pad/pad-profile";
import { makePadRig, type FakePad } from "../../../harness/fake-pad-source";

// R-33.16: an unmapped (`mapping` "") pad in the Linux evdev order of an XInput pad (the Steam
// Input virtual pad, `28de-11ff-Microsoft X-Box 360 pad 0` in Firefox) is read through a fixed
// table into the standard positions; any other unmapped pad stays ignored (R-33.2).

const DECK_ID = "28de-11ff-Microsoft X-Box 360 pad 0";
/** Raw button order: A B X Y LB RB Back Start Guide LS RS. */
const RAW = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, BACK: 6, START: 7, GUIDE: 8, LS: 9, RS: 10 };
/** Raw axis order: LX LY LT RX RY RT HatX HatY; a trigger rests at -1. */
function rawPad(id = DECK_ID, axes = 8, buttons = 11): FakePad {
  return {
    id,
    mapping: "",
    axes: Array.from({ length: axes }, (_, i) => (i === 2 || i === 5 ? -1 : 0)),
    buttons: Array.from({ length: buttons }, () => ({ pressed: false, value: 0 })),
  };
}
const read = (pad: FakePad) => {
  const out = createPadState();
  readGamepad({ ...pad, index: 0, connected: true }, out);
  return out;
};

describe("R-33.16 unmapped XInput layout", () => {
  it("R-33.16: the raw sticks, triggers, hat and buttons land on the standard positions", () => {
    const pad = rawPad();
    pad.axes[0] = 0.25;
    pad.axes[1] = -0.5;
    pad.axes[3] = 0.75;
    pad.axes[4] = -0.125;
    let s = read(pad);
    expect(s.standard).toBe(true);
    expect([s.lx, s.ly, s.rx, s.ry]).toEqual([0.25, -0.5, 0.75, -0.125]);
    expect([s.lt, s.rt], "a trigger at rest (-1) reads 0").toEqual([0, 0]);
    expect(s.buttons).toBe(0);
    pad.axes[2] = 1;
    pad.axes[5] = 0.5;
    pad.axes[6] = 1; // hat right
    pad.axes[7] = -1; // hat up
    for (const i of [RAW.A, RAW.X, RAW.LB, RAW.BACK, RAW.START, RAW.GUIDE, RAW.RS])
      pad.buttons[i] = { pressed: true, value: 1 };
    s = read(pad);
    expect([s.lt, s.rt]).toEqual([1, 0.5]);
    const want =
      (1 << PAD_BUTTON.BOTTOM) |
      (1 << PAD_BUTTON.LEFT) |
      (1 << PAD_BUTTON.LEFT_BUMPER) |
      (1 << PAD_BUTTON.BACK) |
      (1 << PAD_BUTTON.START) |
      (1 << PAD_BUTTON.RIGHT_STICK) |
      (1 << PAD_BUTTON.DPAD_RIGHT) |
      (1 << PAD_BUTTON.DPAD_UP);
    expect(s.buttons, "Guide is never read; raw 6/7 are Back/Start, not the triggers").toBe(want);
  });

  it("R-33.16: a pad with no hat axes still drives the sticks and buttons", () => {
    const pad = rawPad(DECK_ID, 6, 11);
    pad.axes[1] = -1;
    pad.buttons[RAW.START] = { pressed: true, value: 1 };
    const s = read(pad);
    expect(s.standard).toBe(true);
    expect(s.ly).toBe(-1);
    expect(s.buttons).toBe(1 << PAD_BUTTON.START);
  });

  it("R-33.2: an unmapped pad that is not an XInput pad, or is too small for the layout, stays unusable", () => {
    expect(read(rawPad("0f0d-00c1-Generic USB Joystick")).standard).toBe(false);
    expect(read(rawPad(DECK_ID, 4, 17)).standard).toBe(false);
  });

  it("R-33.16 with R-33.3: the Deck's unmapped left stick moves the player", () => {
    const rig = makePadRig();
    const pad = rawPad();
    rig.source.pads[0] = pad;
    rig.live();
    rig.step(2);
    pad.axes[1] = -1; // stick up
    const frame = rig.step();
    expect(frame.move.x).toBe(0);
    expect(frame.move.y).toBe(1);
    rig.dispose();
  });

  it("R-33.16 with R-33.1: the Deck's unmapped pad switches the method to gamepad", () => {
    const rig = makePadRig();
    rig.source.pads[0] = rawPad();
    rig.step();
    expect(rig.devices.getMethod()).toBe("gamepad");
    expect(rig.devices.getActivePad()).not.toBeNull();
    rig.dispose();
  });

  it("R-33.9: a dash-spelled X-Box name is a Microsoft-layout pad", () => {
    expect(classifyPad(DECK_ID).vendor).toBe("microsoft");
    expect(classifyPad(DECK_ID).family).toBe("letters");
  });
});
