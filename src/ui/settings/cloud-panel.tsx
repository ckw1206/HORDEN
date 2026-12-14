/**
 * `ui/settings/cloud-panel` — the Cloud save rows of the Settings tab and the conflict dialog
 * (`17-backend-and-services.md` §9.4, §10). Both read one {@link CloudPort}; neither knows what
 * sits behind it.
 */

import { useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { Confirm, formatNumber, Notice, type Locale } from "../root/kit";
import { cloudStrings, type CloudStrings } from "./cloud-strings";
import { LeaderboardRows } from "./leaderboard-panel";
import type {
  CloudConflictSide,
  CloudFactKey,
  CloudMessage,
  CloudPort,
  CloudSyncStatus,
} from "./cloud-view";

const STATUS_KEY: Readonly<Record<CloudSyncStatus, keyof CloudStrings>> = {
  idle: "statusIdle",
  syncing: "statusSyncing",
  offline: "statusOffline",
  error: "statusError",
};

const MESSAGE_KEY: Readonly<Record<CloudMessage, keyof CloudStrings>> = {
  signInFailed: "signInFailed",
  deleted: "deleted",
  deleteFailed: "deleteFailed",
};

const FACT_KEY: Readonly<Record<CloudFactKey, keyof CloudStrings>> = {
  essence: "factEssence",
  gold: "factGold",
  heroes: "factHeroes",
  runs: "factRuns",
  bestScore: "factBestScore",
  tier: "factTier",
};

/** Where the privacy page lives (a static file in `public/`). */
export function privacyHref(base: string): string {
  return `${base}privacy.html`;
}

/** Where the terms of service live (a static file in `public/`). */
export function termsHref(base: string): string {
  return `${base}terms.html`;
}

/** The legal pages open in the game's language (`?lang=` is read by `public/legal.js`). */
function withLang(url: string, locale: Locale): string {
  return `${url}?lang=${locale === "zh-Hant-TW" ? "zh" : "en"}`;
}

export function useCloudState(port: CloudPort) {
  return useSyncExternalStore(port.subscribe, port.getState, port.getState);
}

export interface CloudRowsProps {
  readonly port: CloudPort;
  readonly locale: Locale;
  readonly privacyUrl?: string;
  readonly termsUrl?: string;
}

/**
 * The Start screen's optional sign-in (D-665): a secondary button and one line of help while
 * signed out, one status line once signed in. It is shown only when cloud save is configured.
 */
export function StartCloudEntry({
  port,
  locale,
}: {
  readonly port: CloudPort;
  readonly locale: Locale;
}) {
  const state = useCloudState(port);
  const t = cloudStrings(locale);
  if (state.signedIn) {
    return (
      <p className="hz-start-helper" role="status" data-testid="start-cloud-status">
        {t.startSignedIn}
      </p>
    );
  }
  return (
    <>
      <button
        type="button"
        className="hz-btn"
        data-testid="start-sign-in"
        disabled={state.busy}
        onClick={port.signIn}
      >
        {t.signIn}
      </button>
      <p className="hz-start-helper" data-testid="start-cloud-help">
        {t.startHelp}
      </p>
      {state.message === "signInFailed" ? (
        <Notice text={t.signInFailed} tone="warning" testId="start-cloud-message" />
      ) : null}
    </>
  );
}

interface CaptionProps {
  readonly locale: Locale;
  readonly fallback: string;
  /** The line while signed in; the cloud caption when absent. */
  readonly signedIn?: string;
}

/** A header caption: the device-only line, or the cloud line while signed in. */
export function SettingsCaption({
  port,
  ...props
}: CaptionProps & { readonly port: CloudPort | undefined }) {
  if (port === undefined) return <>{props.fallback}</>;
  return <CloudCaptionText port={port} {...props} />;
}

function CloudCaptionText({
  port,
  locale,
  fallback,
  signedIn,
}: CaptionProps & { readonly port: CloudPort }) {
  const state = useCloudState(port);
  return <>{state.signedIn ? (signedIn ?? cloudStrings(locale).caption) : fallback}</>;
}

/** Shown in place of the Cloud save rows when this build has no backend configured. */
export function CloudUnavailableRows({ locale }: { readonly locale: Locale }) {
  const t = cloudStrings(locale);
  return (
    <section aria-labelledby="hz-cloud-heading" data-testid="cloud-unavailable">
      <h3 id="hz-cloud-heading" className="hz-setting-label">
        {t.heading}
      </h3>
      <div className="hz-setting">
        <div className="hz-setting-text">
          <p className="hz-help">{t.unavailable}</p>
        </div>
        <button type="button" className="hz-btn" disabled data-testid="cloud-sign-in-unavailable">
          {t.signIn}
        </button>
      </div>
    </section>
  );
}

/** Sign-in or status, sync, delete, privacy: the whole Cloud save block of the Progress section. */
export function CloudRows({
  port,
  locale,
  privacyUrl = "privacy.html",
  termsUrl = "terms.html",
}: CloudRowsProps) {
  const state = useCloudState(port);
  const t = cloudStrings(locale);
  const [confirming, setConfirming] = useState(false);
  return (
    <section aria-labelledby="hz-cloud-heading" data-testid="cloud-rows">
      <h3 id="hz-cloud-heading" className="hz-setting-label">
        {t.heading}
      </h3>
      {state.signedIn ? (
        <>
          <div className="hz-setting" data-testid="cloud-signed-in">
            <div className="hz-setting-text">
              <span className="hz-setting-label">{t.signedIn}</span>
              <p className="hz-help" role="status" data-testid="cloud-status">
                {t[STATUS_KEY[state.status]]}
              </p>
            </div>
            <button
              type="button"
              className="hz-btn"
              data-testid="cloud-sync-now"
              disabled={state.busy}
              onClick={port.syncNow}
            >
              {t.syncNow}
            </button>
            <button
              type="button"
              className="hz-btn"
              data-testid="cloud-sign-out"
              disabled={state.busy}
              onClick={port.signOut}
            >
              {t.signOut}
            </button>
          </div>
          <div className="hz-setting" data-testid="cloud-delete">
            <div className="hz-setting-text">
              <span className="hz-setting-label">{t.deleteData}</span>
              <p className="hz-help">{t.deleteHelp}</p>
            </div>
            <button
              type="button"
              className="hz-btn"
              data-variant="danger"
              data-testid="cloud-delete-control"
              disabled={state.busy}
              onClick={() => setConfirming(true)}
            >
              {t.deleteData}
            </button>
          </div>
          {confirming ? (
            <Confirm
              testId="cloud-delete-confirm"
              title={t.deleteTitle}
              message={t.deleteMessage}
              safeLabel={t.deleteCancel}
              confirmLabel={t.deleteConfirm}
              onSafe={() => setConfirming(false)}
              onConfirm={() => {
                setConfirming(false);
                port.deleteData();
              }}
            />
          ) : null}
        </>
      ) : (
        <div className="hz-setting" data-testid="cloud-signed-out">
          <div className="hz-setting-text">
            <span className="hz-setting-label">{t.help}</span>
          </div>
          <button
            type="button"
            className="hz-btn"
            data-variant="primary"
            data-testid="cloud-sign-in"
            disabled={state.busy}
            onClick={port.signIn}
          >
            {t.signIn}
          </button>
        </div>
      )}
      {state.message === null ? null : (
        <Notice
          text={t[MESSAGE_KEY[state.message]]}
          tone={state.message === "deleted" ? "kept" : "warning"}
          testId="cloud-message"
        />
      )}
      <p className="hz-help">
        <a
          href={withLang(termsUrl, locale)}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="cloud-terms"
        >
          {t.terms}
        </a>
        {" · "}
        <a
          href={withLang(privacyUrl, locale)}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="cloud-privacy"
        >
          {t.privacy}
        </a>
      </p>
      {port.leaderboard === undefined ? null : (
        <LeaderboardRows port={port.leaderboard} locale={locale} />
      )}
    </section>
  );
}

function Side({
  label,
  side,
  locale,
  t,
  testId,
}: {
  readonly label: string;
  readonly side: CloudConflictSide;
  readonly locale: Locale;
  readonly t: CloudStrings;
  readonly testId: string;
}) {
  const saved =
    side.updatedAt > 0
      ? new Date(side.updatedAt).toLocaleString(locale === "zh-Hant-TW" ? "zh-TW" : "en-US")
      : t.unknownTime;
  return (
    <div data-testid={testId}>
      <h3 className="hz-setting-label">{label}</h3>
      <dl className="hz-help hz-cloud-conflict-facts">
        {side.facts.map((fact) => (
          <div key={fact.key}>
            <dt>{t[FACT_KEY[fact.key]]}</dt>
            <dd>{formatNumber(fact.value, locale)}</dd>
          </div>
        ))}
        <div>
          <dt>{t.lastSaved}</dt>
          <dd>{saved}</dd>
        </div>
      </dl>
    </div>
  );
}

/**
 * The prompt for a diverged record, a window centred over a scrim. "Decide later" holds focus,
 * since it changes nothing; Esc picks it. It renders nothing when no conflict is pending.
 */
export function CloudConflictDialog({
  port,
  locale,
}: {
  readonly port: CloudPort;
  readonly locale: Locale;
}) {
  const state = useCloudState(port);
  const t = cloudStrings(locale);
  const conflict = state.conflict;
  if (conflict === null) return null;
  return (
    <div className="hz-overlay hz-cloud-conflict-overlay">
      <div
        className="hz-window hz-confirm hz-cloud-conflict"
        role="dialog"
        aria-modal="true"
        aria-labelledby="hz-cloud-conflict-title"
        data-testid="cloud-conflict"
        onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
          if (event.key !== "Escape") return;
          event.preventDefault();
          event.stopPropagation();
          port.resolveConflict("later");
        }}
      >
        <div className="hz-window-bar">
          <h2 id="hz-cloud-conflict-title" className="hz-window-title">
            {t.conflictTitle}
          </h2>
        </div>
        <div className="hz-window-body">
          <p className="hz-confirm-message">
            {t.conflictBody}
            {conflict.heroRecord ? ` ${t.conflictCharacter}` : ""}
          </p>
          <div className="hz-cloud-conflict-sides">
            <Side
              label={t.sideDevice}
              side={conflict.local}
              locale={locale}
              t={t}
              testId="cloud-conflict-local"
            />
            <Side
              label={t.sideCloud}
              side={conflict.remote}
              locale={locale}
              t={t}
              testId="cloud-conflict-remote"
            />
          </div>
          <div className="hz-confirm-actions">
            <button
              type="button"
              className="hz-btn"
              data-variant="primary"
              data-autofocus="true"
              data-testid="cloud-conflict-later"
              autoFocus
              onClick={() => port.resolveConflict("later")}
            >
              {t.decideLater}
            </button>
            <button
              type="button"
              className="hz-btn"
              data-testid="cloud-conflict-device"
              onClick={() => port.resolveConflict("local")}
            >
              {t.keepDevice}
            </button>
            <button
              type="button"
              className="hz-btn"
              data-testid="cloud-conflict-cloud"
              onClick={() => port.resolveConflict("remote")}
            >
              {t.keepCloud}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
