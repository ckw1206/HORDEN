/**
 * `ui/root/kit/confirm` — the confirm dialog (UI v2 C14). The safe option is the primary
 * button and holds focus when the dialog opens; the destructive option is the danger variant.
 * Esc chooses the safe option. The dialog is `role="dialog"` with `aria-modal`.
 */

import type { KeyboardEvent } from "react";

export interface ConfirmProps {
  /** The window title, e.g. the action's name. */
  readonly title: string;
  /** The one-line question, e.g. what the action costs. */
  readonly message: string;
  readonly safeLabel: string;
  readonly confirmLabel: string;
  /** The safe choice; also bound to Esc. */
  readonly onSafe: () => void;
  /** The destructive choice. */
  readonly onConfirm: () => void;
  readonly testId?: string;
}

/** Esc picks the safe option; returns true when the key was consumed. */
export function handleConfirmKey(key: string, onSafe: () => void): boolean {
  if (key !== "Escape") return false;
  onSafe();
  return true;
}

export function Confirm(props: ConfirmProps) {
  const titleId = `${props.testId ?? "hz-confirm"}-title`;
  return (
    <div
      className="hz-window hz-confirm"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid={props.testId}
      onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
        if (handleConfirmKey(event.key, props.onSafe)) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
    >
      <div className="hz-window-bar">
        <h2 id={titleId} className="hz-window-title">
          {props.title}
        </h2>
      </div>
      <div className="hz-window-body">
        <p className="hz-confirm-message">{props.message}</p>
        <div className="hz-confirm-actions">
          <button
            type="button"
            className="hz-btn"
            data-variant="primary"
            data-autofocus="true"
            data-testid="confirm-safe"
            autoFocus
            onClick={props.onSafe}
          >
            {props.safeLabel}
          </button>
          <button
            type="button"
            className="hz-btn"
            data-variant="danger"
            data-testid="confirm-danger"
            onClick={props.onConfirm}
          >
            {props.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
