/**
 * `ui/overlays/settings/controls-data` — the read-only Controls list (`08` §11.1, §10.2).
 * The key map is fixed at these defaults and is not rebindable (`08` §10.4). `INTERACT` is not
 * listed: no MVP action consumes it (`08` §10.2, §2.4). The start-screen rows of §10.2 belong
 * to the start screen and are not repeated here.
 */

/** One binding: the action and the keys that run it. */
export interface ControlBinding {
  readonly id: string;
  readonly action: string;
  readonly keys: string;
}

/** `08` §10.2 default key map, in table order. */
export const CONTROL_BINDINGS: readonly ControlBinding[] = [
  { id: "move", action: "Move", keys: "W A S D" },
  { id: "look", action: "Camera look", keys: "Mouse move" },
  { id: "jump", action: "Jump", keys: "Space" },
  { id: "dash", action: "Dash", keys: "Left Shift" },
  { id: "ultimate", action: "Ultimate", keys: "R" },
  { id: "lock-on", action: "Lock-on / cycle target", keys: "Q" },
  { id: "pause", action: "Pause / resume", keys: "Esc (or P)" },
  { id: "confirm", action: "Menu confirm", keys: "Enter / click" },
  { id: "back", action: "Menu back / cancel", keys: "Esc" },
  { id: "card", action: "Level-up card 1 / 2 / 3", keys: "1 2 3" },
  { id: "card-focus", action: "Level-up focus", keys: "Tab, Shift+Tab, Left, Right" },
  { id: "level-up-actions", action: "Level-up reroll / banish / skip", keys: "R / B / S" },
];

export const CONTROLS_STRINGS = {
  heading: "Controls",
  note: "Read-only: keys cannot be rebound in this version.",
  /** `08` §10.4, §10.5.1: stated as a fact, not shown as a binding. */
  escFact:
    "Esc also releases the mouse. That release belongs to the browser and cannot be changed or intercepted.",
} as const;
