/**
 * `services/input/input-method` — the active input method and its switching rule (R-33.1).
 * Pure: it counts polled frames, never wall time. The method drives prompts and menu
 * navigation only; both devices always contribute to the `InputFrame` (R-33.7).
 */

import {
  PAD_SWITCH_LOCKOUT_FRAMES,
  PAD_SWITCH_MOUSE_PX,
  PAD_SWITCH_WINDOW_FRAMES,
} from "./constants";

export type InputMethod = "keyboard-mouse" | "gamepad";

export interface InputMethodMachine {
  readonly method: InputMethod;
  /** Pad activity at polled frame `frame`; returns whether the method changed. */
  padActivity(frame: number): boolean;
  /** A non-repeat, non-modifier key, or a mouse button. */
  keyboardMouseActivity(frame: number): boolean;
  /** Pointer travel of `px` at `frame`; switches once the window's total reaches the budget. */
  mouseTravel(frame: number, px: number): boolean;
}

export function createInputMethod(): InputMethodMachine {
  let method: InputMethod = "keyboard-mouse";
  let switchedAt = -PAD_SWITCH_LOCKOUT_FRAMES;
  let windowStart = 0;
  let windowPx = 0;

  function trySwitch(to: InputMethod, frame: number): boolean {
    if (method === to) return false;
    if (frame - switchedAt < PAD_SWITCH_LOCKOUT_FRAMES) return false;
    method = to;
    switchedAt = frame;
    windowPx = 0;
    windowStart = frame;
    return true;
  }

  return {
    get method() {
      return method;
    },
    padActivity: (frame) => trySwitch("gamepad", frame),
    keyboardMouseActivity: (frame) => trySwitch("keyboard-mouse", frame),
    mouseTravel(frame, px) {
      if (method === "keyboard-mouse") return false;
      if (frame - windowStart >= PAD_SWITCH_WINDOW_FRAMES) {
        windowStart = frame;
        windowPx = 0;
      }
      windowPx += px;
      if (windowPx < PAD_SWITCH_MOUSE_PX) return false;
      return trySwitch("keyboard-mouse", frame);
    },
  };
}
