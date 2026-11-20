/**
 * `services/input/pad/pad-producer` — one polled pad to the per-frame values the input
 * service merges (R-33.3 to R-33.7). Pure given `(PadState, live, settings)`: it reads no
 * clock and draws no random value, and it allocates nothing per frame. Time enters only
 * through the service's `frameDeltaS`, which multiplies the look rates there.
 *
 * Edges are rising edges of the action bits, so a held button never repeats, and the first
 * step after a seed (a connect, a blur, a pad change) makes no edge: a button already down
 * is held, not pressed (R-18.2).
 */

import { GAMEPLAY_ACTION_BIT, ACTION_BINDINGS, type ActionId } from "../action-bindings";
import {
  PAD_CURVE_DEFAULT,
  PAD_DEADZONE_DEFAULT,
  PAD_LOOK_RATE_RAD_S,
  PAD_LOOK_SENS_DEFAULT,
  PAD_PITCH_RATE_RATIO,
  PAD_TRIGGER_PRESS,
  PAD_TRIGGER_RELEASE,
} from "../constants";
import { PAD_BUTTON, type PadState } from "./pad-state";
import { moveMagnitude, shapeStick, type ShapedStick } from "./stick-shape";

export interface PadSettings {
  deadzone: number;
  curve: number;
  lookSensitivity: number;
}

export function defaultPadSettings(): PadSettings {
  return {
    deadzone: PAD_DEADZONE_DEFAULT,
    curve: PAD_CURVE_DEFAULT,
    lookSensitivity: PAD_LOOK_SENS_DEFAULT,
  };
}

/** What one step produces. Reused, valid until the next step. */
export interface PadOutput {
  moveX: number;
  moveY: number;
  /** Radians per second; the service multiplies by the frame delta. */
  yawRate: number;
  pitchRate: number;
  /** Held `INPUT_BUTTON` bits. */
  held: number;
  /** Rising-edge `INPUT_BUTTON` bits. */
  edges: number;
  /** Start went down this step (the pause request, R-33.2). */
  startEdge: boolean;
}

export function createPadOutput(): PadOutput {
  return { moveX: 0, moveY: 0, yawRate: 0, pitchRate: 0, held: 0, edges: 0, startEdge: false };
}

export interface PadProducer {
  /** Produce this frame's values from `pad` (`null` when no standard pad is active). */
  step(pad: PadState | null, settings: PadSettings, out: PadOutput): void;
  /** Forget the previous state: the next step is a seed and makes no edge. */
  reseed(): void;
}

/** Button index to the action bits it sets, built once from the bindings table (R-33.6). */
function buildBitTable(): number[] {
  const table: number[] = new Array<number>(PAD_BUTTON.GUIDE + 1).fill(0);
  const gameplay: readonly (keyof typeof GAMEPLAY_ACTION_BIT)[] = ["jump", "dash", "ultimate"];
  for (let a = 0; a < gameplay.length; a += 1) {
    const id: ActionId = gameplay[a]!;
    const pads = ACTION_BINDINGS[id].pad;
    for (let i = 0; i < pads.length; i += 1) {
      table[pads[i]!] = table[pads[i]!]! | GAMEPLAY_ACTION_BIT[id];
    }
  }
  return table;
}

export function createPadProducer(): PadProducer {
  const bitOf = buildBitTable();
  const shaped: ShapedStick = { dirX: 0, dirY: 0, c: 0 };
  let seeded = false;
  let prevHeld = 0;
  let prevStart = false;
  let ltDown = false;
  let rtDown = false;

  return {
    reseed() {
      seeded = false;
      ltDown = false;
      rtDown = false;
    },

    step(pad, settings, out) {
      out.moveX = 0;
      out.moveY = 0;
      out.yawRate = 0;
      out.pitchRate = 0;
      out.held = 0;
      out.edges = 0;
      out.startEdge = false;
      if (pad === null || !pad.connected || !pad.standard) {
        seeded = false;
        ltDown = false;
        rtDown = false;
        return;
      }

      // R-33.5: a trigger is a button with hysteresis.
      ltDown = ltDown ? pad.lt >= PAD_TRIGGER_RELEASE : pad.lt >= PAD_TRIGGER_PRESS;
      rtDown = rtDown ? pad.rt >= PAD_TRIGGER_RELEASE : pad.rt >= PAD_TRIGGER_PRESS;
      let down = pad.buttons;
      down = ltDown
        ? down | (1 << PAD_BUTTON.LEFT_TRIGGER)
        : down & ~(1 << PAD_BUTTON.LEFT_TRIGGER);
      down = rtDown
        ? down | (1 << PAD_BUTTON.RIGHT_TRIGGER)
        : down & ~(1 << PAD_BUTTON.RIGHT_TRIGGER);

      let held = 0;
      for (let i = 0; i <= PAD_BUTTON.GUIDE; i += 1) {
        if ((down & (1 << i)) !== 0) held |= bitOf[i]!;
      }
      const start = (down & (1 << PAD_BUTTON.START)) !== 0;
      out.held = held;
      if (seeded) {
        out.edges = held & ~prevHeld;
        out.startEdge = start && !prevStart;
      }
      seeded = true;
      prevHeld = held;
      prevStart = start;

      // R-33.3: the left stick moves; y is negated so up is forward.
      shapeStick(pad.lx, pad.ly, settings.deadzone, settings.curve, shaped);
      if (shaped.c > 0) {
        const mag = moveMagnitude(shaped.c);
        out.moveX = shaped.dirX * mag;
        out.moveY = -shaped.dirY * mag;
      }
      // R-33.4: the right stick turns the camera and the aim, as the mouse does.
      shapeStick(pad.rx, pad.ry, settings.deadzone, settings.curve, shaped);
      if (shaped.c > 0) {
        const rate = shaped.c * PAD_LOOK_RATE_RAD_S * settings.lookSensitivity;
        out.yawRate = shaped.dirX * rate;
        out.pitchRate = shaped.dirY * rate * PAD_PITCH_RATE_RATIO;
      }
    },
  };
}
