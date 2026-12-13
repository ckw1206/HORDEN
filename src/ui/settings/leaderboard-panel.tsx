/**
 * `ui/settings/leaderboard-panel` — the Leaderboards block under Cloud save in the Settings tab
 * (`17-backend-and-services.md` §15.6): join with a display name, pick a board, read it, see
 * where your recent runs stand. It reads one {@link LeaderboardPort} and knows nothing behind it.
 */

import { useState, useSyncExternalStore } from "react";
import { Confirm, formatNumber, Notice, type Locale } from "../root/kit";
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
  left: "left",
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
  const [confirming, setConfirming] = useState(false);
  const joined = state.displayName !== null;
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
              {joined ? null : <p className="hz-help">{t.joinHelp}</p>}
              <input
                id="hz-lb-name"
                className="hz-lb-input"
                data-testid="lb-name"
                type="text"
                maxLength={16}
                value={name}
                placeholder={t.namePlaceholder}
                disabled={state.busy}
                onChange={(e) => setDraft(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="hz-btn"
              data-variant="primary"
              data-testid="lb-save"
              disabled={state.busy || name.trim().length < 2}
              onClick={() => {
                port.saveProfile(name.trim(), state.hidden);
                setDraft(null);
              }}
            >
              {joined ? t.save : t.join}
            </button>
          </div>
          {joined ? (
            <>
              <div className="hz-setting" data-testid="lb-hidden">
                <div className="hz-setting-text">
                  <span className="hz-setting-label">{t.hideMe}</span>
                  <p className="hz-help">{t.hideHelp}</p>
                </div>
                <button
                  type="button"
                  className="hz-toggle"
                  aria-pressed={state.hidden}
                  data-testid="lb-hidden-control"
                  disabled={state.busy}
                  onClick={() => port.saveProfile(state.displayName ?? name, !state.hidden)}
                >
                  {state.hidden ? t.on : t.off}
                </button>
              </div>
              <div className="hz-setting" data-testid="lb-auto">
                <div className="hz-setting-text">
                  <span className="hz-setting-label">{t.autoSubmit}</span>
                  <p className="hz-help">{t.autoSubmitHelp}</p>
                </div>
                <button
                  type="button"
                  className="hz-toggle"
                  aria-pressed={state.autoSubmit}
                  data-testid="lb-auto-control"
                  onClick={() => port.setAutoSubmit(!state.autoSubmit)}
                >
                  {state.autoSubmit ? t.on : t.off}
                </button>
              </div>
              <div className="hz-setting" data-testid="lb-leave">
                <div className="hz-setting-text">
                  <span className="hz-setting-label">{t.leave}</span>
                  <p className="hz-help">{t.leaveHelp}</p>
                </div>
                <button
                  type="button"
                  className="hz-btn"
                  data-variant="danger"
                  data-testid="lb-leave-control"
                  disabled={state.busy}
                  onClick={() => setConfirming(true)}
                >
                  {t.leave}
                </button>
              </div>
              {confirming ? (
                <Confirm
                  testId="lb-leave-confirm"
                  title={t.leaveTitle}
                  message={t.leaveMessage}
                  safeLabel={t.leaveCancel}
                  confirmLabel={t.leaveConfirm}
                  onSafe={() => setConfirming(false)}
                  onConfirm={() => {
                    setConfirming(false);
                    port.leave();
                  }}
                />
              ) : null}
            </>
          ) : null}
          {state.message === null ? null : (
            <Notice
              text={t[MESSAGE_KEY[state.message]]}
              tone={state.message === "saved" || state.message === "left" ? "kept" : "warning"}
              testId="lb-message"
            />
          )}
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

      {state.signedIn && joined ? (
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
