/**
 * `ui/settings/leaderboard-panel` — the Leaderboard tab of the hub (`17-backend-and-services.md`
 * §15.6, D-706): pick a board by mode, team size, difficulty, map and hero, read it, change
 * your display name, see where your recent runs stand. It reads one {@link LeaderboardPort} and
 * knows nothing behind it.
 */

import { useEffect, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { formatNumber, Glyph, Notice, type Locale } from "../root/kit";
import { leaderboardStrings, type LeaderboardStrings } from "./leaderboard-strings";
import {
  BOARD_TEAM_SIZES,
  type BoardDifficulty,
  type BoardMode,
  type BoardTeamSize,
  type LeaderboardMessage,
  type LeaderboardPort,
  type SubmissionView,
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

const MODE_KEY: Readonly<Record<BoardMode, keyof LeaderboardStrings>> = {
  survival: "modeSurvival",
  classic: "modeClassic",
  defense: "modeDefense",
};

/** "Solo", or "2 players". */
export function teamLabel(t: LeaderboardStrings, size: BoardTeamSize): string {
  return size === 1 ? t.teamSolo : t.teamPlayers.replace("{n}", String(size));
}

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

/** One labelled filter row: a caption over a segmented choice. */
function Choice({
  label,
  testId,
  value,
  choices,
  onPick,
}: {
  readonly label: string;
  readonly testId: string;
  readonly value: string;
  readonly choices: readonly (readonly [string, string])[];
  readonly onPick: (value: string) => void;
}) {
  const labelId = `hz-${testId}-label`;
  return (
    <div className="hz-lb-filter">
      <span className="hz-lb-filter-label" id={labelId}>
        {label}
      </span>
      <div className="hz-seg" role="radiogroup" aria-labelledby={labelId} data-testid={testId}>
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

export function LeaderboardPage({
  port,
  locale,
}: {
  /** Absent when this build has no cloud backend: the tab says so. */
  readonly port: LeaderboardPort | undefined;
  readonly locale: Locale;
}) {
  const t = leaderboardStrings(locale);
  return (
    <main
      className="hz-screen hz-v2 hz-lb-tab"
      lang={locale}
      data-testid="leaderboard-screen"
      aria-labelledby="hz-lb-title"
    >
      <section className="hz-window hz-lb-window">
        <header className="hz-window-bar">
          <Glyph name="trophy" size={16} />
          <h1 id="hz-lb-title" className="hz-window-title" tabIndex={-1}>
            {t.heading}
          </h1>
          <span className="hz-window-caption">{t.caption}</span>
        </header>
        {port === undefined ? (
          <div className="hz-window-body">
            <p className="hz-help" data-testid="lb-offline">
              {t.offline}
            </p>
          </div>
        ) : (
          <LeaderboardBody port={port} locale={locale} t={t} />
        )}
      </section>
    </main>
  );
}

function LeaderboardBody({
  port,
  locale,
  t,
}: {
  readonly port: LeaderboardPort;
  readonly locale: Locale;
  readonly t: LeaderboardStrings;
}) {
  const state = useLeaderboardState(port);
  const zh = locale === "zh-Hant-TW";
  const [draft, setDraft] = useState<string | null>(null);
  // The tab loads its board when it opens.
  useEffect(() => port.refresh(), [port]);
  const name = draft ?? state.displayName ?? "";
  const sel = state.selection;
  const metric = sel.mode === "classic" ? t.colTime : t.colScore;
  const value = (v: number): string =>
    sel.mode === "classic" ? formatClearTime(v) : formatNumber(Math.round(v), locale);
  const hero = state.heroes.find((h) => h.id === sel.creatureId);
  const map = state.maps.find((m) => m.id === sel.mapId);
  const boardTitle = [
    t[MODE_KEY[sel.mode]],
    teamLabel(t, sel.teamSize),
    t[DIFFICULTY_KEY[sel.difficulty]],
    ...(state.maps.length > 1 && map !== undefined ? [zh ? map.nameZhHant : map.name] : []),
    ...(hero === undefined ? [] : [zh ? hero.nameZhHant : hero.name]),
  ].join(" · ");

  return (
    <div className="hz-window-body hz-lb-body" data-testid="leaderboard-rows">
      <div className="hz-lb-side">
        <section className="hz-lb-filters" aria-label={t.boardPick} data-testid="lb-board-pick">
          <Choice
            label={t.boardMode}
            testId="lb-mode"
            value={sel.mode}
            choices={(["survival", "classic", "defense"] as const).map(
              (m) => [m, t[MODE_KEY[m]]] as const,
            )}
            onPick={(v) => port.select({ mode: v as BoardMode })}
          />
          <Choice
            label={t.boardTeam}
            testId="lb-team"
            value={String(sel.teamSize)}
            choices={BOARD_TEAM_SIZES.map((n) => [String(n), teamLabel(t, n)] as const)}
            onPick={(v) => port.select({ teamSize: Number(v) as BoardTeamSize })}
          />
          <Choice
            label={t.boardDifficulty}
            testId="lb-difficulty"
            value={sel.difficulty}
            choices={(["Easy", "Normal", "Hard"] as const).map(
              (d) => [d, t[DIFFICULTY_KEY[d]]] as const,
            )}
            onPick={(v) => port.select({ difficulty: v as BoardDifficulty })}
          />
          {state.maps.length > 1 ? (
            <Choice
              label={t.boardMap}
              testId="lb-map"
              value={sel.mapId}
              choices={state.maps.map((m) => [m.id, zh ? m.nameZhHant : m.name] as const)}
              onPick={(v) => port.select({ mapId: v })}
            />
          ) : null}
          <Choice
            label={t.boardHero}
            testId="lb-hero"
            value={sel.creatureId}
            choices={state.heroes.map((h) => [h.id, zh ? h.nameZhHant : h.name] as const)}
            onPick={(v) => port.select({ creatureId: v })}
          />
        </section>

        <section className="hz-lb-card" aria-labelledby="hz-lb-you" data-testid="lb-you">
          <h2 id="hz-lb-you" className="hz-lb-card-title">
            {t.youHeading}
          </h2>
          {!state.signedIn ? (
            <p className="hz-help" data-testid="lb-sign-in-first">
              {t.signInFirst}
            </p>
          ) : (
            <>
              <label className="hz-lb-filter-label" htmlFor="hz-lb-name">
                {t.nameLabel}
              </label>
              <div className="hz-lb-name-row" data-testid="lb-profile">
                <NameInput
                  id="hz-lb-name"
                  t={t}
                  value={name}
                  disabled={state.busy}
                  onChange={setDraft}
                />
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
              <p className="hz-help">{t.nameHelp}</p>
              <LeaderboardMessageNotice t={t} message={state.message} />
            </>
          )}
          {state.signedIn && state.displayName !== null ? (
            <div data-testid="lb-recent">
              <h3 className="hz-lb-filter-label">{t.recentHeading}</h3>
              {state.recent.length === 0 ? (
                <p className="hz-help">{t.recentEmpty}</p>
              ) : (
                <ul className="hz-lb-list">
                  {state.recent.map((r) => (
                    <li key={r.id} data-status={r.status}>
                      {t[MODE_KEY[r.mode]]}
                      {" · "}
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
      </div>

      <section className="hz-lb-board" aria-labelledby="hz-lb-board-title">
        <header className="hz-lb-board-bar">
          <h2 id="hz-lb-board-title" className="hz-lb-card-title" data-testid="lb-board-title">
            {boardTitle}
          </h2>
          <button type="button" className="hz-btn" data-testid="lb-refresh" onClick={port.refresh}>
            {t.refresh}
          </button>
        </header>
        <p className="hz-help">
          {sel.mode === "classic" ? t.rankClassic : t.rankScore} {t.help}
        </p>
        <div data-testid="lb-board" aria-live="polite">
          {state.load === "loading" ? <p className="hz-help">{t.loading}</p> : null}
          {state.load === "error" ? (
            <Notice text={t.loadError} tone="warning" testId="lb-error" />
          ) : null}
          {state.load === "unavailable" ? (
            <p className="hz-help" data-testid="lb-unavailable">
              {t.unavailable}
            </p>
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
                  <th scope="col">{sel.teamSize === 1 ? t.colName : t.colTeam}</th>
                  <th scope="col">{metric}</th>
                  <th scope="col">{t.colKills}</th>
                  <th scope="col">{t.colLevel}</th>
                </tr>
              </thead>
              <tbody>
                {state.rows.map((r) => (
                  <tr key={r.rank} data-me={r.isMe ? "" : undefined}>
                    <td>
                      <span className="hz-lb-rank" data-podium={r.rank <= 3 ? r.rank : undefined}>
                        {r.rank}
                      </span>
                    </td>
                    <td className="hz-lb-who">
                      {r.name}
                      {r.isMe ? ` (${t.you})` : ""}
                      {r.hasBuild ? (
                        <span title={t.withBuild} aria-label={t.withBuild}>
                          {" ★"}
                        </span>
                      ) : null}
                    </td>
                    <td className="hz-lb-value">{value(r.value)}</td>
                    <td>{formatNumber(r.kills, locale)}</td>
                    <td>{r.level}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
          {state.mine === null ? null : (
            <p className="hz-lb-mine" data-testid="lb-mine">
              {t.yourPlace}: {state.mine.rank} · {value(state.mine.value)}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
