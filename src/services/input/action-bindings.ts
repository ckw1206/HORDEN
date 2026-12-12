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
 * the action's prompt can be driven by the pad in this build (R-33.6: `"all"`, `"in-run"` or
 * `"none"`); where it cannot, a prompt under the gamepad method draws the keycap, so no glyph on
 * screen promises a button that does nothing.
 *
 * `INTERACT` and `LOCK_ON` are bound to nothing on either device: no action consumes them
 * (`08` §10.2, `01` Deferred item 16).
 */

import { REBINDABLE_ACTIONS, effectiveKeys, type KeyOverrides } from "@/core/contracts";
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

/** Where the pad drives an action (R-33.6). */
export type PadDriven = "all" | "in-run" | "none";

export interface ActionBinding {
  readonly keyboard: readonly string[];
  readonly pad: readonly number[];
  /**
   * Where the pad can act on this action (R-33.6): `"all"` everywhere a prompt for it appears,
   * `"in-run"` only in the in-run overlays (the pause's confirm and back; the menus outside a run
   * are P2), `"none"` nowhere yet. A prompt draws the glyph only where the pad works and falls
   * back to the keycap elsewhere.
   */
  readonly padDriven: PadDriven;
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
  jump: { keyboard: ["Space"], pad: [PAD_BUTTON.BOTTOM], padDriven: "all" },
  dash: {
    keyboard: ["ShiftLeft"],
    pad: [PAD_BUTTON.RIGHT_BUMPER, PAD_BUTTON.RIGHT],
    padDriven: "all",
  },
  ultimate: {
    keyboard: ["KeyR"],
    pad: [PAD_BUTTON.RIGHT_TRIGGER, PAD_BUTTON.TOP],
    padDriven: "all",
  },
  pause: { keyboard: ["Escape", "KeyP"], pad: [PAD_BUTTON.START], padDriven: "all" },
  // The card at position `i` is picked by `keyboard[i]`; the pad picks the focused card.
  cardPick: { keyboard: DIGITS, pad: [PAD_BUTTON.BOTTOM], padDriven: "all" },
  reroll: { keyboard: ["KeyR"], pad: [PAD_BUTTON.LEFT], padDriven: "all" },
  banish: { keyboard: ["KeyB"], pad: [PAD_BUTTON.TOP], padDriven: "all" },
  skip: { keyboard: ["Escape"], pad: [PAD_BUTTON.RIGHT], padDriven: "all" },
  retry: { keyboard: ["KeyR"], pad: [PAD_BUTTON.LEFT], padDriven: "all" },
  camp: { keyboard: ["Escape"], pad: [PAD_BUTTON.RIGHT], padDriven: "all" },
  // The bumpers switch every tab strip, in a run and out of one (R-33.17).
  tabPrev: { keyboard: ["KeyQ"], pad: [PAD_BUTTON.LEFT_BUMPER], padDriven: "all" },
  tabNext: { keyboard: ["KeyE"], pad: [PAD_BUTTON.RIGHT_BUMPER], padDriven: "all" },
  // The camp's creature strip keeps the keyboard's arrows; the pad's d-pad moves focus instead.
  rosterPrev: { keyboard: ["ArrowLeft"], pad: [PAD_BUTTON.DPAD_LEFT], padDriven: "none" },
  rosterNext: { keyboard: ["ArrowRight"], pad: [PAD_BUTTON.DPAD_RIGHT], padDriven: "none" },
  // Every menu outside a run is pad-driven too (`ui/shell/pad-menu-nav`, D-669).
  confirm: { keyboard: ["Enter"], pad: [PAD_BUTTON.BOTTOM], padDriven: "all" },
  back: { keyboard: ["Escape"], pad: [PAD_BUTTON.RIGHT], padDriven: "all" },
  allocate: { keyboard: ["Enter"], pad: [PAD_BUTTON.LEFT], padDriven: "none" },
  // Movement is the left stick on the pad, not a button.
  moveForward: { keyboard: ["KeyW"], pad: [], padDriven: "all" },
  moveBack: { keyboard: ["KeyS"], pad: [], padDriven: "all" },
  moveLeft: { keyboard: ["KeyA"], pad: [], padDriven: "all" },
  moveRight: { keyboard: ["KeyD"], pad: [], padDriven: "all" },
  // Focus movement inside the in-run overlays: the d-pad and the left stick (R-33.10).
  navUp: { keyboard: [], pad: [PAD_BUTTON.DPAD_UP], padDriven: "all" },
  navDown: { keyboard: [], pad: [PAD_BUTTON.DPAD_DOWN], padDriven: "all" },
  navLeft: { keyboard: ["ArrowLeft"], pad: [PAD_BUTTON.DPAD_LEFT], padDriven: "all" },
  navRight: { keyboard: ["ArrowRight"], pad: [PAD_BUTTON.DPAD_RIGHT], padDriven: "all" },
};

let keyTableVersion = 0;

/** A counter that moves each time the keyboard half of the table changes (a service rebuilds its key map on it). */
export function keyBindingsVersion(): number {
  return keyTableVersion;
}

/**
 * Point the rebindable actions at the player's keys (`overrides`: an action id to a key code;
 * absent actions take their defaults, D-670). Edits the one table in place, so every reader,
 * the prompts and the Controls list included, follows; replaces each touched entry, so an
 * object a caller kept stays as it was.
 */
export function applyKeyOverrides(overrides: KeyOverrides): void {
  const table = ACTION_BINDINGS as Record<ActionId, ActionBinding>;
  const keys = effectiveKeys(overrides);
  let changed = false;
  for (const action of REBINDABLE_ACTIONS) {
    const entry = table[action];
    if (entry.keyboard.length === 1 && entry.keyboard[0] === keys[action]) continue;
    table[action] = { ...entry, keyboard: [keys[action]] };
    changed = true;
  }
  if (changed) keyTableVersion += 1;
}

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

/** The focus move a menu press asks for outside a run, or `null` when it is no direction. */
export function padMenuMove(button: number): "up" | "down" | "left" | "right" | null {
  if (padBinds("navUp", button)) return "up";
  if (padBinds("navDown", button)) return "down";
  if (padBinds("navLeft", button)) return "left";
  if (padBinds("navRight", button)) return "right";
  return null;
}

/** R-33.17: the tab step a menu press asks for: -1 the previous tab, 1 the next, 0 neither. */
export function padTabStep(button: number): -1 | 0 | 1 {
  if (padBinds("tabPrev", button)) return -1;
  return padBinds("tabNext", button) ? 1 : 0;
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
