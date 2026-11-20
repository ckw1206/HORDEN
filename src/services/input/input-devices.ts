/**
 * `services/input/input-devices` — the app-lifetime owner of device detection (R-33.1,
 * R-33.2). It polls the pad source once per rendered frame, tracks which standard pad is
 * the active one, runs the "last input wins" machine over pad, keyboard and mouse activity,
 * and tells subscribers when the method or the roster changes. It never touches a clock:
 * time is the polled-frame counter. L3, no `three`, `react` or `zustand`.
 */

import { createInputMethod, type InputMethod } from "./input-method";
import {
  PAD_DEADZONE_DEFAULT,
  PAD_SLOTS,
  PAD_SWITCH_LOCKOUT_FRAMES,
  PAD_SWITCH_STICK,
} from "./constants";
import { classifyPad, type PadProfile } from "./pad/pad-profile";
import type { PadSource } from "./pad/pad-source";
import { createPadState, type PadState } from "./pad/pad-state";
import { stickResponse } from "./pad/stick-shape";

/** A roster change. `wasActive` and `replaced` describe a disconnect of the active pad. */
export interface PadEvent {
  readonly change: "connected" | "disconnected" | "active-changed";
  readonly index: number;
  readonly id: string;
  readonly wasActive: boolean;
  /** Another standard pad took over the active role (no pause notice, R-33.2). */
  readonly replaced: boolean;
}

/** The slice of a document the devices listen to. */
export interface DevicesDocument extends EventTarget {
  readonly hidden: boolean;
  readonly defaultView: EventTarget | null;
}

export interface InputDevicesDeps {
  readonly padSource: PadSource;
  readonly doc: DevicesDocument;
}

export interface InputDevices {
  /** Poll once per rendered frame, before the input service samples. */
  poll(): void;
  getMethod(): InputMethod;
  subscribeMethod(listener: (method: InputMethod) => void): () => void;
  subscribePads(listener: (event: PadEvent) => void): () => void;
  /** The active standard pad's state, or `null`. Reused; valid until the next poll. */
  getActivePad(): PadState | null;
  /** Every slot, index order, connected or not (R-33.18's readout). Reused; valid until the next poll. */
  getPads(): readonly PadState[];
  /** The active pad's profile (name, vendor, glyph family), or `null`. */
  getActiveProfile(): PadProfile | null;
  /** Counts every event that makes held pad state stale: a pad change, a hidden tab, a blur. */
  readonly epoch: number;
  /** The number of connected pads whose mapping is not the standard one (listed, never used). */
  nonStandardCount(): number;
  dispose(): void;
}

const MODIFIER_CODE = /^(Shift|Control|Alt|Meta)(Left|Right)$|^CapsLock$/;

/**
 * R-33.1: a stick is activity when its deflection after the pad deadzone, `s` of R-33.3 (the
 * linear curve), reaches `PAD_SWITCH_STICK`. The deadzone is the default until the settings
 * reach this object (P3).
 */
function stickActive(p: PadState): boolean {
  const l = stickResponse(Math.sqrt(p.lx * p.lx + p.ly * p.ly), PAD_DEADZONE_DEFAULT, 0);
  const r = stickResponse(Math.sqrt(p.rx * p.rx + p.ry * p.ry), PAD_DEADZONE_DEFAULT, 0);
  return l >= PAD_SWITCH_STICK || r >= PAD_SWITCH_STICK;
}

export function createInputDevices(deps: InputDevicesDeps): InputDevices {
  const { padSource, doc } = deps;
  const machine = createInputMethod();
  const slots: PadState[] = [];
  const prevButtons: number[] = [];
  const known: boolean[] = []; // a slot seen connected on the last poll (so a new one seeds)
  for (let i = 0; i < PAD_SLOTS; i += 1) {
    slots.push(createPadState());
    prevButtons.push(0);
    known.push(false);
  }
  const methodListeners: ((m: InputMethod) => void)[] = [];
  const padListeners: ((e: PadEvent) => void)[] = [];
  let frame = 0;
  let activeIndex = -1;
  let lastActiveActivity = -PAD_SWITCH_LOCKOUT_FRAMES;
  let epoch = 0;
  let wasHidden = false;
  let disposed = false;

  function emitMethod(): void {
    const m = machine.method;
    for (let i = 0; i < methodListeners.length; i += 1) methodListeners[i]!(m);
  }

  function emitPad(
    change: PadEvent["change"],
    index: number,
    wasActive: boolean,
    replaced: boolean,
  ): void {
    const event: PadEvent = { change, index, id: slots[index]!.id, wasActive, replaced };
    for (let i = 0; i < padListeners.length; i += 1) padListeners[i]!(event);
  }

  function usable(i: number): boolean {
    return slots[i]!.connected && slots[i]!.standard;
  }

  function firstUsable(): number {
    for (let i = 0; i < PAD_SLOTS; i += 1) if (usable(i)) return i;
    return -1;
  }

  const onKeyDown = (event: Event): void => {
    const e = event as KeyboardEvent;
    if (e.repeat || MODIFIER_CODE.test(e.code)) return;
    if (machine.keyboardMouseActivity(frame)) emitMethod();
  };
  const onMouseDown = (): void => {
    if (machine.keyboardMouseActivity(frame)) emitMethod();
  };
  const onMouseMove = (event: Event): void => {
    const e = event as MouseEvent;
    const px = Math.abs(e.movementX) + Math.abs(e.movementY);
    if (px > 0 && machine.mouseTravel(frame, px)) emitMethod();
  };
  const onBlur = (): void => {
    epoch += 1;
  };
  doc.addEventListener("keydown", onKeyDown);
  doc.addEventListener("mousedown", onMouseDown);
  doc.addEventListener("mousemove", onMouseMove);
  const win = doc.defaultView;
  win?.addEventListener("blur", onBlur);

  const devices: InputDevices = {
    poll() {
      if (disposed) return;
      // A hidden document exposes no pad state: hold everything and re-seed on return.
      if (doc.hidden) {
        wasHidden = true;
        return;
      }
      frame += 1;
      padSource.poll(slots);
      const reseed = wasHidden;
      wasHidden = false;

      for (let i = 0; i < PAD_SLOTS; i += 1) {
        const pad = slots[i]!;
        const isUsable = pad.connected && pad.standard;
        if (!isUsable) {
          if (known[i]) {
            known[i] = false;
            const wasActive = i === activeIndex;
            let replaced = false;
            if (wasActive) {
              activeIndex = -1;
              const next = firstUsable();
              if (next >= 0) {
                activeIndex = next;
                replaced = true;
              }
              epoch += 1;
            }
            emitPad("disconnected", i, wasActive, replaced);
            if (replaced) emitPad("active-changed", activeIndex, false, false);
          }
          prevButtons[i] = 0;
          continue;
        }
        if (!known[i]) {
          known[i] = true;
          prevButtons[i] = pad.buttons; // a seed: a button already down makes no edge
          if (activeIndex < 0) {
            activeIndex = i;
            lastActiveActivity = frame;
            epoch += 1;
          }
          emitPad("connected", i, false, false);
          // The browser exposes a pad only after a press or stick move, so a pad appearing is activity.
          if (!reseed && machine.padActivity(frame)) emitMethod();
          continue;
        }
        if (reseed) {
          prevButtons[i] = pad.buttons;
          continue;
        }
        const rising = pad.buttons & ~prevButtons[i]!;
        prevButtons[i] = pad.buttons;
        if (rising !== 0 || stickActive(pad)) {
          if (i === activeIndex) lastActiveActivity = frame;
          else if (activeIndex < 0 || frame - lastActiveActivity >= PAD_SWITCH_LOCKOUT_FRAMES) {
            activeIndex = i;
            lastActiveActivity = frame;
            epoch += 1;
            emitPad("active-changed", i, false, false);
          }
          if (machine.padActivity(frame)) emitMethod();
        }
      }
      if (reseed) epoch += 1;
    },

    getMethod: () => machine.method,
    subscribeMethod(listener) {
      methodListeners.push(listener);
      return () => {
        const at = methodListeners.indexOf(listener);
        if (at >= 0) methodListeners.splice(at, 1);
      };
    },
    subscribePads(listener) {
      padListeners.push(listener);
      return () => {
        const at = padListeners.indexOf(listener);
        if (at >= 0) padListeners.splice(at, 1);
      };
    },
    getActivePad: () => (activeIndex >= 0 && usable(activeIndex) ? slots[activeIndex]! : null),
    getPads: () => slots,
    getActiveProfile: () => (activeIndex >= 0 ? classifyPad(slots[activeIndex]!.id) : null),
    get epoch() {
      return epoch;
    },
    nonStandardCount() {
      let n = 0;
      for (let i = 0; i < PAD_SLOTS; i += 1) if (slots[i]!.connected && !slots[i]!.standard) n += 1;
      return n;
    },
    dispose() {
      disposed = true;
      doc.removeEventListener("keydown", onKeyDown);
      doc.removeEventListener("mousedown", onMouseDown);
      doc.removeEventListener("mousemove", onMouseMove);
      win?.removeEventListener("blur", onBlur);
      methodListeners.length = 0;
      padListeners.length = 0;
    },
  };
  return devices;
}
