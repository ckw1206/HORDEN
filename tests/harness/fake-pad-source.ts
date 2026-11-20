/**
 * `tests/harness/fake-pad-source` — a scripted pad source and the DOM doubles the input
 * service needs, so a pad session runs headless (R-33.2). `makePadRig()` wires a
 * `FakePadSource` into the real `createInputDevices` and `createInputService`; a test
 * moves the fake sticks, presses fake buttons and calls `step`, which samples one frame
 * exactly as `run-driver` does (one `sampleFrame(dt)`, then `noteTicksStepped`).
 */

import { vi } from "vitest";
import type { SessionPhase } from "@/core/content-enums";
import type { InputFrame } from "@/core/input";
import {
  createInputDevices,
  createInputService,
  PAD_BUTTON,
  type InputDevices,
  type InputService,
  type PadSource,
  type PadState,
} from "@/services/input";
import { readGamepad, clearPadState } from "@/services/input/pad/pad-state";

/** One scripted pad. Axes are raw (up is negative); a button is `{ pressed, value }`. */
export interface FakePad {
  id: string;
  mapping: string;
  readonly axes: number[];
  readonly buttons: { pressed: boolean; value: number }[];
}

export const XBOX_ID = "Xbox 360 Controller (XInput STANDARD GAMEPAD)";
export const SONY_ID = "054c-09cc-Wireless Controller";
export const NINTENDO_ID = "57e-2009-Pro Controller";

export class FakePadSource implements PadSource {
  readonly pads: (FakePad | null)[] = [null, null, null, null];
  /** The platform the source reads as (R-33.16): Linux unless a test says otherwise. */
  linux = true;

  connect(id: string = XBOX_ID, index = 0, mapping = "standard"): FakePad {
    const pad: FakePad = {
      id,
      mapping,
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    };
    this.pads[index] = pad;
    return pad;
  }

  disconnect(index = 0): void {
    this.pads[index] = null;
  }

  poll(slots: PadState[]): void {
    for (let i = 0; i < slots.length; i += 1) {
      const pad = this.pads[i] ?? null;
      if (pad === null) {
        clearPadState(slots[i]!);
        continue;
      }
      readGamepad({ ...pad, index: i, connected: true }, slots[i]!, this.linux);
    }
  }
}

/** Press a button (a trigger gets the analog value 1). */
export function press(pad: FakePad, index: number, value = 1): void {
  pad.buttons[index] = { pressed: true, value };
}

export function release(pad: FakePad, index: number): void {
  pad.buttons[index] = { pressed: false, value: 0 };
}

/** Set a trigger's analog value; `pressed` follows a half-travel, as a browser reports it. */
export function setTrigger(pad: FakePad, index: number, value: number): void {
  pad.buttons[index] = { pressed: value >= 0.5, value };
}

export function stick(pad: FakePad, lx: number, ly: number, rx = 0, ry = 0): void {
  pad.axes[0] = lx;
  pad.axes[1] = ly;
  pad.axes[2] = rx;
  pad.axes[3] = ry;
}

class FakeWindow extends EventTarget {}

export class FakeDocument extends EventTarget {
  pointerLockElement: unknown = null;
  hidden = false;
  readonly defaultView: FakeWindow = new FakeWindow();
  exitCalls = 0;
  exitPointerLock(): void {
    this.exitCalls += 1;
    this.pointerLockElement = null;
    this.dispatchEvent(new Event("pointerlockchange"));
  }
}

export class FakeElement extends EventTarget {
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

export interface PadRig {
  readonly source: FakePadSource;
  readonly doc: FakeDocument;
  readonly el: FakeElement;
  readonly devices: InputDevices;
  readonly svc: InputService;
  readonly pause: ReturnType<typeof vi.fn>;
  /** Every frame `step` sampled, copied. */
  readonly frames: InputFrame[];
  /** Move to a phase; `live()` is `RUN_ACTIVE`. */
  phase(next: SessionPhase): void;
  live(): void;
  /** Sample `count` frames of `dt` seconds, each followed by one stepped tick; returns the last. */
  step(count?: number, dt?: number, ticks?: number): InputFrame;
  key(code: string, extra?: Record<string, unknown>): void;
  keyUp(code: string): void;
  mouse(dx: number, dy: number): void;
  mouseDown(): void;
  lock(): void;
  dispose(): void;
}

export function makePadRig(options: { onMenuPress?: (buttons: number) => void } = {}): PadRig {
  const source = new FakePadSource();
  const doc = new FakeDocument();
  const el = new FakeElement(doc);
  const devices = createInputDevices({ padSource: source, doc });
  const pause = vi.fn();
  const svc = createInputService({
    target: el as unknown as HTMLElement,
    onPauseRequest: pause,
    devices,
    ...(options.onMenuPress === undefined ? {} : { onMenuPress: options.onMenuPress }),
  });
  const frames: InputFrame[] = [];
  const event = (type: string, extra: Record<string, unknown>): void => {
    const e = new Event(type, { cancelable: true });
    Object.assign(e, extra);
    doc.dispatchEvent(e);
  };
  return {
    source,
    doc,
    el,
    devices,
    svc,
    pause,
    frames,
    phase: (next) => svc.setSessionPhase(next),
    live: () => svc.setSessionPhase("RUN_ACTIVE"),
    step(count = 1, dt = 1 / 60, ticks = 1) {
      let last: InputFrame | undefined;
      for (let i = 0; i < count; i += 1) {
        const f = svc.sampleFrame(dt);
        svc.noteTicksStepped(ticks);
        last = { ...f, move: { ...f.move } };
        frames.push(last);
      }
      return last!;
    },
    key: (code, extra = {}) =>
      event("keydown", {
        code,
        repeat: false,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        ...extra,
      }),
    keyUp: (code) => event("keyup", { code }),
    mouse: (dx, dy) => event("mousemove", { movementX: dx, movementY: dy }),
    mouseDown: () => event("mousedown", {}),
    lock() {
      doc.pointerLockElement = el;
      doc.dispatchEvent(new Event("pointerlockchange"));
    },
    dispose: () => {
      svc.dispose();
      devices.dispose();
    },
  };
}

export { PAD_BUTTON };
