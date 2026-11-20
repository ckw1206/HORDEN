/**
 * `services/input/pad/pad-state` — one standard-mapping pad, normalised into a reused object
 * (R-33.2). Buttons 0 to 16 and axes 0 to 3 are the W3C standard mapping; the Guide button
 * (16) is never read (the OS owns it). On Linux an unmapped pad in the evdev order of an XInput
 * pad is read through a fixed table into the same positions (R-33.16). The raw `mapping`, counts,
 * first four axes and pressed buttons are kept for the Controls readout (R-33.18).
 */

import { PAD_TRIGGER_AXIS_REST, PAD_XINPUT_HAT_PRESS } from "../constants";

/** The standard mapping's button indices, by position (R-33.6). */
export const PAD_BUTTON = {
  BOTTOM: 0,
  RIGHT: 1,
  LEFT: 2,
  TOP: 3,
  LEFT_BUMPER: 4,
  RIGHT_BUMPER: 5,
  LEFT_TRIGGER: 6,
  RIGHT_TRIGGER: 7,
  BACK: 8,
  START: 9,
  LEFT_STICK: 10,
  RIGHT_STICK: 11,
  DPAD_UP: 12,
  DPAD_DOWN: 13,
  DPAD_LEFT: 14,
  DPAD_RIGHT: 15,
  GUIDE: 16,
} as const;

/** Buttons the producer reads: every standard index but the Guide button. */
export const PAD_READ_MASK = (1 << PAD_BUTTON.GUIDE) - 1;

/** The slice of a `Gamepad` the producer reads (a structural type, so tests need no DOM). */
export interface GamepadLike {
  readonly id: string;
  readonly index: number;
  readonly connected: boolean;
  readonly mapping: string;
  readonly axes: ArrayLike<number>;
  readonly buttons: ArrayLike<{ readonly pressed: boolean; readonly value: number }>;
}

/** How the game reads a pad: the standard mapping, the unmapped XInput layout (R-33.16), or not at all. */
export type PadLayout = "standard" | "xinput" | "none";

/** The raw axes the Controls readout shows (R-33.18). */
export const PAD_RAW_AXES = 4;

/** One polled pad. Axes are raw (up is negative); `buttons` is the pressed bitmask, bit = index. */
export interface PadState {
  connected: boolean;
  /** The pad drives the player: the standard mapping, or the unmapped XInput layout (R-33.16). */
  standard: boolean;
  layout: PadLayout;
  /** The browser's `mapping`, `axes.length` and `buttons.length`, as reported (R-33.18). */
  mapping: string;
  axisCount: number;
  buttonCount: number;
  /** Raw axes 0 to 3 and the raw pressed bitmask (bit = the browser's index, first 32), for R-33.18. */
  readonly rawAxes: number[];
  rawButtons: number;
  index: number;
  id: string;
  lx: number;
  ly: number;
  rx: number;
  ry: number;
  /** Analog trigger values (button.value, else 0 or 1 from `pressed`). */
  lt: number;
  rt: number;
  buttons: number;
  /**
   * R-33.19: the id whose axis 4 (left) or 5 (right) has rested as a trigger in this slot ("" for
   * none), and the same before this poll's clear, so a slot that reads the same pad again keeps it.
   */
  ltAxisId: string;
  rtAxisId: string;
  prevLtAxisId: string;
  prevRtAxisId: string;
}

export function createPadState(): PadState {
  return {
    connected: false,
    standard: false,
    layout: "none",
    mapping: "",
    axisCount: 0,
    buttonCount: 0,
    rawAxes: [0, 0, 0, 0],
    rawButtons: 0,
    index: 0,
    id: "",
    lx: 0,
    ly: 0,
    rx: 0,
    ry: 0,
    lt: 0,
    rt: 0,
    buttons: 0,
    ltAxisId: "",
    rtAxisId: "",
    prevLtAxisId: "",
    prevRtAxisId: "",
  };
}

function finite(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) ? value : 0;
}

function triggerValue(
  b: { readonly pressed: boolean; readonly value: number } | undefined,
): number {
  if (b === undefined) return 0;
  const v = finite(b.value);
  return v > 0 ? v : b.pressed ? 1 : 0;
}

/**
 * R-33.16: the unmapped XInput layout, as Linux's evdev orders an xpad-class pad (and so the
 * Steam Input virtual pad): buttons A B X Y LB RB Back Start Guide LS RS, axes LX LY LT RX RY RT
 * HatX HatY, a trigger axis resting at -1. Raw button `i` is standard button `XINPUT_BUTTONS[i]`.
 */
const XINPUT_BUTTONS = [
  PAD_BUTTON.BOTTOM,
  PAD_BUTTON.RIGHT,
  PAD_BUTTON.LEFT,
  PAD_BUTTON.TOP,
  PAD_BUTTON.LEFT_BUMPER,
  PAD_BUTTON.RIGHT_BUMPER,
  PAD_BUTTON.BACK,
  PAD_BUTTON.START,
  PAD_BUTTON.GUIDE,
  PAD_BUTTON.LEFT_STICK,
  PAD_BUTTON.RIGHT_STICK,
] as const;
/** The sticks and triggers; the two hat axes are read when present. */
const XINPUT_AXES = 6;
/** An XInput pad by name, or Valve's Steam Input virtual pad (vendor 28de) by id. */
const XINPUT_ID = /x-?box|xinput|^28de-|vendor:\s*28de\b/i;

function isXInputLayout(gamepad: GamepadLike, linux: boolean): boolean {
  return (
    linux &&
    gamepad.mapping === "" &&
    gamepad.axes.length >= XINPUT_AXES &&
    gamepad.buttons.length >= XINPUT_BUTTONS.length &&
    XINPUT_ID.test(gamepad.id)
  );
}

/** A raw trigger axis (-1 at rest, 1 pulled) as a 0-to-1 value; an unmoved axis reported as 0 reads 0. */
function rawTrigger(axis: number | undefined): number {
  const v = finite(axis);
  // The axis's lower half reads 0, so R-33.5's press point needs three quarters of the pull.
  return v > 0 ? v : 0;
}

function readXInput(gamepad: GamepadLike, out: PadState): void {
  const a = gamepad.axes;
  out.lx = finite(a[0]);
  out.ly = finite(a[1]);
  out.rx = finite(a[3]);
  out.ry = finite(a[4]);
  out.lt = rawTrigger(a[2]);
  out.rt = rawTrigger(a[5]);
  let mask = 0;
  for (let i = 0; i < XINPUT_BUTTONS.length; i += 1) {
    if (gamepad.buttons[i]!.pressed) mask |= 1 << XINPUT_BUTTONS[i]!;
  }
  const hx = finite(a[6]);
  const hy = finite(a[7]);
  if (hx <= -PAD_XINPUT_HAT_PRESS) mask |= 1 << PAD_BUTTON.DPAD_LEFT;
  if (hx >= PAD_XINPUT_HAT_PRESS) mask |= 1 << PAD_BUTTON.DPAD_RIGHT;
  if (hy <= -PAD_XINPUT_HAT_PRESS) mask |= 1 << PAD_BUTTON.DPAD_UP;
  if (hy >= PAD_XINPUT_HAT_PRESS) mask |= 1 << PAD_BUTTON.DPAD_DOWN;
  out.buttons = mask & PAD_READ_MASK;
}

function readRaw(gamepad: GamepadLike, out: PadState): void {
  out.mapping = gamepad.mapping;
  out.axisCount = gamepad.axes.length;
  out.buttonCount = gamepad.buttons.length;
  for (let i = 0; i < PAD_RAW_AXES; i += 1) out.rawAxes[i] = finite(gamepad.axes[i]);
  let raw = 0;
  const n = Math.min(gamepad.buttons.length, 32);
  for (let i = 0; i < n; i += 1) if (gamepad.buttons[i]!.pressed) raw |= 1 << i;
  out.rawButtons = raw >>> 0;
}

/**
 * Copy `gamepad` into `out` (no allocation). `linux` is the platform, read once by the source:
 * the XInput table (R-33.16) and the trigger axes of a standard xpad-class pad (R-33.19) are
 * Linux evdev orders.
 */
export function readGamepad(gamepad: GamepadLike, out: PadState, linux: boolean): void {
  out.connected = gamepad.connected;
  out.index = gamepad.index;
  out.id = gamepad.id;
  readRaw(gamepad, out);
  if (isXInputLayout(gamepad, linux)) {
    out.standard = true;
    out.layout = "xinput";
    readXInput(gamepad, out);
    return;
  }
  out.standard = gamepad.mapping === "standard";
  out.layout = out.standard ? "standard" : "none";
  out.lx = finite(gamepad.axes[0]);
  out.ly = finite(gamepad.axes[1]);
  out.rx = finite(gamepad.axes[2]);
  out.ry = finite(gamepad.axes[3]);
  out.lt = triggerValue(gamepad.buttons[PAD_BUTTON.LEFT_TRIGGER]);
  out.rt = triggerValue(gamepad.buttons[PAD_BUTTON.RIGHT_TRIGGER]);
  // R-33.19: Firefox on Linux gives a standard xpad-class pad's analog triggers (ABS_Z, ABS_RZ)
  // as exactly two extra axes, 4 and 5, and never presses buttons 6 and 7; read whichever is
  // pulled further. Each axis counts as a trigger only once it has rested at the trigger rest
  // point. Any other axis count (a Bluetooth pad's right stick on 4 and 5) never reads them.
  if (linux && out.standard && gamepad.axes.length === XINPUT_AXES && XINPUT_ID.test(out.id)) {
    const z = finite(gamepad.axes[4]);
    const rz = finite(gamepad.axes[5]);
    if (out.prevLtAxisId === out.id || z <= PAD_TRIGGER_AXIS_REST) out.ltAxisId = out.id;
    if (out.prevRtAxisId === out.id || rz <= PAD_TRIGGER_AXIS_REST) out.rtAxisId = out.id;
    if (out.ltAxisId === out.id) out.lt = Math.max(out.lt, rawTrigger(z));
    if (out.rtAxisId === out.id) out.rt = Math.max(out.rt, rawTrigger(rz));
  }
  let mask = 0;
  const n = Math.min(gamepad.buttons.length, PAD_BUTTON.GUIDE);
  for (let i = 0; i < n; i += 1) {
    if (gamepad.buttons[i]!.pressed) mask |= 1 << i;
  }
  out.buttons = mask;
}

/** Empty the slot before a poll; the R-33.19 latch survives only if this poll reads the same pad. */
export function clearPadState(out: PadState): void {
  out.prevLtAxisId = out.ltAxisId;
  out.prevRtAxisId = out.rtAxisId;
  out.ltAxisId = out.rtAxisId = "";
  out.connected = false;
  out.standard = false;
  out.layout = "none";
  out.id = "";
  out.mapping = "";
  out.axisCount = out.buttonCount = out.rawButtons = 0;
  for (let i = 0; i < PAD_RAW_AXES; i += 1) out.rawAxes[i] = 0;
  out.lx = out.ly = out.rx = out.ry = out.lt = out.rt = 0;
  out.buttons = 0;
}
