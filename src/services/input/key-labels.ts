/**
 * `services/input/key-labels` — `KeyboardEvent.code` to the keycap text (US-QWERTY names, as
 * `08` §10.2 states them). `navigator.keyboard.getLayoutMap()` is not relied on.
 */

const NAMED: Readonly<Record<string, string>> = {
  Space: "Space",
  ShiftLeft: "Left Shift",
  ShiftRight: "Right Shift",
  Escape: "Esc",
  Enter: "Enter",
  Tab: "Tab",
  ArrowLeft: "←",
  ArrowRight: "→",
  ArrowUp: "↑",
  ArrowDown: "↓",
};

/** The keycap text for a `KeyboardEvent.code`; an unknown code is returned as is. */
export function keyLabel(code: string): string {
  const named = NAMED[code];
  if (named !== undefined) return named;
  if (code.startsWith("Key") && code.length === 4) return code.slice(3);
  if (code.startsWith("Digit") && code.length === 6) return code.slice(5);
  return code;
}
