/**
 * `ui/settings/key-rebinder` — the "Change keys" block of the Controls list (D-670). One row
 * per rebindable action: its name, its key as the bindings table holds it now, and a Change
 * button. Choosing Change listens for the next key: Esc leaves the binding as it was, a key a
 * menu owns is refused, a key another action holds is swapped, anything else is bound. The
 * listener takes the key before the page's own handlers do (capture phase), so the key never
 * also acts as a hub or pause key. The pad is not rebound.
 */

import { useEffect, useState } from "react";
import {
  REBINDABLE_ACTIONS,
  rebindKey,
  type KeyOverrides,
  type RebindableAction,
} from "@/core/contracts";
import { fill, InputPrompt, type Locale } from "../root/kit";
import { controlsStrings, type ControlsStrings } from "./controls-data";

const ACTION_LABEL: Readonly<Record<RebindableAction, keyof ControlsStrings>> = {
  moveForward: "actionMoveForward",
  moveLeft: "actionMoveLeft",
  moveBack: "actionMoveBack",
  moveRight: "actionMoveRight",
  jump: "actionJump",
  dash: "actionDash",
  ultimate: "actionUltimate",
};

export interface KeyRebinderProps {
  readonly locale: Locale;
  /** The saved overrides (`SettingsModel.keyBindings`). */
  readonly keys: KeyOverrides;
  /** Save new overrides. */
  readonly onChange: (overrides: Record<string, string>) => void;
}

/** The text of a key for a status line: the code as the table stores it, tidied. */
function keyText(code: string): string {
  if (code.startsWith("Key") && code.length === 4) return code.slice(3);
  if (code.startsWith("Digit") && code.length === 6) return code.slice(5);
  return code;
}

export function KeyRebinder({ locale, keys, onChange }: KeyRebinderProps) {
  const strings = controlsStrings(locale);
  const [listening, setListening] = useState<RebindableAction | null>(null);
  const [status, setStatus] = useState("");
  const label = (action: RebindableAction): string => strings[ACTION_LABEL[action]];

  useEffect(() => {
    if (listening === null) return undefined;
    const onKeyDown = (event: KeyboardEvent): void => {
      // Modifier presses alone are not a choice: wait for the key they go with.
      if (["ShiftLeft", "ShiftRight"].includes(event.code) && listening !== "dash") return;
      if (event.code === "ControlLeft" || event.code === "ControlRight") return;
      if (event.code === "AltLeft" || event.code === "AltRight") return;
      if (event.code === "MetaLeft" || event.code === "MetaRight") return;
      event.preventDefault();
      event.stopPropagation();
      if (event.code === "Escape") {
        setStatus(strings.rebindCancelled);
        setListening(null);
        return;
      }
      const result = rebindKey(keys, listening, event.code);
      if (result === null) {
        setStatus(fill(strings.rebindReserved, { key: keyText(event.code) }));
        return;
      }
      onChange(result.overrides);
      setStatus(
        result.swapped === null
          ? fill(strings.rebindDone, { action: label(listening), key: keyText(event.code) })
          : fill(strings.rebindSwapped, {
              action: label(listening),
              key: keyText(event.code),
              other: label(result.swapped),
            }),
      );
      setListening(null);
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [listening, keys, locale, onChange]);

  return (
    <div className="hz-rebind" data-testid="key-rebinder">
      <h4 className="hz-setting-heading">{strings.rebindHeading}</h4>
      <ul className="hz-rebind-list">
        {REBINDABLE_ACTIONS.map((action) => (
          <li key={action} className="hz-rebind-row" data-testid={`rebind-${action}`}>
            <span className="hz-rebind-name">{label(action)}</span>
            <span className="hz-rebind-key" data-testid={`rebind-${action}-key`}>
              <InputPrompt action={action} method="keyboard-mouse" />
            </span>
            <button
              type="button"
              className="hz-btn"
              data-testid={`rebind-${action}-change`}
              aria-pressed={listening === action}
              onClick={() => {
                setStatus("");
                setListening(listening === action ? null : action);
              }}
            >
              {listening === action ? strings.rebindListening : strings.rebindChange}
            </button>
          </li>
        ))}
      </ul>
      <div className="hz-rebind-foot">
        <button
          type="button"
          className="hz-btn"
          data-testid="rebind-reset"
          disabled={Object.keys(keys).length === 0}
          onClick={() => {
            setListening(null);
            onChange({});
            setStatus(strings.rebindWasReset);
          }}
        >
          {strings.rebindReset}
        </button>
        <span className="hz-help" role="status" aria-live="polite" data-testid="rebind-status">
          {status}
        </span>
      </div>
    </div>
  );
}
