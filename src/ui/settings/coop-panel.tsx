/**
 * `ui/settings/coop-panel` — the "Play together" button and lobby window in the Camp
 * (`docs/design/17-backend-and-services.md` co-op amendment): host a game, join by code, ready up,
 * start. It reads one {@link CoopPort} and knows nothing behind it.
 */

import { useEffect, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import type { Locale } from "../root/kit";
import { LobbyChat } from "./chat-panel";
import type { ChatPort } from "./chat-view";
import { coopStrings, type CoopStrings } from "./coop-strings";
import type {
  CoopDifficulty,
  CoopMemberView,
  CoopMessage,
  CoopPort,
  CoopUiState,
} from "./coop-view";

const MESSAGE_KEY: Readonly<Record<CoopMessage, keyof CoopStrings>> = {
  badName: "badName",
  notFound: "notFound",
  started: "started",
  versionMismatch: "versionMismatch",
  full: "full",
  rateLimited: "rateLimited",
  tooFew: "tooFew",
  notReady: "errNotReady",
  network: "network",
  failed: "failed",
  lobbyClosed: "lobbyClosed",
  connectFailed: "connectFailed",
  inviteFailed: "inviteFailed",
  relayUnavailable: "relayUnavailable",
  relayAuth: "relayAuth",
  relayNotMember: "relayNotMember",
  relayMissing: "relayMissing",
  relayNotConfigured: "relayNotConfigured",
};

const DIFFICULTIES: readonly [CoopDifficulty, keyof CoopStrings][] = [
  ["Easy", "diffEasy"],
  ["Normal", "diffNormal"],
  ["Hard", "diffHard"],
];

export function useCoopState(port: CoopPort): CoopUiState {
  return useSyncExternalStore(port.subscribe, port.getState, port.getState);
}

/** Show a code as `ABC-DEF`. Pure view formatting; the value sent is whatever the player typed. */
export function codeText(code: string): string {
  return code.length === 6 ? `${code.slice(0, 3)}-${code.slice(3)}` : code;
}

function Choice({
  testId,
  label,
  value,
  choices,
  onPick,
}: {
  readonly testId: string;
  readonly label: string;
  readonly value: string;
  readonly choices: readonly (readonly [string, string])[];
  readonly onPick: (value: string) => void;
}) {
  const id = `${testId}-label`;
  return (
    <div className="hz-coop-field">
      <span id={id} className="hz-setting-label">
        {label}
      </span>
      <div className="hz-seg" role="radiogroup" aria-labelledby={id} data-testid={testId}>
        {choices.map(([key, text]) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={key === value}
            data-testid={`${testId}-${key}`}
            onClick={() => onPick(key)}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

function MemberRow({
  m,
  t,
  showLink,
}: {
  readonly m: CoopMemberView;
  readonly t: CoopStrings;
  readonly showLink: boolean;
}) {
  return (
    <li className="hz-coop-member" data-testid={`coop-member-${m.slot}`} data-ready={m.ready}>
      <span className="hz-coop-slot">{m.slot + 1}</span>
      <span className="hz-coop-name">
        {m.name}
        {m.isHost ? <span className="hz-coop-tag">{t.hostTag}</span> : null}
        {m.isMe ? <span className="hz-coop-tag">{t.youTag}</span> : null}
      </span>
      <span className="hz-coop-state" data-testid={`coop-state-${m.slot}`}>
        {showLink ? (m.connected ? t.connected : t.linking) : m.ready ? t.ready : t.notReady}
      </span>
    </li>
  );
}

function Forms({
  port,
  state,
  t,
}: {
  readonly port: CoopPort;
  readonly state: CoopUiState;
  readonly t: CoopStrings;
}) {
  const [difficulty, setDifficulty] = useState<CoopDifficulty>("Normal");
  const [maxPlayers, setMaxPlayers] = useState(4);
  const [code, setCode] = useState("");
  const busy = state.phase === "busy";
  return (
    <>
      <section aria-labelledby="hz-coop-create" data-testid="coop-create">
        <h3 id="hz-coop-create" className="hz-setting-label">
          {t.createHeading}
        </h3>
        <Choice
          testId="coop-players"
          label={t.maxPlayers}
          value={String(maxPlayers)}
          choices={[
            ["2", "2"],
            ["3", "3"],
            ["4", "4"],
          ]}
          onPick={(v) => setMaxPlayers(Number(v))}
        />
        <Choice
          testId="coop-difficulty"
          label={t.difficulty}
          value={difficulty}
          choices={DIFFICULTIES.map(([id, key]) => [id, t[key]] as const)}
          onPick={(v) => setDifficulty(v as CoopDifficulty)}
        />
        <button
          type="button"
          className="hz-btn"
          data-variant="primary"
          data-testid="coop-create-btn"
          disabled={busy}
          onClick={() => port.create({ difficulty, maxPlayers })}
        >
          {t.create}
        </button>
      </section>
      <section aria-labelledby="hz-coop-join" data-testid="coop-join">
        <h3 id="hz-coop-join" className="hz-setting-label">
          {t.joinHeading}
        </h3>
        <label className="hz-help" htmlFor="hz-coop-code">
          {t.codeLabel}
        </label>
        <div className="hz-coop-join-row">
          <input
            id="hz-coop-code"
            className="hz-lb-input hz-coop-code"
            data-testid="coop-code-input"
            value={code}
            maxLength={8}
            placeholder={t.codePlaceholder}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !busy) port.join(code);
            }}
          />
          <button
            type="button"
            className="hz-btn"
            data-testid="coop-join-btn"
            disabled={busy || code.trim() === ""}
            onClick={() => port.join(code)}
          >
            {t.join}
          </button>
        </div>
      </section>
    </>
  );
}

function InviteFriends({
  port,
  state,
  t,
}: {
  readonly port: CoopPort;
  readonly state: CoopUiState;
  readonly t: CoopStrings;
}) {
  // Only worth showing when the lobby has room.
  if (state.members.length >= state.maxPlayers) return null;
  return (
    <section aria-labelledby="hz-coop-invite" data-testid="coop-invite">
      <h3 id="hz-coop-invite" className="hz-setting-label">
        {t.inviteHeading}
      </h3>
      {state.invitable.length === 0 ? (
        <p className="hz-help" data-testid="coop-invite-none">
          {t.inviteNone}
        </p>
      ) : (
        <ul className="hz-coop-members">
          {state.invitable.map((f) => (
            <li key={f.id} className="hz-coop-member" data-testid={`coop-invitable-${f.handle}`}>
              <span className="hz-coop-name">{f.handle}</span>
              <button
                type="button"
                className="hz-btn"
                disabled={f.invited}
                data-testid={`coop-invite-${f.handle}`}
                onClick={() => port.invite(f.id)}
              >
                {f.invited ? t.invited : t.invite}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Lobby({
  port,
  state,
  t,
  chat,
  locale,
}: {
  readonly port: CoopPort;
  readonly state: CoopUiState;
  readonly t: CoopStrings;
  readonly chat?: ChatPort | undefined;
  readonly locale: Locale;
}) {
  const me = state.members.find((m) => m.isMe);
  const linking = state.phase === "connecting" || state.phase === "ready";
  const empty = Array.from({ length: Math.max(0, state.maxPlayers - state.members.length) });
  return (
    <section aria-labelledby="hz-coop-lobby" data-testid="coop-lobby">
      <h3 id="hz-coop-lobby" className="hz-setting-label">
        {t.lobbyHeading}
      </h3>
      <p className="hz-help">{t.codeShown}</p>
      <p className="hz-coop-codebox" data-testid="coop-code" aria-live="polite">
        {state.code === null ? "" : codeText(state.code)}
      </p>
      <p className="hz-help">{t.codeHelp}</p>
      <ul className="hz-coop-members" aria-label={t.slot}>
        {state.members.map((m) => (
          <MemberRow key={m.slot} m={m} t={t} showLink={linking} />
        ))}
        {linking
          ? null
          : empty.map((_, i) => (
              <li key={`e${i}`} className="hz-coop-member" data-empty="true">
                <span className="hz-coop-slot">{state.members.length + i + 1}</span>
                <span className="hz-coop-name">{t.waiting}</span>
              </li>
            ))}
      </ul>
      {state.phase === "lobby" ? <InviteFriends port={port} state={state} t={t} /> : null}
      {state.phase === "connecting" ? <p className="hz-help">{t.connecting}</p> : null}
      {state.phase === "ready" ? (
        <p className="hz-help" data-testid="coop-all-connected">
          {t.allConnected}
        </p>
      ) : null}
      {state.phase === "lobby" ? (
        <div className="hz-coop-actions">
          <button
            type="button"
            className="hz-btn"
            data-testid="coop-ready"
            aria-pressed={me?.ready === true}
            onClick={() => port.setReady(me?.ready !== true)}
          >
            {me?.ready === true ? t.imNotReady : t.imReady}
          </button>
          {state.isHost ? (
            <button
              type="button"
              className="hz-btn"
              data-variant="primary"
              data-testid="coop-start"
              disabled={!state.canStart}
              onClick={() => port.start()}
            >
              {t.start}
            </button>
          ) : null}
        </div>
      ) : null}
      {state.phase === "lobby" ? (
        <p className="hz-help">{state.isHost ? t.startHelpHost : t.startHelpGuest}</p>
      ) : null}
      {chat === undefined ? null : <LobbyChat port={chat} locale={locale} />}
      <button
        type="button"
        className="hz-btn"
        data-variant="danger"
        data-testid="coop-leave"
        onClick={() => port.leave()}
      >
        {state.isHost ? t.closeLobby : t.leave}
      </button>
    </section>
  );
}

/** The body of the window, without the frame: what a test renders. */
export function CoopBody({
  port,
  locale,
  chat,
}: {
  readonly port: CoopPort;
  readonly locale: Locale;
  readonly chat?: ChatPort | undefined;
}) {
  const state = useCoopState(port);
  const t = coopStrings(locale);
  const inLobby =
    state.phase === "lobby" || state.phase === "connecting" || state.phase === "ready";
  let content;
  if (!state.available)
    content = (
      <p className="hz-help" data-testid="coop-unavailable">
        {t.unavailable}
      </p>
    );
  else if (!state.supported)
    content = (
      <p className="hz-help" data-testid="coop-unsupported">
        {t.unsupported}
      </p>
    );
  else if (!state.signedIn)
    content = (
      <p className="hz-help" data-testid="coop-sign-in-first">
        {t.signInFirst}
      </p>
    );
  else if (inLobby) content = <Lobby port={port} state={state} t={t} chat={chat} locale={locale} />;
  else content = <Forms port={port} state={state} t={t} />;
  return (
    <>
      <p className="hz-help">{t.help}</p>
      {state.message === null ? null : (
        <div className="hz-coop-message" role="alert" data-testid="coop-message">
          <span>{t[MESSAGE_KEY[state.message]]}</span>
          <button type="button" className="hz-btn" onClick={() => port.dismissMessage()}>
            {t.dismiss}
          </button>
        </div>
      )}
      {content}
    </>
  );
}

/** The Camp's "Play together" button and, when open, its lobby window. */
export function CoopButton({
  port,
  locale,
  chat,
}: {
  readonly port: CoopPort;
  readonly locale: Locale;
  readonly chat?: ChatPort | undefined;
}) {
  const [open, setOpen] = useState(false);
  const t = coopStrings(locale);
  const phase = useCoopState(port).phase;
  useEffect(() => {
    if (open) port.refresh();
  }, [open, port]);
  // Joining from a friend's invite opens the lobby window by itself.
  useEffect(() => {
    if (phase === "lobby") setOpen(true);
  }, [phase]);
  return (
    <>
      <button
        type="button"
        className="hz-btn"
        data-testid="coop-open"
        onClick={() => setOpen(true)}
      >
        {t.open}
      </button>
      {open ? (
        <div className="hz-coop-scrim">
          <div
            className="hz-window hz-coop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="hz-coop-title"
            data-testid="coop-window"
            onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
              if (event.key !== "Escape") return;
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
            }}
          >
            <div className="hz-window-bar">
              <h2 id="hz-coop-title" className="hz-window-title">
                {t.heading}
              </h2>
              <button
                type="button"
                className="hz-btn"
                data-testid="coop-close"
                data-autofocus="true"
                onClick={() => setOpen(false)}
              >
                {t.close}
              </button>
            </div>
            <div className="hz-window-body">
              <CoopBody port={port} locale={locale} chat={chat} />
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
