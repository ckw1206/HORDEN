/**
 * `services/input/pad/nav-intent` — one polled pad to the menu presses of R-33.10: the
 * rising edge of each face, bumper, Back and Start button, and the four directions, each of
 * which is the d-pad or the left stick and repeats while held. A press is a standard-mapping
 * button index (a stick direction is reported as the d-pad button of that direction), so a
 * menu asks the one bindings table "is this button bound to my action" and never sees a
 * device. Pure given the pad state: it counts polled frames, reads no clock, allocates
 * nothing per frame.
 *
 * The stick counts on its dominant axis only, so a diagonal presses one direction. A
 * direction is pressed above `PAD_NAV_STICK_PRESS` and released below
 * `PAD_NAV_STICK_RELEASE`; held, it repeats after `PAD_NAV_REPEAT_DELAY_FRAMES` polled frames
 * and then every `PAD_NAV_REPEAT_FRAMES`. A button or direction already down when the producer
 * seeds (a connect, a blur, a phase change) makes no press and no repeat until it is
 * released (R-33.8).
 */

import {
  PAD_NAV_REPEAT_DELAY_FRAMES,
  PAD_NAV_REPEAT_FRAMES,
  PAD_NAV_STICK_PRESS,
  PAD_NAV_STICK_RELEASE,
} from "../constants";
import { PAD_BUTTON, type PadState } from "./pad-state";

/** The four directions as d-pad button indices, in the order up, down, left, right. */
const DIRECTION_BUTTON = [
  PAD_BUTTON.DPAD_UP,
  PAD_BUTTON.DPAD_DOWN,
  PAD_BUTTON.DPAD_LEFT,
  PAD_BUTTON.DPAD_RIGHT,
] as const;

/** Buttons whose rising edge is a menu press: faces, bumpers, Back and Start. */
const EDGE_MASK =
  (1 << PAD_BUTTON.BOTTOM) |
  (1 << PAD_BUTTON.RIGHT) |
  (1 << PAD_BUTTON.LEFT) |
  (1 << PAD_BUTTON.TOP) |
  (1 << PAD_BUTTON.LEFT_BUMPER) |
  (1 << PAD_BUTTON.RIGHT_BUMPER) |
  (1 << PAD_BUTTON.BACK) |
  (1 << PAD_BUTTON.START);

/** A direction is inactive, or held through a seed and waiting for its release. */
const IDLE = -1;
const SWALLOWED = -2;

export interface NavOutput {
  /** The buttons pressed this step, one bit per standard-mapping index. */
  pressed: number;
}

export interface NavIntents {
  /** Produce this frame's presses from `pad` (`null` when no standard pad is active). */
  step(pad: PadState | null, out: NavOutput): void;
  /** Forget the previous state: the next step is a seed and presses nothing. */
  reseed(): void;
}

/** Call `visit` with each button index set in a press mask, lowest first. */
export function forEachPress(mask: number, visit: (button: number) => void): void {
  for (let i = 0; i <= PAD_BUTTON.GUIDE; i += 1) {
    if ((mask & (1 << i)) !== 0) visit(i);
  }
}

export function createNavIntents(): NavIntents {
  let seeded = false;
  let prevEdge = 0;
  const age = [IDLE, IDLE, IDLE, IDLE];
  const stickOn = [false, false, false, false];

  /** Whether the stick holds direction `d`, with hysteresis and the dominant axis. */
  function stickHolds(d: number, x: number, y: number): boolean {
    const horizontal = d >= 2;
    const dominant = horizontal ? Math.abs(x) >= Math.abs(y) : Math.abs(y) > Math.abs(x);
    const along = d === 0 ? -y : d === 1 ? y : d === 2 ? -x : x;
    const limit = stickOn[d]! ? PAD_NAV_STICK_RELEASE : PAD_NAV_STICK_PRESS;
    return dominant && along >= limit;
  }

  return {
    reseed() {
      seeded = false;
    },
    step(pad, out) {
      out.pressed = 0;
      if (pad === null || !pad.connected || !pad.standard) {
        seeded = false;
        for (let d = 0; d < 4; d += 1) {
          age[d] = IDLE;
          stickOn[d] = false;
        }
        return;
      }
      const edgeDown = pad.buttons & EDGE_MASK;
      if (seeded) {
        out.pressed |= edgeDown & ~prevEdge;
      }
      prevEdge = edgeDown;
      for (let d = 0; d < 4; d += 1) {
        const stick = stickHolds(d, pad.lx, pad.ly);
        stickOn[d] = stick;
        const held = stick || (pad.buttons & (1 << DIRECTION_BUTTON[d]!)) !== 0;
        if (!held) {
          age[d] = IDLE;
        } else if (!seeded) {
          age[d] = SWALLOWED;
        } else if (age[d] === IDLE) {
          age[d] = 0;
          out.pressed |= 1 << DIRECTION_BUTTON[d]!;
        } else if (age[d]! >= 0) {
          age[d] = age[d]! + 1;
          const since = age[d]! - PAD_NAV_REPEAT_DELAY_FRAMES;
          if (since >= 0 && since % PAD_NAV_REPEAT_FRAMES === 0) {
            out.pressed |= 1 << DIRECTION_BUTTON[d]!;
          }
        }
      }
      seeded = true;
    },
  };
}
