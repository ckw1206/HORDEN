/**
 * `ui/start/boot-screen` — `Boot` (N0), the content-load gate (`08` §2.1, §2.3, §2.5.3).
 * {@link BootGate} runs the host's `load` on entry. On success it calls `onLoaded`; on
 * failure the panel stays, names the failure, and offers Retry and Back, so the node always
 * has two live exits. The screen builds no service: `load` is a prop.
 */

import { useEffect, useRef, useState } from "react";
import { DEFAULT_LOCALE, type Locale } from "../root/kit";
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

/** The markup of both states. Back is live in both, so the node is never a trap. */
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
    <main
      lang={locale}
      className="hz-screen hz-boot"
      data-testid="boot-screen"
      data-status={status}
      aria-labelledby="hz-boot-title"
    >
      <h1 id="hz-boot-title" className="hz-title" tabIndex={-1}>
        {failed ? strings.failedHeading : strings.heading}
      </h1>
      {failed ? (
        <section role="alert" className="hz-panel" data-testid="boot-failure">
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
              {strings.retry}
            </button>
            <button
              type="button"
              className="hz-btn"
              data-variant="secondary"
              data-testid="boot-back"
              onClick={onBack}
            >
              {strings.back}
            </button>
          </div>
        </section>
      ) : (
        <>
          <p role="status" data-testid="boot-loading">
            {strings.loading}
          </p>
          <div className="hz-row">
            <button
              type="button"
              className="hz-btn"
              data-variant="secondary"
              data-autofocus="true"
              data-testid="boot-back"
              onClick={onBack}
            >
              {strings.back}
            </button>
          </div>
        </>
      )}
    </main>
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
