/**
 * `ui/root/kit/notice` — notice and toast (UI v2 C13).
 *
 * A notice is a one-line, non-modal message with a 6px left accent (`08` §7.5's class); its
 * tone picks the accent and never carries meaning alone, since the line itself says it. A
 * toast is an ink chip announced through `role="status"` that asks to be dismissed
 * {@link TOAST_DISMISS_MS} after it appears; the host removes it in `onDismiss`.
 */

import { useEffect } from "react";

/** How long a toast stays before it asks to be dismissed (UI v2 C13). */
export const TOAST_DISMISS_MS = 2400;

export type NoticeTone = "neutral" | "kept" | "warning";

export interface NoticeProps {
  readonly text: string;
  readonly tone?: NoticeTone;
  readonly testId?: string;
}

export function Notice({ text, tone = "neutral", testId }: NoticeProps) {
  return (
    <p className="hz-notice" data-tone={tone} data-testid={testId}>
      {text}
    </p>
  );
}

export interface ToastViewProps {
  readonly text: string;
  readonly testId?: string;
}

/** The toast's markup, hook-free. */
export function ToastView({ text, testId }: ToastViewProps) {
  return (
    <div className="hz-toast" role="status" data-testid={testId}>
      {text}
    </div>
  );
}

/**
 * Schedule `onDismiss` after `delayMs`; returns the cancel function. The body of the toast's
 * effect, kept separate so it can be tested without a DOM.
 */
export function scheduleDismiss(onDismiss: () => void, delayMs: number = TOAST_DISMISS_MS) {
  const id = setTimeout(onDismiss, delayMs);
  return () => clearTimeout(id);
}

export interface ToastProps extends ToastViewProps {
  /** Called once the toast has been shown for {@link TOAST_DISMISS_MS}. */
  readonly onDismiss: () => void;
}

/** A toast that dismisses itself; a new `text` restarts its timer. */
export function Toast({ text, testId, onDismiss }: ToastProps) {
  useEffect(() => scheduleDismiss(onDismiss), [text, onDismiss]);
  return <ToastView text={text} {...(testId === undefined ? {} : { testId })} />;
}
