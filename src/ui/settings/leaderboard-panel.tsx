/**
 * `ui/settings/leaderboard-panel` — the Leaderboards block under Cloud save in the Settings tab
 * (`17-backend-and-services.md` §15.6): change your display name, pick a board, read it, see
 * where your recent runs stand. It reads one {@link LeaderboardPort} and knows nothing behind it.
 */

import { useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { formatNumber, Notice, type Locale } from "../root/kit";
import { leaderboardStrings, type LeaderboardStrings } from "./leaderboard-strings";
import type {
  BoardDifficulty,
  BoardMode,
  LeaderboardMessage,
  LeaderboardPort,
  SubmissionView,
} from "./leaderboard-view";

const MESSAGE_KEY: Readonly<Record<LeaderboardMessage, keyof LeaderboardStrings>> = {
  saved: "saved",
  badName: "badName",
  nameTaken: "nameTaken",
  rateLimited: "rateLimited",
  failed: "failed",
};

export const STATUS_KEY: Readonly<Record<SubmissionView, keyof LeaderboardStrings>> = {
  queued: "statusQueued",
  verified: "statusVerified",
  rejected: "statusRejected",
  stale: "statusStale",
  error: "statusError",
};

const DIFFICULTY_KEY: Readonly<Record<BoardDifficulty, keyof LeaderboardStrings>> = {
  Easy: "diffEasy",
  Normal: "diffNormal",
  Hard: "diffHard",
};

/** `m:ss` for a classic clear. */
export function formatClearTime(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

function reasonText(t: LeaderboardStrings, reason: string | null): string | null {
  switch (reason) {
    case null:
      return null;
    case "not-ranked":
    case "incomplete":
      return t.reasonNotRanked;
    case "content-version":
    case "build-mismatch":
      return t.reasonStale;
    case "hash-mismatch":
    case "claim-mismatch":
    case "bad-tape":
    case "illegal-build":
    case "bad-setup":
      return t.reasonBad;
    case "rate-limited":
    case "too-many-pending":
    case "blocked":
    case "busy":
      return t.reasonLimit;
    default:
      return t.reasonOther;
  }
}

function Choice({
  labelledBy,
  testId,
  value,
  choices,
  onPick,
}: {
  readonly labelledBy: string;
  readonly testId: string;
  readonly value: string;
  readonly choices: readonly (readonly [string, string])[];
  readonly onPick: (value: string) => void;
}) {
  return (
    <div className="hz-seg" role="radiogroup" aria-labelledby={labelledBy} data-testid={testId}>
      {choices.map(([id, label]) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={id === value}
          data-testid={`${testId}-${id}`}
          onClick={() => onPick(id)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function useLeaderboardState(port: LeaderboardPort) {
  return useSyncExternalStore(port.subscribe, port.getState, port.getState);
}

function NameInput({
  id,
  t,
  value,
  disabled,
  onChange,
  autoFocus,
}: {
  readonly id: string;
  readonly t: LeaderboardStrings;
  readonly value: string;
  readonly disabled: boolean;
  readonly onChange: (value: string) => void;
  readonly autoFocus?: boolean;
}) {
  return (
    <input
      id={id}
      className="hz-lb-input"
      data-testid={id === "hz-lb-name" ? "lb-name" : "lb-prompt-name"}
      type="text"
      maxLength={16}
      value={value}
      placeholder={t.namePlaceholder}
      disabled={disabled}
      autoFocus={autoFocus}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

function LeaderboardMessageNotice({
  t,
  message,
}: {
  readonly t: LeaderboardStrings;
  readonly message: LeaderboardMessage | null;
}) {
  return message === null ? null : (
    <Notice
      text={t[MESSAGE_KEY[message]]}
      tone={message === "saved" ? "kept" : "warning"}
      testId="lb-message"
    />
  );
}

/**
 * The prompt after the first sign-in (`17` §15.6): the player is already on the boards under a
 * default name and may type their own. Later, or Esc, keeps the default; Settings can change it.
 * It renders nothing unless the controller asks for it.
 */
export function LeaderboardNamePrompt({
  port,
  locale,
}: {
  readonly port: LeaderboardPort;
  readonly locale: Locale;
}) {
  const state = useLeaderboardState(port);
  const [draft, setDraft] = useState<string | null>(null);
  if (!state.namePrompt) return null;
  const t = leaderboardStrings(locale);
  const name = draft ?? state.displayName ?? "";
  return (
    <div
      className="hz-window hz-confirm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hz-lb-prompt-title"
      data-testid="lb-name-prompt"
      onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        port.closeNamePrompt();
      }}
    >
      <div className="hz-window-bar">
        <h2 id="hz-lb-prompt-title" className="hz-window-title">
          {t.welcomeTitle}
        </h2>
      </div>
      <div className="hz-window-body">
        <p className="hz-confirm-message">{t.welcomeMessage}</p>
        <label className="hz-setting-label" htmlFor="hz-lb-prompt-name">
          {t.nameLabel}
        </label>
        <NameInput
          id="hz-lb-prompt-name"
          t={t}
          value={name}
          disabled={state.busy}
          onChange={setDraft}
          autoFocus
        />
        <LeaderboardMessageNotice t={t} message={state.message} />
        <div className="hz-confirm-actions">
          <button
            type="button"
            className="hz-btn"
            data-variant="primary"
            data-testid="lb-prompt-save"
            disabled={state.busy || name.trim().length < 2}
            onClick={() =>
              name.trim() === state.displayName
                ? port.closeNamePrompt()
                : port.saveProfile(name.trim())
            }
          >
            {t.save}
          </button>
          <button
            type="button"
            className="hz-btn"
            data-testid="lb-prompt-later"
            disabled={state.busy}
            onClick={port.closeNamePrompt}
          >
            {t.later}
          </button>
        </div>
      </div>
    </div>
  );
}

export function LeaderboardRows({
  port,
  locale,
}: {
  readonly port: LeaderboardPort;
  readonly locale: Locale;
}) {
  const state = useLeaderboardState(port);
  const t = leaderboardStrings(locale);
  const zh = locale === "zh-Hant-TW";
  const [draft, setDraft] = useState<string | null>(null);
  const name = draft ?? state.displayName ?? "";
  const metric = state.selection.mode === "classic" ? t.colTime : t.colScore;
  const value = (v: number): string =>
    state.selection.mode === "classic" ? formatClearTime(v) : formatNumber(Math.round(v), locale);

  return (
    <section aria-labelledby="hz-lb-heading" data-testid="leaderboard-rows">
      <h3 id="hz-lb-heading" className="hz-setting-label">
        {t.heading}
      </h3>
      <p className="hz-help">{t.help}</p>

      {!state.signedIn ? (
        <p className="hz-help" data-testid="lb-sign-in-first">
          {t.signInFirst}
        </p>
      ) : (
        <>
          <div className="hz-setting" data-testid="lb-profile">
            <div className="hz-setting-text">
              <label className="hz-setting-label" htmlFor="hz-lb-name">
                {t.nameLabel}
              </label>
              <p className="hz-help">{t.nameHelp}</p>
              <NameInput
                id="hz-lb-name"
                t={t}
                value={name}
                disabled={state.busy}
                onChange={setDraft}
              />
            </div>
            <button
              type="button"
              className="hz-btn"
              data-variant="primary"
              data-testid="lb-save"
              disabled={state.busy || name.trim().length < 2 || state.displayName === null}
              onClick={() => {
                port.saveProfile(name.trim());
                setDraft(null);
              }}
            >
              {t.save}
            </button>
          </div>
          <LeaderboardMessageNotice t={t} message={state.message} />
        </>
      )}

      <div className="hz-setting" data-testid="lb-board-pick">
        <div className="hz-setting-text">
          <span className="hz-setting-label" id="hz-lb-mode">
            {t.boardMode}
          </span>
        </div>
        <Choice
          labelledBy="hz-lb-mode"
          testId="lb-mode"
          value={state.selection.mode}
          choices={[
            ["survival", t.modeSurvival],
            ["classic", t.modeClassic],
          ]}
          onPick={(v) => port.select({ mode: v as BoardMode })}
        />
      </div>
      <div className="hz-setting">
        <div className="hz-setting-text">
          <span className="hz-setting-label" id="hz-lb-hero">
            {t.boardHero}
          </span>
        </div>
        <Choice
          labelledBy="hz-lb-hero"
          testId="lb-hero"
          value={state.selection.creatureId}
          choices={state.heroes.map((h) => [h.id, zh ? h.nameZhHant : h.name] as const)}
          onPick={(v) => port.select({ creatureId: v })}
        />
      </div>
      <div className="hz-setting">
        <div className="hz-setting-text">
          <span className="hz-setting-label" id="hz-lb-diff">
            {t.boardDifficulty}
          </span>
        </div>
        <Choice
          labelledBy="hz-lb-diff"
          testId="lb-difficulty"
          value={state.selection.difficulty}
          choices={(["Easy", "Normal", "Hard"] as const).map(
            (d) => [d, t[DIFFICULTY_KEY[d]]] as const,
          )}
          onPick={(v) => port.select({ difficulty: v as BoardDifficulty })}
        />
        <button type="button" className="hz-btn" data-testid="lb-refresh" onClick={port.refresh}>
          {t.refresh}
        </button>
      </div>

      <div data-testid="lb-board" aria-live="polite">
        {state.load === "loading" ? <p className="hz-help">{t.loading}</p> : null}
        {state.load === "error" ? (
          <Notice text={t.loadError} tone="warning" testId="lb-error" />
        ) : null}
        {state.load === "idle" && state.rows.length === 0 ? (
          <p className="hz-help" data-testid="lb-empty">
            {t.empty}
          </p>
        ) : null}
        {state.rows.length > 0 ? (
          <table className="hz-lb-table" data-testid="lb-table">
            <thead>
              <tr>
                <th scope="col">{t.colRank}</th>
                <th scope="col">{t.colName}</th>
                <th scope="col">{metric}</th>
                <th scope="col">{t.colKills}</th>
                <th scope="col">{t.colLevel}</th>
              </tr>
            </thead>
            <tbody>
              {state.rows.map((r) => (
                <tr key={r.rank} data-me={r.isMe ? "" : undefined}>
                  <td>{r.rank}</td>
                  <td>
                    {r.name}
                    {r.isMe ? ` (${t.you})` : ""}
                    {r.hasBuild ? (
                      <span title={t.withBuild} aria-label={t.withBuild}>
                        {" ★"}
                      </span>
                    ) : null}
                  </td>
                  <td>{value(r.value)}</td>
                  <td>{formatNumber(r.kills, locale)}</td>
                  <td>{r.level}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
        {state.mine === null ? null : (
          <p className="hz-help" data-testid="lb-mine">
            {t.yourPlace}: {state.mine.rank} · {value(state.mine.value)}
          </p>
        )}
      </div>

      {state.signedIn && state.displayName !== null ? (
        <div data-testid="lb-recent">
          <h4 className="hz-setting-label">{t.recentHeading}</h4>
          {state.recent.length === 0 ? (
            <p className="hz-help">{t.recentEmpty}</p>
          ) : (
            <ul className="hz-lb-list">
              {state.recent.map((r) => (
                <li key={r.id} data-status={r.status}>
                  {r.mode === "classic"
                    ? formatClearTime(r.value)
                    : formatNumber(Math.round(r.value), locale)}
                  {" · "}
                  {t[STATUS_KEY[r.status]]}
                  {reasonText(t, r.reason) === null ? "" : ` · ${reasonText(t, r.reason)}`}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </section>
  );
}
