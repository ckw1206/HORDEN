import { describe, expect, it } from "vitest";
import { CAM_PITCH_MAX_RAD, CAM_PITCH_MIN_RAD } from "@/core/contracts";
import { INPUT_BUTTON } from "@/core/input";
import {
  INPUT_DEADZONE,
  PAD_BUTTON,
  PAD_CURVE_CHOICES,
  PAD_DEADZONE_RANGE,
  PAD_LOOK_RATE_RAD_S,
  PAD_STICK_OUTER,
  PAD_TRIGGER_PRESS,
  PAD_TRIGGER_RELEASE,
} from "@/services/input";
import { MAX_SUB_STEPS, TICK_DURATION } from "@/services/clock";
import { moveMagnitude, shapeStick, stickResponse } from "@/services/input/pad/stick-shape";
import { makePadRig, press, release, setTrigger, stick } from "../../../harness/fake-pad-source";

// R-33.3 (stick shaping), R-33.4 (look rate), R-33.5 (trigger hysteresis), R-33.6 (default
// layout), R-33.7 (merge, edges). The edge rules are the keyboard's (R-18.2).

const ALL_CURVES = Object.values(PAD_CURVE_CHOICES);

describe("R-33.3 stick shaping", () => {
  it("R-33.3: zero inside the deadzone, a nonzero move never shorter than INPUT_DEADZONE, never longer than 1", () => {
    for (const curve of ALL_CURVES) {
      for (const dz of [PAD_DEADZONE_RANGE.min, INPUT_DEADZONE, PAD_DEADZONE_RANGE.max]) {
        expect(stickResponse(dz, dz, curve)).toBe(0);
        expect(stickResponse(dz * 0.5, dz, curve)).toBe(0);
        const out = { dirX: 0, dirY: 0, c: 0 };
        for (let m = dz + 0.001; m <= Math.SQRT2; m += 0.01) {
          shapeStick(m, 0, dz, curve, out);
          const mag = moveMagnitude(out.c);
          expect(mag).toBeGreaterThanOrEqual(INPUT_DEADZONE);
          expect(mag).toBeLessThanOrEqual(1);
        }
        shapeStick(1, 1, dz, curve, out); // the square's corner is full, not 1.41
        expect(moveMagnitude(out.c)).toBe(1);
      }
    }
  });

  it("R-33.3: the response is monotone in deflection for linear, smooth and precise", () => {
    for (const curve of ALL_CURVES) {
      let prev = -1;
      for (let m = 0; m <= 1.2; m += 0.005) {
        const c = stickResponse(m, INPUT_DEADZONE, curve);
        expect(c).toBeGreaterThanOrEqual(prev);
        prev = c;
      }
      expect(stickResponse(PAD_STICK_OUTER, INPUT_DEADZONE, curve)).toBe(1);
    }
  });

  it("R-33.3: through the service a stick under the deadzone moves nothing and above it moves the player", () => {
    const rig = makePadRig();
    rig.live();
    const pad = rig.source.connect();
    stick(pad, 0, -(INPUT_DEADZONE - 0.05));
    expect(rig.step(3).move).toEqual({ x: 0, y: 0 });
    stick(pad, 0, -(INPUT_DEADZONE + 0.05));
    const f = rig.step(3);
    expect(f.move.x).toBe(0);
    expect(f.move.y).toBeGreaterThanOrEqual(INPUT_DEADZONE);
    stick(pad, 1, 0); // right is +x, up is forward
    expect(rig.step().move).toEqual({ x: 1, y: 0 });
  });
});

describe("R-33.4 look rate", () => {
  it("R-33.4: full deflection turns PAD_LOOK_RATE_RAD_S radians per second whatever the frame rate", () => {
    const a = makePadRig();
    a.live();
    stick(a.source.connect(), 0, 0, 1, 0);
    expect(a.step(60, 1 / 60).aimYaw).toBeCloseTo(-PAD_LOOK_RATE_RAD_S, 9);
    const b = makePadRig();
    b.live();
    stick(b.source.connect(), 0, 0, 1, 0);
    expect(b.step(30, 1 / 30).aimYaw).toBeCloseTo(-PAD_LOOK_RATE_RAD_S, 9);
  });

  it("R-33.4: a stalled frame is clamped to the R-14.2 sub-step ceiling", () => {
    const rig = makePadRig();
    rig.live();
    stick(rig.source.connect(), 0, 0, 1, 0);
    const yaw = rig.step(1, 5).aimYaw;
    expect(yaw).toBeCloseTo(-PAD_LOOK_RATE_RAD_S * MAX_SUB_STEPS * TICK_DURATION, 9);
  });

  it("R-33.4: no delta means no stick look, and the mouse path ignores the delta", () => {
    const rig = makePadRig();
    rig.live();
    stick(rig.source.connect(), 0, 0, 1, 0);
    expect(rig.step(10, 0).aimYaw).toBe(0);
  });

  it("R-33.4: pitch holds the R-4.2 clamp under a held stick, with invert on and off", () => {
    const down = makePadRig();
    down.live();
    stick(down.source.connect(), 0, 0, 0, 1); // stick down raises pitch, as mouse down does
    expect(down.step(600).aimPitch).toBe(CAM_PITCH_MAX_RAD);
    const inverted = makePadRig();
    inverted.live();
    inverted.svc.setInvertY(true);
    stick(inverted.source.connect(), 0, 0, 0, 1);
    expect(inverted.step(600).aimPitch).toBe(CAM_PITCH_MIN_RAD);
  });

  it("R-33.4: the camera does not turn outside a live phase", () => {
    const rig = makePadRig();
    stick(rig.source.connect(), 0, 0, 1, 0);
    expect(rig.step(60).aimYaw).toBe(0);
  });
});

describe("R-33.5 trigger hysteresis", () => {
  it("R-33.5: a trigger presses at PAD_TRIGGER_PRESS, holds above PAD_TRIGGER_RELEASE and releases below it", () => {
    const rig = makePadRig();
    rig.live();
    const pad = rig.source.connect();
    rig.step();
    const rt = PAD_BUTTON.RIGHT_TRIGGER;
    const held = (): boolean => (rig.step().buttons & INPUT_BUTTON.ULTIMATE) !== 0;
    setTrigger(pad, rt, PAD_TRIGGER_PRESS - 0.01);
    expect(held()).toBe(false);
    setTrigger(pad, rt, PAD_TRIGGER_PRESS);
    expect(held()).toBe(true);
    setTrigger(pad, rt, PAD_TRIGGER_RELEASE + 0.01);
    expect(held()).toBe(true);
    setTrigger(pad, rt, PAD_TRIGGER_RELEASE - 0.01);
    expect(held()).toBe(false);
  });

  it("R-33.5: a digital trigger with no analog value falls back to pressed", () => {
    const rig = makePadRig();
    rig.live();
    const pad = rig.source.connect();
    rig.step();
    pad.buttons[PAD_BUTTON.RIGHT_TRIGGER] = { pressed: true, value: 0 };
    expect(rig.step().buttons & INPUT_BUTTON.ULTIMATE).toBe(INPUT_BUTTON.ULTIMATE);
    expect(rig.frames.some((f) => (f.pressed & INPUT_BUTTON.ULTIMATE) !== 0)).toBe(true);
  });
});

describe("R-33.6 default layout", () => {
  const LAYOUT: readonly (readonly [number, number])[] = [
    [PAD_BUTTON.BOTTOM, INPUT_BUTTON.JUMP],
    [PAD_BUTTON.RIGHT_BUMPER, INPUT_BUTTON.DASH],
    [PAD_BUTTON.RIGHT, INPUT_BUTTON.DASH],
    [PAD_BUTTON.RIGHT_TRIGGER, INPUT_BUTTON.ULTIMATE],
    [PAD_BUTTON.TOP, INPUT_BUTTON.ULTIMATE],
  ];

  it("R-33.6: jump, dash and the ultimate sit where the table says, each button alone", () => {
    for (let index = 0; index <= PAD_BUTTON.GUIDE; index += 1) {
      const rig = makePadRig();
      rig.live();
      const pad = rig.source.connect();
      rig.step();
      press(pad, index);
      const f = rig.step();
      const expected = LAYOUT.find(([i]) => i === index)?.[1] ?? 0;
      expect(f.buttons, `button ${index}`).toBe(expected);
      expect(f.pressed, `button ${index}`).toBe(expected);
    }
  });

  it("R-33.6: INTERACT and LOCK_ON are bound to no pad button and Guide is never read", () => {
    const rig = makePadRig();
    rig.live();
    const pad = rig.source.connect();
    rig.step();
    for (let i = 0; i <= PAD_BUTTON.GUIDE; i += 1) press(pad, i);
    const f = rig.step();
    expect(f.buttons & (INPUT_BUTTON.INTERACT | INPUT_BUTTON.LOCK_ON)).toBe(0);
    expect(rig.devices.getActivePad()!.buttons & (1 << PAD_BUTTON.GUIDE)).toBe(0);
  });

  it("R-33.6: outside a live phase the pad sets no button, no move and no edge", () => {
    const rig = makePadRig();
    const pad = rig.source.connect();
    rig.step();
    stick(pad, 0, -1);
    press(pad, PAD_BUTTON.BOTTOM);
    const f = rig.step(3);
    expect(f.buttons).toBe(0);
    expect(f.pressed).toBe(0);
    expect(f.move).toEqual({ x: 0, y: 0 });
  });
});

describe("R-33.7 merge and edges", () => {
  it("R-33.7: a held button gives one pressed bit; release and press gives a second", () => {
    const rig = makePadRig();
    rig.live();
    const pad = rig.source.connect();
    rig.step();
    press(pad, PAD_BUTTON.BOTTOM);
    rig.step(10);
    release(pad, PAD_BUTTON.BOTTOM);
    rig.step();
    press(pad, PAD_BUTTON.BOTTOM);
    rig.step(3);
    expect(rig.frames.filter((f) => (f.pressed & INPUT_BUTTON.JUMP) !== 0)).toHaveLength(2);
  });

  it("R-33.7: two buttons on one action (dash on the bumper and the face button) are one press", () => {
    const rig = makePadRig();
    rig.live();
    const pad = rig.source.connect();
    rig.step();
    press(pad, PAD_BUTTON.RIGHT_BUMPER);
    rig.step();
    press(pad, PAD_BUTTON.RIGHT);
    rig.step(3);
    expect(rig.frames.filter((f) => (f.pressed & INPUT_BUTTON.DASH) !== 0)).toHaveLength(1);
  });

  it("R-33.7: a zero-tick frame hands a pad edge back and the next sample offers it once", () => {
    const rig = makePadRig();
    rig.live();
    const pad = rig.source.connect();
    rig.step();
    press(pad, PAD_BUTTON.BOTTOM);
    const a = rig.step(1, 1 / 60, 0);
    expect(a.pressed & INPUT_BUTTON.JUMP).toBe(INPUT_BUTTON.JUMP);
    const b = rig.step(1, 1 / 60, 1);
    expect(b.pressed & INPUT_BUTTON.JUMP).toBe(INPUT_BUTTON.JUMP);
    expect(b.seq).not.toBe(a.seq);
    expect(rig.step().pressed & INPUT_BUTTON.JUMP).toBe(0);
  });

  it("R-33.7: a pad that connects with a button already down yields no edge", () => {
    const rig = makePadRig();
    rig.live();
    const pad = rig.source.connect();
    press(pad, PAD_BUTTON.BOTTOM);
    const f = rig.step(5);
    expect(f.buttons & INPUT_BUTTON.JUMP).toBe(INPUT_BUTTON.JUMP);
    expect(rig.frames.every((x) => x.pressed === 0)).toBe(true);
  });

  it("R-33.7, R-33.8: a phase change drops a pad edge, and a trigger held through a level-up is swallowed until released on resume", () => {
    const rig = makePadRig();
    rig.live();
    const pad = rig.source.connect();
    rig.step();
    press(pad, PAD_BUTTON.RIGHT_TRIGGER);
    rig.step(1, 1 / 60, 0); // the edge is handed back
    rig.phase("LEVEL_UP");
    rig.step(5);
    rig.live();
    const f = rig.step(3);
    expect(f.buttons & INPUT_BUTTON.ULTIMATE).toBe(0);
    expect(f.pressed).toBe(0);
    release(pad, PAD_BUTTON.RIGHT_TRIGGER);
    rig.step();
    press(pad, PAD_BUTTON.RIGHT_TRIGGER);
    const again = rig.step();
    expect(again.buttons & INPUT_BUTTON.ULTIMATE).toBe(INPUT_BUTTON.ULTIMATE);
    expect(again.pressed & INPUT_BUTTON.ULTIMATE).toBe(INPUT_BUTTON.ULTIMATE);
  });

  it("R-33.7: a blur re-seeds the pad, so a button held across it is held and not pressed", () => {
    const rig = makePadRig();
    rig.live();
    const pad = rig.source.connect();
    rig.step();
    release(pad, PAD_BUTTON.BOTTOM);
    rig.doc.defaultView.dispatchEvent(new Event("blur"));
    press(pad, PAD_BUTTON.BOTTOM);
    rig.step(3);
    expect(rig.frames.filter((f) => f.pressed !== 0)).toHaveLength(0);
  });

  it("R-33.7: W against a stick pulled back cancels, and the sum of the devices never exceeds length 1", () => {
    const rig = makePadRig();
    rig.live();
    const pad = rig.source.connect();
    rig.step();
    rig.key("KeyW");
    stick(pad, 0, 1); // back
    const cancelled = rig.step();
    expect(cancelled.move.x).toBe(0);
    expect(Math.abs(cancelled.move.y)).toBeLessThan(1e-12);
    rig.keyUp("KeyW");
    rig.key("KeyD");
    stick(pad, 1, 0); // both right
    const f = rig.step();
    expect(f.move).toEqual({ x: 1, y: 0 });
    rig.key("KeyW");
    stick(pad, 0, -1); // keyboard diagonal plus pad forward
    const g = rig.step();
    expect(Math.hypot(g.move.x, g.move.y)).toBeCloseTo(1, 12);
  });

  it("R-33.7: a keyboard-only frame is exactly the keyboard's, with a pad connected and idle", () => {
    const rig = makePadRig();
    rig.live();
    rig.source.connect();
    rig.step();
    rig.key("KeyW");
    rig.key("KeyD");
    const f = rig.step();
    expect(f.move.x).toBe(Math.SQRT1_2);
    expect(f.move.y).toBe(Math.SQRT1_2);
  });
});
