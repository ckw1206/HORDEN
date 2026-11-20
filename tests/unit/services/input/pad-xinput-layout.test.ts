import { describe, expect, it } from "vitest";
import { PAD_BUTTON, createPadState } from "@/services/input";
import { clearPadState, readGamepad, type PadState } from "@/services/input/pad/pad-state";
import { createBrowserPadSource, isLinuxNavigator } from "@/services/input/pad/pad-source";
import { classifyPad } from "@/services/input/pad/pad-profile";
import { makePadRig, type FakePad } from "../../../harness/fake-pad-source";

// R-33.16: an unmapped (`mapping` "") pad in the Linux evdev order of an XInput pad (the Steam
// Input virtual pad, `28de-11ff-Microsoft X-Box 360 pad 0` in Firefox) is read through a fixed
// table into the standard positions on Linux only; any other unmapped pad, and the same pad on
// another platform, stays ignored (R-33.2).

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
const read = (pad: FakePad, linux = true) => {
  const out = createPadState();
  readGamepad({ ...pad, index: 0, connected: true }, out, linux);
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

  it("R-33.16: the table is Linux's evdev order, so the same pad elsewhere stays unusable", () => {
    const pad = rawPad();
    pad.axes[1] = -1;
    const elsewhere = read(pad, false);
    expect(elsewhere.standard).toBe(false);
    expect(elsewhere.layout).toBe("none");
    const linux = read(pad, true);
    expect(linux.standard).toBe(true);
    expect(linux.layout).toBe("xinput");
  });

  it("R-33.16: the platform is desktop Linux, read from userAgentData, else platform, never Android", () => {
    const nav = (platform?: string, userAgent = "", uaPlatform?: string) => ({
      getGamepads: () => [],
      ...(platform === undefined ? {} : { platform }),
      userAgent,
      ...(uaPlatform === undefined ? {} : { userAgentData: { platform: uaPlatform } }),
    });
    expect(
      isLinuxNavigator(nav("Linux x86_64", "Mozilla/5.0 (X11; Linux x86_64) Firefox/133")),
    ).toBe(true);
    expect(isLinuxNavigator(nav("Linux x86_64", "", "Linux"))).toBe(true);
    expect(isLinuxNavigator(nav("MacIntel"))).toBe(false);
    expect(isLinuxNavigator(nav("Win32"))).toBe(false);
    expect(isLinuxNavigator(nav("Linux x86_64", "", "Windows")), "userAgentData wins").toBe(false);
    expect(
      isLinuxNavigator(nav("Linux armv8l", "Mozilla/5.0 (Android 14; Mobile) Firefox/133")),
    ).toBe(false);
    expect(isLinuxNavigator(nav())).toBe(false);
    expect(isLinuxNavigator(nav("Linux x86_64", "", "")), "an empty userAgentData falls back").toBe(
      true,
    );
  });

  it("R-33.16: the browser source reads the platform once and applies it to the table", () => {
    const pad = { ...rawPad(), index: 0, connected: true };
    const slots = [createPadState()];
    let platformReads = 0;
    const linuxNav = {
      getGamepads: () => [pad],
      get platform() {
        platformReads += 1;
        return "Linux x86_64";
      },
    };
    const source = createBrowserPadSource(linuxNav);
    source.poll(slots);
    source.poll(slots);
    expect(slots[0]!.layout).toBe("xinput");
    expect(platformReads, "read at creation, not per poll").toBe(1);
    createBrowserPadSource({ getGamepads: () => [pad], platform: "MacIntel" }).poll(slots);
    expect(slots[0]!.layout).toBe("none");
  });

  it("R-33.18: the raw mapping, counts, first four axes and pressed buttons are kept as reported", () => {
    const pad = rawPad();
    pad.axes[0] = 0.25;
    pad.axes[3] = -0.5;
    pad.buttons[RAW.GUIDE] = { pressed: true, value: 1 };
    pad.buttons[RAW.START] = { pressed: true, value: 1 };
    const s = read(pad, false);
    expect([s.mapping, s.axisCount, s.buttonCount]).toEqual(["", 8, 11]);
    expect(s.rawAxes).toEqual([0.25, 0, -1, -0.5]);
    expect(s.rawButtons, "raw indices, Guide included").toBe((1 << RAW.GUIDE) | (1 << RAW.START));
  });

  describe("R-33.19 trigger axes of a standard xpad-class pad", () => {
    const XPAD = "045e-028e-Microsoft X-Box 360 pad";
    const BT = "045e-0b13-Xbox Wireless Controller";
    const xpad = (id: string, axes: number[]) => ({
      id,
      mapping: "standard",
      index: 0,
      connected: true,
      axes,
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    });
    /** One browser poll of slot 0: cleared, then read if a pad is there. */
    const poll = (out: PadState, pad: ReturnType<typeof xpad> | null, linux = true) => {
      clearPadState(out);
      if (pad !== null) readGamepad(pad, out, linux);
      return [out.lt, out.rt];
    };

    it("R-33.19: the xpad 6-axis shape reads axes 4 and 5 once they have rested at -1", () => {
      const out = createPadState();
      expect(poll(out, xpad(XPAD, [0, 0, 0, 0, 1, 0.5])), "not yet seen at rest").toEqual([0, 0]);
      expect(poll(out, xpad(XPAD, [0, 0, 0, 0, -1, -1]))).toEqual([0, 0]);
      expect(poll(out, xpad(XPAD, [0, 0, 0, 0, 1, 0.5]))).toEqual([1, 0.5]);
      expect(poll(createPadState(), xpad(XPAD, [0, 0, 0, 0, -1, -1]), false), "Linux only").toEqual(
        [0, 0],
      );
      const notXpad = createPadState();
      poll(
        notXpad,
        xpad("054c-0ce6-Sony Interactive Entertainment Wireless Controller", [0, 0, 0, 0, -1, -1]),
      );
      expect(
        poll(
          notXpad,
          xpad("054c-0ce6-Sony Interactive Entertainment Wireless Controller", [0, 0, 0, 0, 1, 1]),
        ),
        "not xpad-class",
      ).toEqual([0, 0]);
      const resting = xpad(XPAD, [0, 0, 0, 0, -1, -1]);
      resting.buttons[7] = { pressed: true, value: 0.75 };
      expect(poll(out, resting), "a resting axis leaves a pulled trigger button").toEqual([
        0, 0.75,
      ]);
    });

    it("R-33.19: a Bluetooth pad's right stick on axes 4 and 5 never presses a trigger", () => {
      const out = createPadState();
      expect(poll(out, xpad(BT, [0, 0, 0, 0, 1, 1, -1, -1]))).toEqual([0, 0]);
      for (const [x, y] of [
        [0, 0],
        [1, 1],
        [-0.7, -0.7],
        [0, -1],
        [-1, 0],
        [1, -1],
        [-1, -1],
        [-0.95, -0.95],
        [1, 0],
        [0, 1],
      ] as const) {
        expect(poll(out, xpad(BT, [0, 0, 0, 0, x, y, -1, -1])), `stick ${x},${y}`).toEqual([0, 0]);
      }
    });

    it("R-33.19: only the exact six-axis shape reads axes 4 and 5 as triggers", () => {
      for (const n of [5, 7, 8]) {
        const out = createPadState();
        const rest = Array.from({ length: n }, () => -1);
        const pulled = Array.from({ length: n }, () => 1);
        poll(out, xpad(XPAD, rest));
        expect(poll(out, xpad(XPAD, pulled)), `${n} axes`).toEqual([0, 0]);
      }
    });

    it("R-33.19: each trigger axis latches on its own, so an axis first reported at 0 works after one release", () => {
      const out = createPadState();
      expect(poll(out, xpad(XPAD, [0, 0, 0, 0, 0, 0]))).toEqual([0, 0]);
      expect(poll(out, xpad(XPAD, [0, 0, 0, 0, 1, 0])), "pulled before any rest").toEqual([0, 0]);
      expect(poll(out, xpad(XPAD, [0, 0, 0, 0, -1, 0]))).toEqual([0, 0]);
      expect(poll(out, xpad(XPAD, [0, 0, 0, 0, 1, 0])), "LT alone released once").toEqual([1, 0]);
      expect(poll(out, xpad(XPAD, [0, 0, 0, 0, 1, 1])), "RT not yet rested").toEqual([1, 0]);
    });

    it("R-33.19: a trigger held at connect presses only after it is released and pulled again", () => {
      const out = createPadState();
      expect(poll(out, xpad(XPAD, [0, 0, 0, 0, 1, -1]))).toEqual([0, 0]);
      expect(poll(out, xpad(XPAD, [0, 0, 0, 0, 1, -1]))).toEqual([0, 0]);
      expect(poll(out, xpad(XPAD, [0, 0, 0, 0, -1, -1]))).toEqual([0, 0]);
      expect(poll(out, xpad(XPAD, [0, 0, 0, 0, 1, -1]))).toEqual([1, 0]);
    });

    it("R-33.19: a trigger held half-pulled does not latch until its axis rests", () => {
      const out = createPadState();
      expect(poll(out, xpad(XPAD, [0, 0, 0, 0, 0, -1]))).toEqual([0, 0]);
      expect(poll(out, xpad(XPAD, [0, 0, 0, 0, 0.8, -1]))).toEqual([0, 0]);
      expect(poll(out, xpad(XPAD, [0, 0, 0, 0, -0.95, -1]))).toEqual([0, 0]);
      expect(poll(out, xpad(XPAD, [0, 0, 0, 0, 0.8, -1]))).toEqual([0.8, 0]);
    });

    it("R-33.19: the latch clears when the slot's pad changes or disconnects", () => {
      const out = createPadState();
      poll(out, xpad(XPAD, [0, 0, 0, 0, -1, -1]));
      expect(poll(out, xpad(XPAD, [0, 0, 0, 0, 1, 1]))).toEqual([1, 1]);
      expect(poll(out, xpad(BT, [0, 0, 0, 0, 1, 1, -1, -1])), "another id").toEqual([0, 0]);
      poll(out, xpad(XPAD, [0, 0, 0, 0, -1, -1]));
      poll(out, null);
      expect(poll(out, xpad(XPAD, [0, 0, 0, 0, 1, 1])), "reconnected").toEqual([0, 0]);

      const pad = xpad(XPAD, [0, 0, 0, 0, -1, -1]);
      const list: (typeof pad | null)[] = [pad];
      const slots = [createPadState()];
      const source = createBrowserPadSource({ getGamepads: () => list, platform: "Linux x86_64" });
      source.poll(slots);
      pad.axes[4] = 1;
      source.poll(slots);
      expect(slots[0]!.lt, "the browser source keeps the latch across polls").toBe(1);
      list[0] = null;
      source.poll(slots);
      list[0] = pad;
      source.poll(slots);
      expect(slots[0]!.lt, "and drops it on a disconnect").toBe(0);
    });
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
