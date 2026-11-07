/**
 * `ui/start/start-screen` — `Start` (N-1), the entry screen (`08` §2.5). Play is the one live
 * edge. Sign in and Create account are `<button disabled>` with no handler prop at all and
 * their full label as visible text (`08` §2.4); neither is a screen, a route or a write. The
 * screen reads no content and no profile (`08` §2.5.3).
 */

import { START_STRINGS } from "./start-strings";

export interface StartScreenProps {
  /** `Start` → `Boot`. */
  readonly onPlay: () => void;
}

export function StartScreen({ onPlay }: StartScreenProps) {
  return (
    <main
      className="hz-screen hz-start"
      data-testid="start-screen"
      aria-labelledby="hz-start-title"
    >
      <h1 id="hz-start-title" className="hz-wordmark" tabIndex={-1}>
        {START_STRINGS.title}
      </h1>
      <p className="hz-help" data-testid="start-tagline">
        {START_STRINGS.tagline}
      </p>
      <div className="hz-stack">
        <button
          type="button"
          className="hz-btn hz-btn-primary"
          data-autofocus="true"
          data-testid="start-play"
          onClick={onPlay}
        >
          {START_STRINGS.play}
        </button>
        <button type="button" className="hz-btn" disabled data-testid="start-sign-in">
          {START_STRINGS.signIn}
        </button>
        <button type="button" className="hz-btn" disabled data-testid="start-create-account">
          {START_STRINGS.createAccount}
        </button>
      </div>
      <p className="hz-help" data-testid="start-helper">
        {START_STRINGS.helper}
      </p>
    </main>
  );
}
