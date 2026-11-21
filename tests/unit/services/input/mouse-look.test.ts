import { describe, expect, it } from "vitest";
import { createInputService } from "@/services/input";
import { LOOK_RAD_PER_PIXEL } from "@/services/input/constants";
import { createCameraRig } from "@/render/scene";
import { makePadRig, stick } from "../../../harness/fake-pad-source";

// Rules protected: R-14.7 (forward is `(sin yaw, 0, cos yaw)`), R-4.2 (`09` §5.3: the mouse
// accumulator lives in `services/input`; pitch clamps, yaw does not), `08` §11.1 (Invert Y
// flips the vertical axis only). Each row drives a mousemove through the service and reads
// the answer from the render rig's gaze vector, so the assertion is what the player sees —
// which way the view turns — not the accumulator bookkeeping. The vertical rows pin the
// vertical feel in place; the horizontal rows pin that Invert Y never touches horizontal.

class FakeDocument extends EventTarget {
  pointerLockElement: unknown = null;
}

class FakeElement extends EventTarget {
  constructor(readonly ownerDocument: FakeDocument) {
    super();
  }
  focus(): void {}
  requestPointerLock(): Promise<void> {
    this.ownerDocument.pointerLockElement = this;
    this.ownerDocument.dispatchEvent(new Event("pointerlockchange"));
    return Promise.resolve();
  }
}

/** A locked, live service; `mouse` dispatches a mousemove the way the browser does. */
async function rig(): Promise<{
  mouse: (dx: number, dy: number) => void;
  setInvertY: (on: boolean) => void;
  deltas: () => { dYaw: number; dPitch: number };
}> {
  const el = new FakeElement(new FakeDocument());
  const svc = createInputService({
    target: el as unknown as HTMLElement,
    onPauseRequest: () => {},
  });
  svc.setSessionPhase("RUN_ACTIVE");
  await svc.requestPointerLock();
  // `sampleFrame` hands out one reused object, so figures are copied at each point.
  const first = svc.sampleFrame();
  const yaw0 = first.aimYaw;
  const pitch0 = first.aimPitch;
  return {
    mouse: (dx, dy) => {
      const e = new Event("mousemove");
      Object.assign(e, { movementX: dx, movementY: dy });
      el.dispatchEvent(e);
    },
    setInvertY: (on) => svc.setInvertY(on),
    deltas: () => {
      const f = svc.sampleFrame();
      return { dYaw: f.aimYaw - yaw0, dPitch: f.aimPitch - pitch0 };
    },
  };
}

/** The unit gaze vector for aim `(yaw, pitch)`: eye towards pivot, through the real rig. */
function gazeOf(yaw: number, pitch: number): { x: number; y: number; z: number } {
  const rigHandle = createCameraRig();
  const pose = rigHandle.update(1 / 60, 0, 0, 0, yaw, pitch); // the first update snaps
  const gx = pose.pivotX - pose.eyeX;
  const gy = pose.pivotY - pose.eyeY;
  const gz = pose.pivotZ - pose.eyeZ;
  const l = Math.hypot(gx, gy, gz);
  return { x: gx / l, y: gy / l, z: gz / l };
}

/**
 * The gaze shift caused by one mouse move, in the view's own axes: `lateral` > 0 is the gaze
 * swinging towards screen-right (a right turn: right of gaze g is `(-g.z, 0, g.x)`),
 * `vertical` > 0 is the gaze rising (looking up).
 */
async function look(
  invertY: boolean,
  dx: number,
  dy: number,
): Promise<{ lateral: number; vertical: number; dYaw: number; dPitch: number }> {
  // The reference aim is any pitch inside the R-4.2 clamp; the deltas are aim-relative, so the
  // classification holds for the shipped default too.
  const before = gazeOf(0, 0.4);
  const r = await rig();
  r.setInvertY(invertY);
  r.mouse(dx, dy);
  const { dYaw, dPitch } = r.deltas();
  const after = gazeOf(dYaw, 0.4 + dPitch);
  const rightX = -before.z;
  const rightZ = before.x;
  return {
    lateral: (after.x - before.x) * rightX + (after.z - before.z) * rightZ,
    vertical: after.y - before.y,
    dYaw,
    dPitch,
  };
}

const PX = 100;

describe("mouse look feel (`09` §5.3, R-14.7, `08` §11.1)", () => {
  it("mouse RIGHT turns the view RIGHT: +dX lowers aimYaw and swings the gaze to screen-right", async () => {
    const v = await look(false, PX, 0);
    expect(v.dYaw).toBeCloseTo(-PX * LOOK_RAD_PER_PIXEL, 12);
    expect(v.dPitch).toBe(0);
    expect(v.lateral).toBeGreaterThan(0.1);
    expect(v.vertical).toBeCloseTo(0, 12);
  });

  it("mouse LEFT turns the view LEFT: -dX raises aimYaw and swings the gaze to screen-left", async () => {
    const v = await look(false, -PX, 0);
    expect(v.dYaw).toBeCloseTo(PX * LOOK_RAD_PER_PIXEL, 12);
    expect(v.lateral).toBeLessThan(-0.1);
    expect(v.vertical).toBeCloseTo(0, 12);
  });

  it("mouse UP looks UP at Invert Y off: -dY lowers the pitch and raises the gaze", async () => {
    const v = await look(false, 0, -PX);
    expect(v.dPitch).toBeCloseTo(-PX * LOOK_RAD_PER_PIXEL, 12);
    expect(v.vertical).toBeGreaterThan(0.1);
    expect(v.lateral).toBeCloseTo(0, 12);
    expect(v.dYaw).toBe(0);
  });

  it("mouse DOWN looks DOWN at Invert Y off: +dY raises the pitch and lowers the gaze", async () => {
    const v = await look(false, 0, PX);
    expect(v.dPitch).toBeCloseTo(PX * LOOK_RAD_PER_PIXEL, 12);
    expect(v.vertical).toBeLessThan(-0.1);
    expect(v.lateral).toBeCloseTo(0, 12);
    expect(v.dYaw).toBe(0);
  });

  it("Invert Y on flips vertical only: mouse UP looks DOWN by the same amount", async () => {
    const v = await look(true, 0, -PX);
    expect(v.dPitch).toBeCloseTo(PX * LOOK_RAD_PER_PIXEL, 12);
    expect(v.vertical).toBeLessThan(-0.1);
    expect(v.dYaw).toBe(0);
  });

  it("Invert Y on flips vertical only: mouse DOWN looks UP by the same amount", async () => {
    const v = await look(true, 0, PX);
    expect(v.dPitch).toBeCloseTo(-PX * LOOK_RAD_PER_PIXEL, 12);
    expect(v.vertical).toBeGreaterThan(0.1);
    expect(v.dYaw).toBe(0);
  });

  it("Invert Y on leaves horizontal untouched: mouse RIGHT still turns RIGHT", async () => {
    const v = await look(true, PX, 0);
    expect(v.dYaw).toBeCloseTo(-PX * LOOK_RAD_PER_PIXEL, 12);
    expect(v.lateral).toBeGreaterThan(0.1);
    expect(v.dPitch).toBe(0);
  });

  it("Invert Y on leaves horizontal untouched: mouse LEFT still turns LEFT", async () => {
    const v = await look(true, -PX, 0);
    expect(v.dYaw).toBeCloseTo(PX * LOOK_RAD_PER_PIXEL, 12);
    expect(v.lateral).toBeLessThan(-0.1);
    expect(v.dPitch).toBe(0);
  });
});

describe("right-stick look feel (`09` §5.3, R-33.4)", () => {
  /** The gaze's swing towards screen-right after the right stick is held at `rx` for a second. */
  function stickLateral(rx: number): number {
    const before = gazeOf(0, 0.4);
    const rig = makePadRig();
    rig.live();
    stick(rig.source.connect(), 0, 0, rx, 0);
    const after = gazeOf(rig.step(60, 1 / 60).aimYaw, 0.4);
    rig.dispose();
    return (after.x - before.x) * -before.z + (after.z - before.z) * before.x;
  }

  it("R-33.4: right stick RIGHT swings the gaze to screen-right", () => {
    expect(stickLateral(1)).toBeGreaterThan(0.1);
  });

  it("R-33.4: right stick LEFT swings the gaze to screen-left", () => {
    expect(stickLateral(-1)).toBeLessThan(-0.1);
  });
});
