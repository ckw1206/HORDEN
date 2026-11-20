/**
 * `ui/start/boot-screen` — `Boot` (N0), the content-load gate (`08` §2.1, §2.3, §2.5.3), drawn
 * inside the Start window (UI v2 §5.1).
 * {@link BootGate} runs the host's `load` on entry. On success it calls `onLoaded`; on
 * failure the panel stays, names the failure, and offers Retry and Back, so the node always
 * has two live exits. The screen builds no service: `load` is a prop.
 */

import { useEffect, useRef, useState } from "react";
import { DEFAULT_LOCALE, InputPrompt, type Locale } from "../root/kit";
import { bootStrings } from "./start-strings";

export type BootStatus = "loading" | "failed";

export interface BootScreenViewProps {
  readonly status: BootStatus;
  /** The failure's message, shown verbatim; ignored while loading. */
  readonly message: string;
  readonly onRetry: () => void;
  readonly onBack: () => void;
  /** The settings store's locale; English when absent. */
  readonly locale?: Locale;
}

/**
 * The Start window's body in both states. Back is live in both, so the node is never a trap.
 * The loading bar is indeterminate: the load reports no progress, so none is drawn.
 */
export function BootScreenView({
  status,
  message,
  onRetry,
  onBack,
  locale = DEFAULT_LOCALE,
}: BootScreenViewProps) {
  const failed = status === "failed";
  const strings = bootStrings(locale);
  return (
    <div className="hz-boot" data-testid="boot-screen" data-status={status}>
      {failed ? (
        <section role="alert" data-testid="boot-failure">
          <p className="hz-boot-heading">{strings.failedHeading}</p>
          <p>{strings.failedDetail}</p>
          <p className="hz-help" data-testid="boot-failure-message">
            {message}
          </p>
          <div className="hz-row">
            <button
              type="button"
              className="hz-btn"
              data-variant="primary"
              data-autofocus="true"
              data-testid="boot-retry"
              onClick={onRetry}
            >
              {strings.retry} <InputPrompt action="confirm" />
            </button>
            <button
              type="button"
              className="hz-btn"
              data-variant="secondary"
              data-testid="boot-back"
              onClick={onBack}
            >
              {strings.back} <InputPrompt action="back" />
            </button>
          </div>
        </section>
      ) : (
        <>
          <p role="status" data-testid="boot-loading">
            {strings.loading}
          </p>
          <progress className="hz-boot-progress" aria-label={strings.loading} />
          <div className="hz-row">
            <button
              type="button"
              className="hz-btn"
              data-variant="secondary"
              data-autofocus="true"
              data-testid="boot-back"
              onClick={onBack}
            >
              {strings.back} <InputPrompt action="back" />
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export interface BootGateProps {
  /** Resolves when content and profile are ready; rejects to show the failure panel. */
  readonly load: () => Promise<void>;
  readonly onLoaded: () => void;
  readonly onBack: () => void;
  /** The settings store's locale; English when absent. */
  readonly locale?: Locale;
}

/** Runs `load` on mount and on every Retry; a result that arrives after Back is dropped. */
export function BootGate({ load, onLoaded, onBack, locale }: BootGateProps) {
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<BootStatus>("loading");
  const [message, setMessage] = useState("");
  // The host's callbacks may change identity every render; only a Retry restarts the load.
  const latest = useRef({ load, onLoaded });
  latest.current = { load, onLoaded };

  useEffect(() => {
    let current = true;
    setStatus("loading");
    latest.current.load().then(
      () => {
        if (current) latest.current.onLoaded();
      },
      (error: unknown) => {
        if (!current) return;
        setMessage(error instanceof Error ? error.message : String(error));
        setStatus("failed");
      },
    );
    return () => {
      current = false;
    };
  }, [attempt]);

  return (
    <BootScreenView
      status={status}
      message={message}
      onRetry={() => setAttempt((n) => n + 1)}
      onBack={onBack}
      {...(locale === undefined ? {} : { locale })}
    />
  );
}
