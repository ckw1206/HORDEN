import { describe, expect, it } from "vitest";
import {
  PAD_BUTTON,
  PAD_DEADZONE_DEFAULT,
  PAD_STICK_OUTER,
  PAD_SWITCH_LOCKOUT_FRAMES,
  PAD_SWITCH_MOUSE_PX,
  PAD_SWITCH_STICK,
} from "@/services/input";
import { makePadRig, press, release, stick, XBOX_ID } from "../../../harness/fake-pad-source";

// R-33.1 (last input wins, thresholds, lockout) and R-33.2 (one active standard pad,
// disconnect and pause policy, Start pauses). Counted in polled frames; no clock.

describe("R-33.1 method switching", () => {
  it("R-33.1: a pad appearing and a keydown each switch the method, both ways", () => {
    const rig = makePadRig();
    expect(rig.devices.getMethod()).toBe("keyboard-mouse");
    rig.step(3);
    expect(rig.devices.getMethod()).toBe("keyboard-mouse");
    rig.source.connect();
    rig.step();
    expect(rig.devices.getMethod()).toBe("gamepad");
    rig.step(PAD_SWITCH_LOCKOUT_FRAMES);
    rig.key("KeyW");
    expect(rig.devices.getMethod()).toBe("keyboard-mouse");
    rig.step(PAD_SWITCH_LOCKOUT_FRAMES);
    press(rig.source.pads[0]!, PAD_BUTTON.BOTTOM);
    rig.step();
    expect(rig.devices.getMethod()).toBe("gamepad");
  });

  it("R-33.1: a stick under the threshold for 100 frames and pointer travel under the budget switch nothing", () => {
    const rig = makePadRig();
    const pad = rig.source.connect();
    rig.step(PAD_SWITCH_LOCKOUT_FRAMES + 1);
    rig.key("KeyW"); // to keyboard-mouse
    expect(rig.devices.getMethod()).toBe("keyboard-mouse");
    rig.step(PAD_SWITCH_LOCKOUT_FRAMES);
    stick(pad, PAD_SWITCH_STICK - 0.2, 0);
    rig.step(100);
    expect(rig.devices.getMethod()).toBe("keyboard-mouse");
    stick(pad, 0, 0);
    // The other direction: to gamepad, then a nudge under the budget keeps it there.
    press(pad, PAD_BUTTON.BOTTOM);
    rig.step();
    expect(rig.devices.getMethod()).toBe("gamepad");
    rig.step(PAD_SWITCH_LOCKOUT_FRAMES);
    rig.mouse(PAD_SWITCH_MOUSE_PX - 1, 0);
    expect(rig.devices.getMethod()).toBe("gamepad");
    rig.mouse(1, 0); // the budget is reached
    expect(rig.devices.getMethod()).toBe("keyboard-mouse");
  });

  it("R-33.1: a stick at the threshold and a mouse button both count as activity", () => {
    const rig = makePadRig();
    const pad = rig.source.connect();
    rig.step(PAD_SWITCH_LOCKOUT_FRAMES + 1);
    rig.mouseDown();
    expect(rig.devices.getMethod()).toBe("keyboard-mouse");
    rig.step(PAD_SWITCH_LOCKOUT_FRAMES);
    // R-33.1: the threshold is on the deflection after the deadzone (`s` of R-33.3), so a raw
    // deflection of PAD_SWITCH_STICK is not enough and the one that gives `s` = PAD_SWITCH_STICK is.
    const atThreshold =
      PAD_DEADZONE_DEFAULT + PAD_SWITCH_STICK * (PAD_STICK_OUTER - PAD_DEADZONE_DEFAULT);
    stick(pad, PAD_SWITCH_STICK, 0);
    rig.step(5);
    expect(rig.devices.getMethod()).toBe("keyboard-mouse");
    stick(pad, atThreshold - 0.01, 0);
    rig.step(5);
    expect(rig.devices.getMethod()).toBe("keyboard-mouse");
    stick(pad, atThreshold + 0.001, 0);
    rig.step();
    expect(rig.devices.getMethod()).toBe("gamepad");
  });

  it("R-33.1: the lockout ignores the opposite switch until its last frame", () => {
    const rig = makePadRig();
    rig.source.connect();
    rig.step(); // switch to gamepad at this polled frame
    rig.step(PAD_SWITCH_LOCKOUT_FRAMES - 2);
    rig.key("KeyW");
    expect(rig.devices.getMethod()).toBe("gamepad");
    rig.step();
    rig.key("KeyW"); // one frame short of the lockout
    expect(rig.devices.getMethod()).toBe("gamepad");
    rig.step();
    rig.key("KeyW"); // the lockout edge
    expect(rig.devices.getMethod()).toBe("keyboard-mouse");
  });

  it("R-33.1: a repeat key and a bare modifier are not activity", () => {
    const rig = makePadRig();
    rig.source.connect();
    rig.step(PAD_SWITCH_LOCKOUT_FRAMES + 1);
    rig.key("KeyW", { repeat: true });
    rig.key("ShiftLeft");
    expect(rig.devices.getMethod()).toBe("gamepad");
  });

  it("R-33.1: subscribers hear a switch once, and only a real change", () => {
    const rig = makePadRig();
    const heard: string[] = [];
    rig.devices.subscribeMethod((m) => heard.push(m));
    rig.source.connect();
    rig.step(3);
    rig.step(PAD_SWITCH_LOCKOUT_FRAMES);
    rig.key("KeyW");
    rig.key("KeyA");
    expect(heard).toEqual(["gamepad", "keyboard-mouse"]);
  });
});

describe("R-33.2 devices, one active pad, pause policy", () => {
  it("R-33.2: only a standard-mapping pad drives the frame; the rest are listed and ignored", () => {
    const rig = makePadRig();
    rig.live();
    const odd = rig.source.connect("Odd Pad", 0, "");
    stick(odd, 0, -1, 1, 0);
    press(odd, PAD_BUTTON.BOTTOM);
    const f = rig.step(5);
    expect(rig.devices.nonStandardCount()).toBe(1);
    expect(rig.devices.getActivePad()).toBeNull();
    expect(f.move).toEqual({ x: 0, y: 0 });
    expect(f.buttons).toBe(0);
    expect(f.aimYaw).toBe(0);
  });

  it("R-33.2: a second pad takes over only after the lockout, and an idle pad's drift moves nothing", () => {
    const rig = makePadRig();
    rig.live();
    const a = rig.source.connect(XBOX_ID, 0);
    press(a, PAD_BUTTON.BOTTOM);
    rig.step();
    release(a, PAD_BUTTON.BOTTOM);
    const b = rig.source.connect(XBOX_ID, 1);
    stick(b, 0, -1); // forward on the second pad
    for (let i = 0; i < PAD_SWITCH_LOCKOUT_FRAMES - 2; i += 1) {
      expect(rig.step().move).toEqual({ x: 0, y: 0 });
    }
    let took = false;
    for (let i = 0; i < 6; i += 1) took = took || rig.step().move.y > 0;
    expect(took).toBe(true);
  });

  it("R-33.2: the active pad leaving while on the pad in a live phase pauses once; a keyboard player is not paused", () => {
    const rig = makePadRig();
    rig.live();
    rig.source.connect();
    rig.step();
    expect(rig.devices.getMethod()).toBe("gamepad");
    rig.source.disconnect();
    rig.step();
    expect(rig.pause).toHaveBeenCalledTimes(1);

    const keys = makePadRig();
    keys.live();
    keys.source.connect();
    keys.step(PAD_SWITCH_LOCKOUT_FRAMES + 1);
    keys.key("KeyW");
    keys.source.disconnect();
    keys.step();
    expect(keys.pause).not.toHaveBeenCalled();
  });

  it("R-33.2: a replacement pad keeps the run going with no pause", () => {
    const rig = makePadRig();
    rig.live();
    rig.source.connect(XBOX_ID, 0);
    rig.source.connect(XBOX_ID, 1);
    rig.step();
    rig.source.disconnect(0);
    rig.step();
    expect(rig.pause).not.toHaveBeenCalled();
    expect(rig.devices.getActivePad()?.index).toBe(1);
  });

  it("R-33.2: Start with the lock held releases it and the pause arrives once on the unlock edge", () => {
    const rig = makePadRig();
    rig.live();
    rig.lock();
    const pad = rig.source.connect();
    rig.step();
    press(pad, PAD_BUTTON.START);
    rig.step();
    expect(rig.doc.exitCalls).toBe(1);
    expect(rig.pause).toHaveBeenCalledTimes(1);
  });

  it("R-33.2: Start with no lock pauses directly, once, and a held Start does not repeat", () => {
    const rig = makePadRig();
    rig.live();
    const pad = rig.source.connect();
    rig.step();
    press(pad, PAD_BUTTON.START);
    rig.step(10);
    expect(rig.doc.exitCalls).toBe(0);
    expect(rig.pause).toHaveBeenCalledTimes(1);
  });

  it("R-33.2: Start already down when the pad appears is held, not a pause", () => {
    const rig = makePadRig();
    rig.live();
    const pad = rig.source.connect();
    press(pad, PAD_BUTTON.START);
    rig.step(3);
    expect(rig.pause).not.toHaveBeenCalled();
  });

  it("R-33.2: a hidden tab holds the roster and drops no edge or pad into the run", () => {
    const rig = makePadRig();
    rig.live();
    const pad = rig.source.connect();
    rig.step();
    rig.doc.hidden = true;
    rig.source.disconnect();
    rig.step(3);
    expect(rig.pause).not.toHaveBeenCalled();
    rig.doc.hidden = false;
    const back = rig.source.connect();
    press(back, PAD_BUTTON.BOTTOM);
    const epoch = rig.devices.epoch;
    rig.step();
    expect(rig.devices.epoch).toBeGreaterThan(epoch);
    expect(pad).not.toBe(back);
  });
});
