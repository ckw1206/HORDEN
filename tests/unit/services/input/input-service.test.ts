import { describe, expect, it, vi } from "vitest";
import type { SessionPhase } from "@/core/content-enums";
import { CAM_PITCH_MAX_RAD, CAM_PITCH_MIN_RAD, DEFAULT_CAMERA_PITCH_RAD } from "@/core/contracts";
import { INPUT_BUTTON } from "@/core/input";
import {
  applyKeyOverrides,
  buildKeyBitMap,
  createInputService,
  type InputService,
} from "@/services/input";
import {
  CAM_SENSITIVITY_MAX,
  CAM_SENSITIVITY_MIN,
  LOOK_RAD_PER_PIXEL,
} from "@/services/input/constants";

// Headless doubles for the DOM: an `EventTarget` per element and a fake document that
// carries the pointer-lock state. Rules protected: R-14.6 (one latched frame, `seq`),
// R-18.2, input-service half only (an edge is reported once; none survives a phase
// change; the sim half is not covered here), R-4.2 (sensitivity
// and pitch clamp), R-3.3 (diagonal magnitude), `08` §10.2 (key map), `08` §10.3
// (pointer-lock exit is the pause request; the service's own exit is not).

/** The window the fake document carries; the whole-window focus-loss listeners live here. */
class FakeWindow extends EventTarget {}

class FakeDocument extends EventTarget {
  pointerLockElement: unknown = null;
  hidden = false;
  readonly defaultView: FakeWindow = new FakeWindow();
  exitCalls = 0;
  exitPointerLock(): void {
    this.exitCalls++;
    this.pointerLockElement = null;
    this.dispatchEvent(new Event("pointerlockchange"));
  }
}

class FakeElement extends EventTarget {
  focusCalls = 0;
  lockRequests = 0;
  rejectLock = false;
  constructor(readonly ownerDocument: FakeDocument) {
    super();
  }
  focus(): void {
    this.focusCalls++;
  }
  requestPointerLock(): Promise<void> {
    this.lockRequests++;
    if (this.rejectLock) return Promise.reject(new Error("refused"));
    this.ownerDocument.pointerLockElement = this;
    this.ownerDocument.dispatchEvent(new Event("pointerlockchange"));
    return Promise.resolve();
  }
}

/** A listener count, so `dispose` can be shown to remove every listener it added. */
function countListeners(target: EventTarget): { count(): number } {
  let n = 0;
  const add = target.addEventListener.bind(target);
  const remove = target.removeEventListener.bind(target);
  target.addEventListener = ((
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    opts?: unknown,
  ) => {
    n++;
    add(type, listener, opts as boolean);
  }) as typeof target.addEventListener;
  target.removeEventListener = ((
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    opts?: unknown,
  ) => {
    n--;
    remove(type, listener, opts as boolean);
  }) as typeof target.removeEventListener;
  return { count: () => n };
}

interface Rig {
  doc: FakeDocument;
  el: FakeElement;
  svc: InputService;
  pause: ReturnType<typeof vi.fn>;
  key(
    type: "keydown" | "keyup",
    code: string,
    extra?: Record<string, unknown>,
  ): { defaultPrevented: boolean };
  down(code: string, extra?: Record<string, unknown>): void;
  up(code: string): void;
  /** Key events dispatched on the document — the browser's key-event target (`08` §10.7). */
  docKey(
    type: "keydown" | "keyup",
    code: string,
    extra?: Record<string, unknown>,
  ): { defaultPrevented: boolean };
  docDown(code: string): void;
  docUp(code: string): void;
  mouse(dx: number, dy: number): void;
  live(): void;
}

function makeRig(): Rig {
  const doc = new FakeDocument();
  const el = new FakeElement(doc);
  const pause = vi.fn();
  const svc = createInputService({ target: el as unknown as HTMLElement, onPauseRequest: pause });
  function key(type: "keydown" | "keyup", code: string, extra: Record<string, unknown> = {}) {
    const e = new Event(type, { cancelable: true });
    Object.assign(e, { code, repeat: false, ctrlKey: false, metaKey: false, altKey: false }, extra);
    doc.dispatchEvent(e);
    return e;
  }
  return {
    doc,
    el,
    svc,
    pause,
    key,
    down: (code, extra) => void key("keydown", code, extra),
    up: (code) => void key("keyup", code),
    docKey: key,
    docDown: (code) => void key("keydown", code),
    docUp: (code) => void key("keyup", code),
    mouse(dx, dy) {
      const e = new Event("mousemove");
      Object.assign(e, { movementX: dx, movementY: dy });
      el.dispatchEvent(e);
    },
    live() {
      svc.setSessionPhase("RUN_ACTIVE");
    },
  };
}

/** Rig that is live and holds the pointer lock. */
async function lockedRig(): Promise<Rig> {
  const r = makeRig();
  r.live();
  await r.svc.requestPointerLock();
  return r;
}

describe("key map (`08` §10.2)", () => {
  it("binds exactly the documented gameplay keys and no arrows or INTERACT key", () => {
    const KEY_BINDINGS = buildKeyBitMap();
    expect([...KEY_BINDINGS.keys()].sort()).toEqual(
      ["KeyA", "KeyD", "KeyR", "KeyS", "KeyW", "ShiftLeft", "Space"].sort(),
    );
    expect(KEY_BINDINGS.get("ShiftLeft")).toBe(INPUT_BUTTON.DASH);
    expect(KEY_BINDINGS.get("Space")).toBe(INPUT_BUTTON.JUMP);
    expect(KEY_BINDINGS.get("KeyR")).toBe(INPUT_BUTTON.ULTIMATE);
  });
});

describe("movement (R-3.3, R-14.6)", () => {
  it("a held key moves and a released key stops, in every direction", () => {
    const cases: Array<[string, number, number]> = [
      ["KeyW", 0, 1],
      ["KeyS", 0, -1],
      ["KeyA", -1, 0],
      ["KeyD", 1, 0],
    ];
    for (const [code, x, y] of cases) {
      const r = makeRig();
      r.live();
      r.down(code);
      expect(r.svc.sampleFrame().move).toEqual({ x, y });
      r.up(code);
      expect(r.svc.sampleFrame().move).toEqual({ x: 0, y: 0 });
    }
  });

  it("a rebinding made while the service lives moves the keys at once (D-670)", () => {
    const r = makeRig();
    r.live();
    try {
      applyKeyOverrides({ moveForward: "KeyI" });
      r.down("KeyW");
      expect(r.svc.sampleFrame().move).toEqual({ x: 0, y: 0 });
      r.down("KeyI");
      expect(r.svc.sampleFrame().move).toEqual({ x: 0, y: 1 });
    } finally {
      applyKeyOverrides({});
    }
  });

  it("opposite keys cancel (R-3.3)", () => {
    const r = makeRig();
    r.live();
    r.down("KeyW");
    r.down("KeyS");
    r.down("KeyA");
    r.down("KeyD");
    expect(r.svc.sampleFrame().move).toEqual({ x: 0, y: 0 });
  });

  it("a diagonal has magnitude 1, never more (R-3.3)", () => {
    const r = makeRig();
    r.live();
    r.down("KeyW");
    r.down("KeyD");
    const { move } = r.svc.sampleFrame();
    expect(Math.hypot(move.x, move.y)).toBeCloseTo(1, 12);
    expect(move.x).toBeGreaterThan(0);
    expect(move.y).toBeGreaterThan(0);
  });

  it("a movement key held across a pause is still held on resume (a phase change clears edges, not held keys)", () => {
    const r = makeRig();
    r.live();
    r.down("KeyW");
    r.svc.setSessionPhase("PAUSED");
    r.svc.setSessionPhase("RUN_ACTIVE");
    expect(r.svc.sampleFrame().move).toEqual({ x: 0, y: 1 });
  });

  it("a key released while paused is not held on resume", () => {
    const r = makeRig();
    r.live();
    r.down("KeyW");
    r.svc.setSessionPhase("PAUSED");
    r.up("KeyW");
    r.svc.setSessionPhase("RUN_ACTIVE");
    expect(r.svc.sampleFrame().move).toEqual({ x: 0, y: 0 });
  });

  it("losing focus drops held keys", () => {
    const r = makeRig();
    r.live();
    r.down("KeyW");
    r.down("ShiftLeft");
    r.el.dispatchEvent(new Event("blur"));
    const f = r.svc.sampleFrame();
    expect(f.move).toEqual({ x: 0, y: 0 });
    expect(f.buttons).toBe(0);
  });

  it("ignores a key with a browser modifier and an unbound key", () => {
    const r = makeRig();
    r.live();
    r.down("KeyW", { ctrlKey: true });
    r.down("KeyZ");
    r.down("ArrowUp");
    expect(r.svc.sampleFrame().move).toEqual({ x: 0, y: 0 });
  });
});

describe("buttons and edges (R-14.6)", () => {
  it("each bound button sets its own bit in buttons and in pressed", () => {
    const cases: Array<[string, number]> = [
      ["Space", INPUT_BUTTON.JUMP],
      ["ShiftLeft", INPUT_BUTTON.DASH],
      ["KeyR", INPUT_BUTTON.ULTIMATE],
    ];
    for (const [code, bit] of cases) {
      const r = makeRig();
      r.live();
      r.down(code);
      const f = r.svc.sampleFrame();
      expect(f.buttons).toBe(bit);
      expect(f.pressed).toBe(bit);
    }
  });

  it("a press is reported once while the key stays held; release clears buttons", () => {
    const r = makeRig();
    r.live();
    r.down("Space");
    expect(r.svc.sampleFrame().pressed).toBe(INPUT_BUTTON.JUMP);
    const held = r.svc.sampleFrame();
    expect(held.pressed).toBe(0);
    expect(held.buttons).toBe(INPUT_BUTTON.JUMP);
    r.up("Space");
    expect(r.svc.sampleFrame().buttons).toBe(0);
  });

  it("auto-repeat keydowns are not new edges", () => {
    const r = makeRig();
    r.live();
    r.down("Space");
    r.svc.sampleFrame();
    r.down("Space", { repeat: true });
    r.down("Space");
    expect(r.svc.sampleFrame().pressed).toBe(0);
  });

  it("release then press again is a second edge", () => {
    const r = makeRig();
    r.live();
    r.down("ShiftLeft");
    r.svc.sampleFrame();
    r.up("ShiftLeft");
    r.down("ShiftLeft");
    expect(r.svc.sampleFrame().pressed).toBe(INPUT_BUTTON.DASH);
  });

  it("a press and release between two samples is not lost", () => {
    const r = makeRig();
    r.live();
    r.down("ShiftLeft");
    r.up("ShiftLeft");
    const f = r.svc.sampleFrame();
    expect(f.pressed).toBe(INPUT_BUTTON.DASH);
    expect(f.buttons).toBe(0);
  });

  it("a press pending when the phase changes does not survive it (R-18.2)", () => {
    const r = makeRig();
    r.live();
    r.down("Space");
    r.svc.setSessionPhase("PAUSED");
    r.svc.setSessionPhase("RUN_ACTIVE");
    expect(r.svc.sampleFrame().pressed).toBe(0);
  });

  it("a key first pressed while not live is held on entry but not a press", () => {
    const r = makeRig();
    r.svc.setSessionPhase("LEVEL_UP");
    r.down("Space");
    r.live();
    const f = r.svc.sampleFrame();
    expect(f.pressed).toBe(0);
    expect(f.buttons).toBe(INPUT_BUTTON.JUMP);
  });

  it("prevents the default action of a gameplay key only while live", () => {
    const r = makeRig();
    expect(r.key("keydown", "Space").defaultPrevented).toBe(false);
    r.up("Space");
    r.live();
    expect(r.key("keydown", "Space").defaultPrevented).toBe(true);
  });
});

describe("re-offering a frame no tick read (R-18.2, R-14.6)", () => {
  it("noteTicksStepped(0) returns the last sample's edges; the next sample re-offers them under a fresh seq", () => {
    const r = makeRig();
    r.live();
    r.down("Space");
    const latched = r.svc.sampleFrame();
    expect(latched.pressed).toBe(INPUT_BUTTON.JUMP);
    const firstSeq = latched.seq; // the frame object is reused, so read the seq now
    r.svc.noteTicksStepped(0);
    const again = r.svc.sampleFrame();
    expect(again.pressed).toBe(INPUT_BUTTON.JUMP);
    expect(again.seq).not.toBe(firstSeq);
  });

  it("noteTicksStepped(1) says a tick read the edges: the next sample carries none", () => {
    const r = makeRig();
    r.live();
    r.down("ShiftLeft");
    expect(r.svc.sampleFrame().pressed).toBe(INPUT_BUTTON.DASH);
    r.svc.noteTicksStepped(1);
    expect(r.svc.sampleFrame().pressed).toBe(0);
  });

  it("a re-offered edge and a press made after the sample both appear in the next sample", () => {
    const r = makeRig();
    r.live();
    r.down("Space");
    expect(r.svc.sampleFrame().pressed).toBe(INPUT_BUTTON.JUMP);
    r.svc.noteTicksStepped(0);
    r.down("KeyR");
    expect(r.svc.sampleFrame().pressed).toBe(INPUT_BUTTON.JUMP | INPUT_BUTTON.ULTIMATE);
  });

  it("the edge re-offers even though the key was released after the sample", () => {
    const r = makeRig();
    r.live();
    r.down("Space");
    r.up("Space");
    expect(r.svc.sampleFrame().pressed).toBe(INPUT_BUTTON.JUMP);
    r.svc.noteTicksStepped(0);
    const again = r.svc.sampleFrame();
    expect(again.pressed).toBe(INPUT_BUTTON.JUMP);
    expect(again.buttons).toBe(0);
  });

  it("two reports of one zero-tick frame re-offer the edge once, not twice", () => {
    const r = makeRig();
    r.live();
    r.down("Space");
    expect(r.svc.sampleFrame().pressed).toBe(INPUT_BUTTON.JUMP);
    r.svc.noteTicksStepped(0);
    r.svc.noteTicksStepped(0);
    expect(r.svc.sampleFrame().pressed).toBe(INPUT_BUTTON.JUMP);
    r.svc.noteTicksStepped(1);
    expect(r.svc.sampleFrame().pressed).toBe(0);
  });

  it("the report of a frame that latched no edge re-offers nothing", () => {
    const r = makeRig();
    r.live();
    expect(r.svc.sampleFrame().pressed).toBe(0);
    r.svc.noteTicksStepped(0);
    expect(r.svc.sampleFrame().pressed).toBe(0);
  });

  it("edges re-offered after a read are gone: a later zero-tick report cannot resurrect them", () => {
    const r = makeRig();
    r.live();
    r.down("KeyR");
    expect(r.svc.sampleFrame().pressed).toBe(INPUT_BUTTON.ULTIMATE);
    r.svc.noteTicksStepped(1); // a tick read it
    expect(r.svc.sampleFrame().pressed).toBe(0);
    r.svc.noteTicksStepped(0); // this frame latched nothing
    expect(r.svc.sampleFrame().pressed).toBe(0);
  });

  it("a session-state change between the sample and the report drops the edges: no press survives it (R-18.2)", () => {
    const r = makeRig();
    r.live();
    r.down("Space");
    expect(r.svc.sampleFrame().pressed).toBe(INPUT_BUTTON.JUMP);
    r.svc.setSessionPhase("PAUSED");
    r.svc.noteTicksStepped(0);
    r.svc.setSessionPhase("RUN_ACTIVE");
    expect(r.svc.sampleFrame().pressed).toBe(0);
  });

  it("a focus loss between the sample and the report drops the edges too (`08` §10.7)", () => {
    const r = makeRig();
    r.live();
    r.down("Space");
    expect(r.svc.sampleFrame().pressed).toBe(INPUT_BUTTON.JUMP);
    r.doc.defaultView.dispatchEvent(new Event("blur"));
    r.svc.noteTicksStepped(0);
    expect(r.svc.sampleFrame().pressed).toBe(0);
  });
});

describe("document-level keys (`08` §10.7)", () => {
  it("a keydown dispatched on the document moves W while live (`08` §10.7, R-14.6)", () => {
    const r = makeRig();
    r.live();
    r.docDown("KeyW");
    expect(r.svc.sampleFrame().move).toEqual({ x: 0, y: 1 });
  });

  it("a keyup dispatched on the document releases W (`08` §10.7)", () => {
    const r = makeRig();
    r.live();
    r.down("KeyW");
    expect(r.svc.sampleFrame().move).toEqual({ x: 0, y: 1 });
    r.docUp("KeyW");
    expect(r.svc.sampleFrame().move).toEqual({ x: 0, y: 0 });
  });

  it("a document-dispatched gameplay key is not default-prevented outside a live phase (`08` §10.8)", () => {
    const r = makeRig();
    r.svc.setSessionPhase("LEVEL_UP");
    expect(r.docKey("keydown", "KeyR").defaultPrevented).toBe(false);
  });
});

describe("focus loss clears state without pausing (`08` §10.7, `08` Deferred 15)", () => {
  it("a window blur clears held keys (`08` §10.7)", () => {
    const r = makeRig();
    r.live();
    r.down("KeyW");
    expect(r.svc.sampleFrame().move).toEqual({ x: 0, y: 1 });
    r.doc.defaultView.dispatchEvent(new Event("blur"));
    expect(r.svc.sampleFrame().move).toEqual({ x: 0, y: 0 });
  });

  it("a hidden tab clears held keys on visibilitychange (`08` §10.7)", () => {
    const r = makeRig();
    r.live();
    r.down("KeyW");
    expect(r.svc.sampleFrame().move).toEqual({ x: 0, y: 1 });
    r.doc.hidden = true;
    r.doc.dispatchEvent(new Event("visibilitychange"));
    expect(r.svc.sampleFrame().move).toEqual({ x: 0, y: 0 });
  });

  it("a visibilitychange on a visible tab keeps held keys (`08` §10.7)", () => {
    const r = makeRig();
    r.live();
    r.down("KeyW");
    r.doc.hidden = false;
    r.doc.dispatchEvent(new Event("visibilitychange"));
    expect(r.svc.sampleFrame().move).toEqual({ x: 0, y: 1 });
  });

  it("neither focus-loss path requests a pause (`08` Deferred 15)", () => {
    const r = makeRig();
    r.live();
    r.down("KeyW");
    r.doc.defaultView.dispatchEvent(new Event("blur"));
    r.doc.hidden = true;
    r.doc.dispatchEvent(new Event("visibilitychange"));
    expect(r.pause).not.toHaveBeenCalled();
  });
});

describe("phase gating (`08` §10.1)", () => {
  const NOT_LIVE: SessionPhase[] = [
    "BOOTSTRAP",
    "LEVEL_UP",
    "PAUSED",
    "REGION_TRANSITION",
    "RUN_RESULTS",
  ];

  it.each(NOT_LIVE)("%s zeroes move, buttons and pressed while keys are down", (phase) => {
    const r = makeRig();
    r.live();
    r.down("KeyW");
    r.down("Space");
    r.svc.setSessionPhase(phase);
    r.down("ShiftLeft");
    const f = r.svc.sampleFrame();
    expect(f.move).toEqual({ x: 0, y: 0 });
    expect(f.buttons).toBe(0);
    expect(f.pressed).toBe(0);
  });

  it.each<SessionPhase>(["RUN_ACTIVE", "BOSS_INTRO"])(
    "%s is live: keys reach the frame",
    (phase) => {
      const r = makeRig();
      r.svc.setSessionPhase(phase);
      r.down("KeyW");
      r.down("Space");
      const f = r.svc.sampleFrame();
      expect(f.move).toEqual({ x: 0, y: 1 });
      expect(f.buttons).toBe(INPUT_BUTTON.JUMP);
    },
  );

  it("the service starts not live", () => {
    const r = makeRig();
    r.down("KeyW");
    expect(r.svc.sampleFrame().move).toEqual({ x: 0, y: 0 });
  });
});

describe("frame contract (R-14.6)", () => {
  it("seq starts at 0 and increases by one per call", () => {
    const r = makeRig();
    expect([r.svc.sampleFrame().seq, r.svc.sampleFrame().seq, r.svc.sampleFrame().seq]).toEqual([
      0, 1, 2,
    ]);
  });

  it("returns one reused object, with the move vector reused too (no allocation per frame)", () => {
    const r = makeRig();
    const a = r.svc.sampleFrame();
    const move = a.move;
    const b = r.svc.sampleFrame();
    expect(b).toBe(a);
    expect(b.move).toBe(move);
  });

  it("the frame is valid until the next sample: it carries the newest state", () => {
    const r = makeRig();
    r.live();
    r.down("KeyD");
    const f = r.svc.sampleFrame();
    expect(f.move.x).toBe(1);
    r.up("KeyD");
    r.svc.sampleFrame();
    expect(f.move.x).toBe(0);
  });
});

describe("aim (R-4.2, R-14.7, `09` §5.3)", () => {
  it("pointer deltas move yaw and pitch while locked and live; yaw is unclamped", async () => {
    const r = await lockedRig();
    r.mouse(100, 0);
    expect(r.svc.sampleFrame().aimYaw).toBeCloseTo(-100 * LOOK_RAD_PER_PIXEL, 12);
    for (let i = 0; i < 400; i += 1) r.mouse(250, 0);
    expect(r.svc.sampleFrame().aimYaw).toBeLessThan(-Math.PI * 2);
    r.mouse(0, 100);
    expect(r.svc.sampleFrame().aimPitch).toBeCloseTo(
      DEFAULT_CAMERA_PITCH_RAD + 100 * LOOK_RAD_PER_PIXEL,
      12,
    );
  });

  it("the first sampled frame carries the contract's default pitch, which lies inside the R-4.2 clamp", () => {
    const r = makeRig();
    r.live();
    expect(r.svc.sampleFrame().aimPitch).toBe(DEFAULT_CAMERA_PITCH_RAD);
    expect(DEFAULT_CAMERA_PITCH_RAD).toBeGreaterThan(0);
    expect(DEFAULT_CAMERA_PITCH_RAD).toBeGreaterThan(CAM_PITCH_MIN_RAD);
    expect(DEFAULT_CAMERA_PITCH_RAD).toBeLessThan(CAM_PITCH_MAX_RAD);
  });

  it("negative deltas turn the other way", async () => {
    const r = await lockedRig();
    r.mouse(-40, -10);
    const f = r.svc.sampleFrame();
    expect(f.aimYaw).toBeCloseTo(40 * LOOK_RAD_PER_PIXEL, 12);
    expect(f.aimPitch).toBeCloseTo(DEFAULT_CAMERA_PITCH_RAD - 10 * LOOK_RAD_PER_PIXEL, 12);
  });

  it("pitch clamps to the R-4.2 range in both directions", async () => {
    const r = await lockedRig();
    for (let i = 0; i < 40; i += 1) r.mouse(0, 300);
    expect(r.svc.sampleFrame().aimPitch).toBe(CAM_PITCH_MAX_RAD);
    for (let i = 0; i < 80; i += 1) r.mouse(0, -300);
    expect(r.svc.sampleFrame().aimPitch).toBe(CAM_PITCH_MIN_RAD);
  });

  it("sensitivity scales the deltas and never the clamp (R-4.2)", async () => {
    const r = await lockedRig();
    r.svc.setCamSensitivity(2);
    r.mouse(50, 0);
    expect(r.svc.sampleFrame().aimYaw).toBeCloseTo(-50 * LOOK_RAD_PER_PIXEL * 2, 12);
    for (let i = 0; i < 40; i += 1) r.mouse(0, 300);
    expect(r.svc.sampleFrame().aimPitch).toBe(CAM_PITCH_MAX_RAD);
  });

  it("sensitivity is held inside the R-4.2 range and ignores non-finite values", async () => {
    const r = await lockedRig();
    r.svc.setCamSensitivity(1000);
    r.mouse(10, 0);
    expect(r.svc.sampleFrame().aimYaw).toBeCloseTo(
      -10 * LOOK_RAD_PER_PIXEL * CAM_SENSITIVITY_MAX,
      12,
    );
    const r2 = await lockedRig();
    r2.svc.setCamSensitivity(-3);
    r2.mouse(10, 0);
    expect(r2.svc.sampleFrame().aimYaw).toBeCloseTo(
      -10 * LOOK_RAD_PER_PIXEL * CAM_SENSITIVITY_MIN,
      12,
    );
    const r3 = await lockedRig();
    r3.svc.setCamSensitivity(Number.NaN);
    r3.mouse(10, 0);
    expect(r3.svc.sampleFrame().aimYaw).toBeCloseTo(-10 * LOOK_RAD_PER_PIXEL, 12);
  });

  it("pointer movement without the lock, or while not live, does not aim", async () => {
    const unlocked = makeRig();
    unlocked.live();
    unlocked.mouse(500, 500);
    expect(unlocked.svc.sampleFrame().aimYaw).toBe(0);

    const r = await lockedRig();
    r.svc.setSessionPhase("PAUSED");
    r.mouse(500, 500);
    const f = r.svc.sampleFrame();
    expect(f.aimYaw).toBe(0);
    expect(f.aimPitch).toBe(DEFAULT_CAMERA_PITCH_RAD);
  });

  it("aim persists across pause and resume (the accumulator is not reset by a phase change)", async () => {
    const r = await lockedRig();
    r.mouse(100, 0);
    r.svc.setSessionPhase("PAUSED");
    expect(r.svc.sampleFrame().aimYaw).toBeCloseTo(-100 * LOOK_RAD_PER_PIXEL, 12);
  });
});

describe("a glitch mouse event never turns the view (feedback 1.2)", () => {
  it("drops a single event of -1790 px whole, and still takes the normal ones around it", async () => {
    const r = await lockedRig();
    r.mouse(-10, 0);
    const before = r.svc.sampleFrame().aimYaw;
    r.mouse(-1790, 0);
    r.mouse(0, 5000);
    const after = r.svc.sampleFrame();
    expect(after.aimYaw).toBe(before);
    expect(after.aimPitch).toBe(DEFAULT_CAMERA_PITCH_RAD);
    r.mouse(-10, 0);
    expect(r.svc.sampleFrame().aimYaw).toBeCloseTo(before + 10 * LOOK_RAD_PER_PIXEL, 12);
  });
});

describe("Esc held while closing the menu (feedback 3.1)", () => {
  it("holds a lock request made while Esc is down until Esc is released", async () => {
    const r = makeRig();
    r.live();
    r.docDown("Escape");
    await r.svc.requestPointerLock();
    expect(r.el.lockRequests).toBe(0);
    r.docUp("Escape");
    expect(r.el.lockRequests).toBe(1);
    expect(r.pause).not.toHaveBeenCalled();
  });

  it("asks for the lock at once when Esc is not down", async () => {
    const r = makeRig();
    r.live();
    await r.svc.requestPointerLock();
    expect(r.el.lockRequests).toBe(1);
  });
});

describe("pointer lock (`08` §10.3)", () => {
  it("losing the lock while live is the pause request, once", async () => {
    const r = await lockedRig();
    r.doc.pointerLockElement = null;
    r.doc.dispatchEvent(new Event("pointerlockchange"));
    expect(r.pause).toHaveBeenCalledTimes(1);
    r.doc.dispatchEvent(new Event("pointerlockchange"));
    expect(r.pause).toHaveBeenCalledTimes(1);
  });

  it("losing the lock in BOSS_INTRO is also the pause request", async () => {
    const r = makeRig();
    r.svc.setSessionPhase("BOSS_INTRO");
    await r.svc.requestPointerLock();
    r.doc.exitPointerLock();
    expect(r.pause).toHaveBeenCalledTimes(1);
  });

  it("gaining the lock does not request a pause", async () => {
    const r = await lockedRig();
    expect(r.pause).not.toHaveBeenCalled();
  });

  it("losing the lock while not live is not a pause request", async () => {
    const r = await lockedRig();
    r.svc.setSessionPhase("PAUSED"); // releases the lock itself
    expect(r.pause).not.toHaveBeenCalled();
    await r.svc.requestPointerLock();
    r.doc.exitPointerLock();
    expect(r.pause).not.toHaveBeenCalled();
  });

  it("leaving a live phase releases the lock itself and raises no pause request", async () => {
    const r = await lockedRig();
    r.svc.setSessionPhase("LEVEL_UP");
    expect(r.doc.exitCalls).toBe(1);
    expect(r.doc.pointerLockElement).toBeNull();
    expect(r.pause).not.toHaveBeenCalled();
  });

  it("returning to a live phase after the service dropped the lock takes the lock back", async () => {
    const r = await lockedRig();
    r.svc.setSessionPhase("LEVEL_UP");
    expect(r.doc.pointerLockElement).toBeNull();
    r.svc.setSessionPhase("RUN_ACTIVE");
    await Promise.resolve();
    expect(r.doc.pointerLockElement, "the card click must not strand the mouse look").toBe(r.el);
    expect(r.pause, "re-acquiring is not a pause").not.toHaveBeenCalled();
  });

  it("returning live does not request the lock when the player never held it", () => {
    const r = makeRig();
    r.svc.setSessionPhase("LEVEL_UP");
    r.svc.setSessionPhase("RUN_ACTIVE");
    expect(r.el.lockRequests).toBe(0);
  });

  it("live `P` releases the held lock exactly once and the pause arrives on the edge", async () => {
    const r = await lockedRig();
    const press = r.key("keydown", "KeyP");
    expect(press.defaultPrevented, "the acting branch prevents the default").toBe(true);
    expect(r.doc.exitCalls, "exactly one exit").toBe(1);
    expect(r.pause, "the pause arrives on the lock→unlock edge").toHaveBeenCalledTimes(1);
    r.key("keydown", "KeyP", { repeat: true });
    expect(r.doc.exitCalls, "a repeat is not a second release").toBe(1);
    const f = r.svc.sampleFrame();
    expect(f.pressed, "`P` sets no button bit (`02` §3.5)").toBe(0);
    expect(f.buttons, "`P` sets no button bit (`02` §3.5)").toBe(0);
  });

  it("auto-repeat `P` arriving live and locked is inert: no preventDefault, no exit, no pause (`08` §10.6)", async () => {
    // A player holding `P` across the lock acquisition: the browser's auto-repeat
    // keydowns reach the service while the session is still live and the lock is
    // still held. Rising-edge policy (`08` §10.6): a repeat acts on nothing and
    // prevents nothing, exactly like any other unbound key (`08` §10.8).
    const r = await lockedRig();
    const repeat = r.key("keydown", "KeyP", { repeat: true });
    expect(repeat.defaultPrevented, "a repeat prevents nothing").toBe(false);
    expect(r.doc.exitCalls, "a repeat calls no exitPointerLock").toBe(0);
    expect(r.pause, "a repeat requests no pause").not.toHaveBeenCalled();
    expect(r.doc.pointerLockElement, "the lock survives the repeat").toBe(r.el);
  });

  it("a modified `P` is a browser chord (`08` §10.5): it releases nothing and is not prevented", async () => {
    const r = await lockedRig();
    const press = r.key("keydown", "KeyP", { ctrlKey: true });
    expect(press.defaultPrevented).toBe(false);
    expect(r.doc.exitCalls).toBe(0);
    expect(r.pause).not.toHaveBeenCalled();
    expect(r.doc.pointerLockElement).toBe(r.el);
  });

  it("`P` while paused releases nothing — resume stays owned by the pause menu", () => {
    const r = makeRig();
    r.svc.setSessionPhase("PAUSED");
    const press = r.key("keydown", "KeyP");
    expect(press.defaultPrevented).toBe(false);
    expect(r.doc.exitCalls).toBe(0);
    expect(r.pause).not.toHaveBeenCalled();
  });

  it("`P` with the lock granted after the pause is inert: the UI owns `P` (`08` §10.3, §10.5)", async () => {
    // Reachable state: the player pressed `Esc` and the UI paused the session, and
    // the pointer-lock grant for the earlier click's request only lands afterwards
    // (the same late-grant path `08` §10.3 documents). That leaves `locked` with the
    // session outside the live set, where `P` is the pause menu's resume alias — so
    // the live-`P` release branch must stay inert on every observable effect.
    const r = makeRig();
    r.svc.setSessionPhase("PAUSED");
    await r.svc.requestPointerLock(); // the late grant: the rig is locked AND paused
    expect(r.doc.pointerLockElement).toBe(r.el);
    expect(r.doc.exitCalls).toBe(0);
    const press = r.key("keydown", "KeyP");
    expect(press.defaultPrevented, "inert: nothing is prevented").toBe(false);
    expect(r.doc.exitCalls, "inert: no exitPointerLock").toBe(0);
    expect(r.pause, "inert: no pause request").not.toHaveBeenCalled();
    // Held bits survive a phase change, so resuming reads back anything the keydown
    // wrote into them; a fresh press writes pending. Both must be untouched.
    r.live();
    const f = r.svc.sampleFrame();
    expect(f.buttons, "`P` wrote no held bit (`02` §3.5)").toBe(0);
    expect(f.pressed, "`P` wrote no pending bit").toBe(0);
  });

  it("live `P` with no lock held releases nothing and is not prevented", () => {
    const r = makeRig();
    r.live();
    const press = r.key("keydown", "KeyP");
    expect(press.defaultPrevented).toBe(false);
    expect(r.doc.exitCalls).toBe(0);
    expect(r.pause).not.toHaveBeenCalled();
  });

  it("releasePointerLock is a no-op while no lock is held", () => {
    const r = makeRig();
    r.svc.releasePointerLock();
    expect(r.doc.exitCalls).toBe(0);
    expect(r.pause).not.toHaveBeenCalled();
  });

  it("changing between the two live phases keeps the lock", async () => {
    const r = await lockedRig();
    r.svc.setSessionPhase("BOSS_INTRO");
    expect(r.doc.exitCalls).toBe(0);
    expect(r.doc.pointerLockElement).toBe(r.el);
  });

  it("requestPointerLock focuses the target, locks it, and propagates a refusal", async () => {
    const r = makeRig();
    await r.svc.requestPointerLock();
    expect(r.el.focusCalls).toBe(1);
    expect(r.el.lockRequests).toBe(1);
    expect(r.doc.pointerLockElement).toBe(r.el);
    const refused = makeRig();
    refused.el.rejectLock = true;
    await expect(refused.svc.requestPointerLock()).rejects.toThrow("refused");
    expect(refused.el.lockRequests).toBe(1); // no automatic retry
  });

  it("a click while live and unlocked requests the lock; a click while paused does not", async () => {
    const r = makeRig();
    r.live();
    r.el.dispatchEvent(new Event("click"));
    expect(r.el.lockRequests).toBe(1);
    r.el.dispatchEvent(new Event("click")); // already locked
    expect(r.el.lockRequests).toBe(1);

    const p = makeRig();
    p.svc.setSessionPhase("PAUSED");
    p.el.dispatchEvent(new Event("click"));
    expect(p.el.lockRequests).toBe(0);
  });

  it("a refused click request is swallowed (no unhandled rejection)", async () => {
    const r = makeRig();
    r.el.rejectLock = true;
    r.live();
    r.el.dispatchEvent(new Event("click"));
    await Promise.resolve();
    await Promise.resolve();
    expect(r.el.lockRequests).toBe(1);
  });
});

describe("dispose (`08` §10.3)", () => {
  it("removes every listener it added", () => {
    const doc = new FakeDocument();
    const el = new FakeElement(doc);
    const onDoc = countListeners(doc);
    const onEl = countListeners(el);
    const onWin = countListeners(doc.defaultView);
    const svc = createInputService({
      target: el as unknown as HTMLElement,
      onPauseRequest: () => undefined,
    });
    expect(onEl.count()).toBeGreaterThan(0);
    expect(onDoc.count()).toBeGreaterThan(0);
    expect(onWin.count()).toBeGreaterThan(0);
    svc.dispose();
    expect(onEl.count()).toBe(0);
    expect(onDoc.count()).toBe(0);
    expect(onWin.count()).toBe(0);
  });

  it("events after dispose change nothing and raise no pause request", async () => {
    const r = await lockedRig();
    r.svc.dispose();
    r.down("KeyW");
    r.down("Space");
    r.mouse(100, 100);
    r.doc.pointerLockElement = null;
    r.doc.dispatchEvent(new Event("pointerlockchange"));
    const f = r.svc.sampleFrame();
    expect(f.move).toEqual({ x: 0, y: 0 });
    expect(f.buttons).toBe(0);
    expect(f.pressed).toBe(0);
    expect(f.aimYaw).toBe(0);
    expect(r.pause).not.toHaveBeenCalled();
  });

  it("releases the pointer lock, is idempotent, and rejects a later lock request", async () => {
    const r = await lockedRig();
    r.svc.dispose();
    expect(r.doc.pointerLockElement).toBeNull();
    expect(r.doc.exitCalls).toBe(1);
    r.svc.dispose();
    expect(r.doc.exitCalls).toBe(1);
    await expect(r.svc.requestPointerLock()).rejects.toThrow();
  });
});
