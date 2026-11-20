/**
 * `services/input/action-bindings` — the one table of what each action is bound to
 * (R-33.6, R-33.11). The producers, the prompts and the Controls list all read it, so a
 * prompt and a binding can never disagree. Pad entries are standard-mapping button indices
 * (positions, `pad/pad-state`); keyboard entries are `KeyboardEvent.code`. The first entry
 * is the primary binding a prompt draws; the rest are aliases.
 *
 * It is the ONE table: the input service's key map, the pad producer, the in-run menu handlers
 * (`level-up-keys`, `pause-actions`, `results-actions`) and every prompt read it, so a rebinding
 * edits one row and no handler hard-codes a key. `padDriven` says whether every place that draws
 * the action's prompt can be driven by the pad in this build (R-33.6); until it can, a prompt
 * under the gamepad method draws the keycap, so no glyph on screen promises a button that does
 * nothing.
 *
 * `INTERACT` and `LOCK_ON` are bound to nothing on either device: no action consumes them
 * (`08` §10.2, `01` Deferred item 16).
 */

import { INPUT_BUTTON } from "@/core/input";
import { MOVE_BIT } from "./constants";
import { PAD_BUTTON } from "./pad/pad-state";

export const ACTION_IDS = [
  "jump",
  "dash",
  "ultimate",
  "pause",
  "cardPick",
  "reroll",
  "banish",
  "skip",
  "keep",
  "retry",
  "camp",
  "tabPrev",
  "tabNext",
  "rosterPrev",
  "rosterNext",
  "confirm",
  "back",
  "allocate",
  "moveForward",
  "moveBack",
  "moveLeft",
  "moveRight",
  "navUp",
  "navDown",
  "navLeft",
  "navRight",
] as const;

export type ActionId = (typeof ACTION_IDS)[number];

export interface ActionBinding {
  readonly keyboard: readonly string[];
  readonly pad: readonly number[];
  /**
   * The pad can act on this action everywhere a prompt for it appears. False until the screens
   * that draw it are pad-driven (menus outside a run, P2): a prompt then falls back to the keycap.
   */
  readonly padDriven: boolean;
}

const DIGITS = [
  "Digit1",
  "Digit2",
  "Digit3",
  "Digit4",
  "Digit5",
  "Digit6",
  "Digit7",
  "Digit8",
  "Digit9",
];

export const ACTION_BINDINGS: Readonly<Record<ActionId, ActionBinding>> = {
  jump: { keyboard: ["Space"], pad: [PAD_BUTTON.BOTTOM], padDriven: true },
  dash: {
    keyboard: ["ShiftLeft"],
    pad: [PAD_BUTTON.RIGHT_BUMPER, PAD_BUTTON.RIGHT],
    padDriven: true,
  },
  ultimate: {
    keyboard: ["KeyR"],
    pad: [PAD_BUTTON.RIGHT_TRIGGER, PAD_BUTTON.TOP],
    padDriven: true,
  },
  pause: { keyboard: ["Escape", "KeyP"], pad: [PAD_BUTTON.START], padDriven: true },
  // The card at position `i` is picked by `keyboard[i]`; the pad picks the focused card.
  cardPick: { keyboard: DIGITS, pad: [PAD_BUTTON.BOTTOM], padDriven: true },
  reroll: { keyboard: ["KeyR"], pad: [PAD_BUTTON.LEFT], padDriven: true },
  banish: { keyboard: ["KeyB"], pad: [PAD_BUTTON.TOP], padDriven: true },
  skip: { keyboard: ["Escape"], pad: [PAD_BUTTON.RIGHT], padDriven: true },
  keep: { keyboard: ["KeyK"], pad: [PAD_BUTTON.TOP], padDriven: true },
  retry: { keyboard: ["KeyR"], pad: [PAD_BUTTON.LEFT], padDriven: true },
  camp: { keyboard: ["Escape"], pad: [PAD_BUTTON.RIGHT], padDriven: true },
  // Outside a run the menus are not pad-driven until P2, so these draw keycaps under the pad.
  tabPrev: { keyboard: ["KeyQ"], pad: [PAD_BUTTON.LEFT_BUMPER], padDriven: false },
  tabNext: { keyboard: ["KeyE"], pad: [PAD_BUTTON.RIGHT_BUMPER], padDriven: false },
  rosterPrev: { keyboard: ["ArrowLeft"], pad: [PAD_BUTTON.DPAD_LEFT], padDriven: false },
  rosterNext: { keyboard: ["ArrowRight"], pad: [PAD_BUTTON.DPAD_RIGHT], padDriven: false },
  confirm: { keyboard: ["Enter"], pad: [PAD_BUTTON.BOTTOM], padDriven: false },
  back: { keyboard: ["Escape"], pad: [PAD_BUTTON.RIGHT], padDriven: false },
  allocate: { keyboard: ["Enter"], pad: [PAD_BUTTON.LEFT], padDriven: false },
  // Movement is the left stick on the pad, not a button.
  moveForward: { keyboard: ["KeyW"], pad: [], padDriven: true },
  moveBack: { keyboard: ["KeyS"], pad: [], padDriven: true },
  moveLeft: { keyboard: ["KeyA"], pad: [], padDriven: true },
  moveRight: { keyboard: ["KeyD"], pad: [], padDriven: true },
  // Focus movement inside the in-run overlays: the d-pad and the left stick (R-33.10).
  navUp: { keyboard: [], pad: [PAD_BUTTON.DPAD_UP], padDriven: true },
  navDown: { keyboard: [], pad: [PAD_BUTTON.DPAD_DOWN], padDriven: true },
  navLeft: { keyboard: ["ArrowLeft"], pad: [PAD_BUTTON.DPAD_LEFT], padDriven: true },
  navRight: { keyboard: ["ArrowRight"], pad: [PAD_BUTTON.DPAD_RIGHT], padDriven: true },
};

/** The gameplay actions that set an `InputFrame` bit (R-33.6). */
export const GAMEPLAY_ACTION_BIT = {
  jump: INPUT_BUTTON.JUMP,
  dash: INPUT_BUTTON.DASH,
  ultimate: INPUT_BUTTON.ULTIMATE,
} as const;

/** The keyboard code of the level-up card at `index` (the `1 2 3` shortcuts, `08` §7.4); `undefined` past the ninth. */
export function cardKeyboardCode(index: number): string | undefined {
  return ACTION_BINDINGS.cardPick.keyboard[index];
}

/** Whether the key `code` is bound to `action` (read at call time, so a rebinding is followed). */
export function keyBinds(action: ActionId, code: string): boolean {
  return ACTION_BINDINGS[action].keyboard.includes(code);
}

/** Whether the standard-mapping `button` is bound to `action`. */
export function padBinds(action: ActionId, button: number): boolean {
  return ACTION_BINDINGS[action].pad.includes(button);
}

const GAMEPLAY_KEY_BIT: readonly (readonly [ActionId, number])[] = [
  ["moveForward", MOVE_BIT.FORWARD],
  ["moveBack", MOVE_BIT.BACK],
  ["moveLeft", MOVE_BIT.LEFT],
  ["moveRight", MOVE_BIT.RIGHT],
  ["jump", GAMEPLAY_ACTION_BIT.jump],
  ["dash", GAMEPLAY_ACTION_BIT.dash],
  ["ultimate", GAMEPLAY_ACTION_BIT.ultimate],
];

/**
 * The gameplay key map, `KeyboardEvent.code` to bit, built from the table when a service is
 * created (`08` §10.2). The arrow keys are not gameplay keys, and `INTERACT` and `LOCK_ON` are
 * bound to no key.
 */
export function buildKeyBitMap(): Map<string, number> {
  const map = new Map<string, number>();
  for (const [action, bit] of GAMEPLAY_KEY_BIT) {
    for (const code of ACTION_BINDINGS[action].keyboard) map.set(code, bit);
  }
  return map;
}

/** Whether `value` names an action. */
export function isActionId(value: string): value is ActionId {
  return (ACTION_IDS as readonly string[]).includes(value);
}
