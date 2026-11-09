/**
 * `ui/start/start-screen` — `Start` (N-1), the entry screen (`08` §2.5). Play is the one live
 * edge. Sign in and Create account are `<button disabled>` with no handler prop at all and
 * their full label as visible text (`08` §2.4); neither is a screen, a route or a write. The
 * screen reads no content and no profile (`08` §2.5.3).
 */

import { DEFAULT_LOCALE, type Locale } from "../root/kit";
import { startStrings } from "./start-strings";

export interface StartScreenProps {
  /** `Start` → `Boot`. */
  readonly onPlay: () => void;
  /** The settings store's locale; English when absent. */
  readonly locale?: Locale;
}

export function StartScreen({ onPlay, locale = DEFAULT_LOCALE }: StartScreenProps) {
  const strings = startStrings(locale);
  return (
    <main
      lang={locale}
      className="hz-screen hz-start"
      data-testid="start-screen"
      aria-labelledby="hz-start-title"
    >
      <h1 id="hz-start-title" className="hz-wordmark" tabIndex={-1}>
        {strings.title}
      </h1>
      <p className="hz-help" data-testid="start-tagline">
        {strings.tagline}
      </p>
      <div className="hz-stack">
        <button
          type="button"
          className="hz-btn"
          data-variant="primary"
          data-autofocus="true"
          data-testid="start-play"
          onClick={onPlay}
        >
          {strings.play}
        </button>
        <button
          type="button"
          className="hz-btn"
          data-variant="secondary"
          disabled
          data-testid="start-sign-in"
        >
          {strings.signIn}
        </button>
        <button
          type="button"
          className="hz-btn"
          data-variant="secondary"
          disabled
          data-testid="start-create-account"
        >
          {strings.createAccount}
        </button>
      </div>
      <p className="hz-help" data-testid="start-helper">
        {strings.helper}
      </p>
    </main>
  );
}
