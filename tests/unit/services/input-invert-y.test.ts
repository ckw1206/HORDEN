import { describe, expect, it } from "vitest";
import { CAM_PITCH_MAX_RAD, CAM_PITCH_MIN_RAD, DEFAULT_CAMERA_PITCH_RAD } from "@/core/contracts";
import { createInputService } from "@/services/input";

// Rules protected: `08` §11.1/§11.3 (Invert Y, live), R-4.2 (the pitch clamp still binds when
// inverted; yaw is not inverted).

class FakeDocument extends EventTarget {
  pointerLockElement: unknown = null;
  exitPointerLock(): void {
    this.pointerLockElement = null;
    this.dispatchEvent(new Event("pointerlockchange"));
  }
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

async function rig() {
  const el = new FakeElement(new FakeDocument());
  const svc = createInputService({
    target: el as unknown as HTMLElement,
    onPauseRequest: () => {},
  });
  svc.setSessionPhase("RUN_ACTIVE");
  await svc.requestPointerLock();
  const mouse = (dx: number, dy: number): void => {
    const e = new Event("mousemove");
    Object.assign(e, { movementX: dx, movementY: dy });
    el.dispatchEvent(e);
  };
  return { svc, mouse };
}

describe("Invert Y (`08` §11.1)", () => {
  it("off: mouse down raises pitch; on: mouse down lowers it by the same amount", async () => {
    const { svc, mouse } = await rig();
    mouse(0, 40);
    const normal = svc.sampleFrame().aimPitch - DEFAULT_CAMERA_PITCH_RAD;
    expect(normal).toBeGreaterThan(0);

    const inv = await rig();
    inv.svc.setInvertY(true);
    inv.mouse(0, 40);
    const inverted = inv.svc.sampleFrame().aimPitch - DEFAULT_CAMERA_PITCH_RAD;
    expect(inverted).toBeCloseTo(-normal, 12);
  });

  it("flips pitch only: yaw is identical with and without it", async () => {
    const a = await rig();
    a.mouse(30, 0);
    const b = await rig();
    b.svc.setInvertY(true);
    b.mouse(30, 0);
    const yawA = a.svc.sampleFrame().aimYaw;
    expect(yawA).toBeLessThan(0);
    const frameB = b.svc.sampleFrame();
    expect(frameB.aimYaw).toBe(yawA);
    // A pure horizontal move leaves pitch alone either way.
    expect(frameB.aimPitch).toBe(DEFAULT_CAMERA_PITCH_RAD);
  });

  it("is live: turning it off again restores the normal direction", async () => {
    const { svc, mouse } = await rig();
    svc.setInvertY(true);
    svc.setInvertY(false);
    mouse(0, 40);
    expect(svc.sampleFrame().aimPitch).toBeGreaterThan(DEFAULT_CAMERA_PITCH_RAD);
  });

  it("keeps the R-4.2 clamp in both directions while inverted", async () => {
    const { svc, mouse } = await rig();
    svc.setInvertY(true);
    for (let i = 0; i < 40; i += 1) mouse(0, 300);
    expect(svc.sampleFrame().aimPitch).toBe(CAM_PITCH_MIN_RAD);
    for (let i = 0; i < 80; i += 1) mouse(0, -300);
    expect(svc.sampleFrame().aimPitch).toBe(CAM_PITCH_MAX_RAD);
  });
});
