/**
 * `services/input/pad/pad-state` — one standard-mapping pad, normalised into a reused object
 * (R-33.2). Buttons 0 to 16 and axes 0 to 3 are the W3C standard mapping; the Guide button
 * (16) is never read (the OS owns it).
 */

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

/** One polled pad. Axes are raw (up is negative); `buttons` is the pressed bitmask, bit = index. */
export interface PadState {
  connected: boolean;
  standard: boolean;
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
}

export function createPadState(): PadState {
  return {
    connected: false,
    standard: false,
    index: 0,
    id: "",
    lx: 0,
    ly: 0,
    rx: 0,
    ry: 0,
    lt: 0,
    rt: 0,
    buttons: 0,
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

/** Copy `gamepad` into `out` (no allocation). */
export function readGamepad(gamepad: GamepadLike, out: PadState): void {
  out.connected = gamepad.connected;
  out.standard = gamepad.mapping === "standard";
  out.index = gamepad.index;
  out.id = gamepad.id;
  out.lx = finite(gamepad.axes[0]);
  out.ly = finite(gamepad.axes[1]);
  out.rx = finite(gamepad.axes[2]);
  out.ry = finite(gamepad.axes[3]);
  out.lt = triggerValue(gamepad.buttons[PAD_BUTTON.LEFT_TRIGGER]);
  out.rt = triggerValue(gamepad.buttons[PAD_BUTTON.RIGHT_TRIGGER]);
  let mask = 0;
  const n = Math.min(gamepad.buttons.length, PAD_BUTTON.GUIDE);
  for (let i = 0; i < n; i += 1) {
    if (gamepad.buttons[i]!.pressed) mask |= 1 << i;
  }
  out.buttons = mask;
}

export function clearPadState(out: PadState): void {
  out.connected = false;
  out.standard = false;
  out.id = "";
  out.lx = out.ly = out.rx = out.ry = out.lt = out.rt = 0;
  out.buttons = 0;
}
