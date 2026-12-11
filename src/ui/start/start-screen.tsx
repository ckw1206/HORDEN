/**
 * `ui/start/start-screen` — `Start` (N-1, `08` §2.5; UI v2 §5.1). The wordmark with the C2
 * tagline, the language menu (C17) at the top right, and the `Begin` window: Play (the one
 * primary control, focused first), the C1 helper text, and a Later shelf holding Sign in and
 * Create account. Those two are `<button disabled>` with no handler prop at all and their full
 * label as visible text (`08` §2.4); neither is a screen, a route or a write. `Boot` (N0)
 * renders inside the same window: when `children` is given it replaces the window body
 * (`08` §2.5). The screen reads no content record and no profile (`08` §2.5.3); the content
 * version is the build constant `R-16.8` names. The language menu reads only the settings
 * store, so it works before Boot (UI v2 §5.1).
 */

import type { ReactNode } from "react";
import { CONTENT_VERSION } from "@/content/registry";
import {
  DEFAULT_LOCALE,
  Glyph,
  InputPrompt,
  LaterShelf,
  LocaleMenu,
  type Locale,
} from "../root/kit";
import { StartCloudEntry, type CloudPort } from "../settings";
import { startStrings } from "./start-strings";

export interface StartScreenProps {
  /** `Start` → `Boot`. */
  readonly onPlay: () => void;
  /** The settings store's locale; English when absent. */
  readonly locale?: Locale;
  /** The language menu's pick; the menu is not drawn without it. */
  readonly onLocale?: (locale: Locale) => void;
  /** Cloud save (D-652): when given, an optional Sign in with Google replaces the two disabled account entries. */
  readonly cloud?: CloudPort | undefined;
  /** The Boot body, shown in place of the window body while Boot runs. */
  readonly children?: ReactNode;
}

export function StartScreen({
  onPlay,
  locale = DEFAULT_LOCALE,
  onLocale,
  cloud,
  children,
}: StartScreenProps) {
  const strings = startStrings(locale);
  const booting = children !== undefined && children !== null;
  return (
    <main
      lang={locale}
      className="hz-v2 hz-start"
      data-testid="start-screen"
      aria-labelledby="hz-start-title"
    >
      <div className="hz-start-title">
        <h1 id="hz-start-title" className="hz-wordmark" tabIndex={-1}>
          {strings.title}
        </h1>
        <p className="hz-start-tagline" data-testid="start-tagline">
          {strings.tagline}
        </p>
      </div>
      {onLocale === undefined ? null : (
        <div className="hz-start-locale">
          <LocaleMenu locale={locale} onChange={onLocale} testId="start-locale" />
        </div>
      )}
      <section className="hz-window hz-start-window" aria-labelledby="hz-begin-title">
        <div className="hz-window-bar">
          <h2 id="hz-begin-title" className="hz-window-title">
            {strings.window}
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
                <Glyph name="play" size={20} />
                <span className="hz-start-play-label">{strings.play}</span>
                <InputPrompt action="confirm" />
              </button>
              <p className="hz-start-helper" data-testid="start-helper">
                {strings.helper}
              </p>
              {cloud === undefined ? (
                <LaterShelf
                  locale={locale}
                  testId="start-later"
                  items={[
                    { label: strings.signIn, testId: "start-sign-in" },
                    { label: strings.createAccount, testId: "start-create-account" },
                  ]}
                />
              ) : (
                <StartCloudEntry port={cloud} locale={locale} />
              )}
            </>
          )}
        </div>
      </section>
      <p className="hz-start-version" data-testid="start-version">
        {strings.version} {CONTENT_VERSION}
      </p>
    </main>
  );
}
