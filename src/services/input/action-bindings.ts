/**
 * `services/input/action-bindings` — the one table of what each action is bound to
 * (R-33.6, R-33.11). The producers, the prompts and the Controls list all read it, so a
 * prompt and a binding can never disagree. Pad entries are standard-mapping button indices
 * (positions, `pad/pad-state`); keyboard entries are `KeyboardEvent.code`. The first entry
 * is the primary binding a prompt draws; the rest are aliases.
 *
 * `INTERACT` and `LOCK_ON` are bound to nothing on either device: no action consumes them
 * (`08` §10.2, `01` Deferred item 16).
 */

import { INPUT_BUTTON } from "@/core/input";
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
] as const;

export type ActionId = (typeof ACTION_IDS)[number];

export interface ActionBinding {
  readonly keyboard: readonly string[];
  readonly pad: readonly number[];
}

export const ACTION_BINDINGS: Readonly<Record<ActionId, ActionBinding>> = {
  jump: { keyboard: ["Space"], pad: [PAD_BUTTON.BOTTOM] },
  dash: { keyboard: ["ShiftLeft"], pad: [PAD_BUTTON.RIGHT_BUMPER, PAD_BUTTON.RIGHT] },
  ultimate: { keyboard: ["KeyR"], pad: [PAD_BUTTON.RIGHT_TRIGGER, PAD_BUTTON.TOP] },
  pause: { keyboard: ["Escape", "KeyP"], pad: [PAD_BUTTON.START] },
  // The keyboard code depends on the card's position; `cardKeyboardCode` maps it.
  cardPick: { keyboard: ["Digit1"], pad: [PAD_BUTTON.BOTTOM] },
  reroll: { keyboard: ["KeyR"], pad: [PAD_BUTTON.LEFT] },
  banish: { keyboard: ["KeyB"], pad: [PAD_BUTTON.TOP] },
  skip: { keyboard: ["Escape"], pad: [PAD_BUTTON.RIGHT] },
  keep: { keyboard: ["KeyK"], pad: [PAD_BUTTON.TOP] },
  retry: { keyboard: ["KeyR"], pad: [PAD_BUTTON.LEFT] },
  camp: { keyboard: ["Escape"], pad: [PAD_BUTTON.RIGHT] },
  tabPrev: { keyboard: ["KeyQ"], pad: [PAD_BUTTON.LEFT_BUMPER] },
  tabNext: { keyboard: ["KeyE"], pad: [PAD_BUTTON.RIGHT_BUMPER] },
  rosterPrev: { keyboard: ["ArrowLeft"], pad: [PAD_BUTTON.DPAD_LEFT] },
  rosterNext: { keyboard: ["ArrowRight"], pad: [PAD_BUTTON.DPAD_RIGHT] },
  confirm: { keyboard: ["Enter"], pad: [PAD_BUTTON.BOTTOM] },
  back: { keyboard: ["Escape"], pad: [PAD_BUTTON.RIGHT] },
  allocate: { keyboard: ["Enter"], pad: [PAD_BUTTON.LEFT] },
};

/** The gameplay actions that set an `InputFrame` bit (R-33.6). */
export const GAMEPLAY_ACTION_BIT = {
  jump: INPUT_BUTTON.JUMP,
  dash: INPUT_BUTTON.DASH,
  ultimate: INPUT_BUTTON.ULTIMATE,
} as const;

/** The keyboard code of the level-up card at `index` (the `1 2 3` shortcuts, `08` §7.4). */
export function cardKeyboardCode(index: number): string {
  return `Digit${index + 1}`;
}

/** Whether `value` names an action. */
export function isActionId(value: string): value is ActionId {
  return (ACTION_IDS as readonly string[]).includes(value);
}
