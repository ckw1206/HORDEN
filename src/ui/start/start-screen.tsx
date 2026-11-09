/**
 * `ui/start/start-screen` — `Start` (N-1, `08` §2.5; UI v2 §5.1). The wordmark with the C2
 * tagline, and the `Begin` window: Play (the one primary control, focused first), the C1 helper
 * text, and a Later shelf holding Sign in and Create account. Those two are `<button disabled>`
 * with no handler prop at all and their full label as visible text (`08` §2.4); neither is a
 * screen, a route or a write. `Boot` (N0) renders inside the same window: when `children` is
 * given it replaces the window body (`08` §2.5). The screen reads no content record and no
 * profile (`08` §2.5.3); the content version is the build constant `R-16.8` names.
 */

import type { ReactNode } from "react";
import { CONTENT_VERSION } from "@/content/registry";
import { START_STRINGS } from "./start-strings";

export interface StartScreenProps {
  /** `Start` → `Boot`. */
  readonly onPlay: () => void;
  /** The Boot body, shown in place of the window body while Boot runs. */
  readonly children?: ReactNode;
}

export function StartScreen({ onPlay, children }: StartScreenProps) {
  const booting = children !== undefined && children !== null;
  return (
    <main className="hz-v2 hz-start" data-testid="start-screen" aria-labelledby="hz-start-title">
      <div className="hz-start-title">
        <h1 id="hz-start-title" className="hz-wordmark" tabIndex={-1}>
          {START_STRINGS.title}
        </h1>
        <p className="hz-start-tagline" data-testid="start-tagline">
          {START_STRINGS.tagline}
        </p>
      </div>
      <section className="hz-window hz-start-window" aria-labelledby="hz-begin-title">
        <div className="hz-window-bar">
          <h2 id="hz-begin-title" className="hz-window-title">
            {START_STRINGS.window}
          </h2>
        </div>
        <div className="hz-window-body">
          {booting ? (
            children
          ) : (
            <>
              <button
                type="button"
                className="hz-btn hz-start-play"
                data-variant="primary"
                data-autofocus="true"
                data-testid="start-play"
                onClick={onPlay}
              >
                {START_STRINGS.play} <kbd className="hz-key">Enter</kbd>
              </button>
              <p className="hz-start-helper" data-testid="start-helper">
                {START_STRINGS.helper}
              </p>
              <section className="hz-later" data-testid="start-later">
                <h3 className="hz-later-title">{START_STRINGS.later}</h3>
                <button
                  type="button"
                  className="hz-later-item"
                  disabled
                  data-testid="start-sign-in"
                >
                  {START_STRINGS.signIn}
                </button>
                <button
                  type="button"
                  className="hz-later-item"
                  disabled
                  data-testid="start-create-account"
                >
                  {START_STRINGS.createAccount}
                </button>
              </section>
            </>
          )}
        </div>
      </section>
      <p className="hz-start-version" data-testid="start-version">
        {START_STRINGS.version} {CONTENT_VERSION}
      </p>
    </main>
  );
}
