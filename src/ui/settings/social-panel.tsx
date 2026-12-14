/**
 * `ui/settings/social-panel` — the Camp's "Friends" button and window
 * (`docs/design/26-social-friends-party-chat.md` §5): your name and friend code, add by name or code,
 * the Friends / Requests / Blocked tabs. It reads one {@link SocialPort} and knows nothing behind it.
 */

import { useEffect, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import type { Locale } from "../root/kit";
import { socialStrings, type SocialStrings } from "./social-strings";
import type { SocialMessage, SocialPort, SocialPresence, SocialUiState } from "./social-view";

type Tab = "friends" | "requests" | "blocked";

const MESSAGE_KEY: Readonly<Record<SocialMessage, keyof SocialStrings>> = {
  requestSent: "requestSent",
  nowFriends: "nowFriends",
  notFound: "notFound",
  self: "self",
  alreadyFriends: "alreadyFriends",
  rateLimited: "rateLimited",
  tooMany: "tooMany",
  network: "network",
  failed: "failed",
  codeChanged: "codeChanged",
  codeTooSoon: "codeTooSoon",
  inviteExpired: "inviteExpired",
};

const PRESENCE_KEY: Readonly<Record<SocialPresence, keyof SocialStrings>> = {
  online: "presenceOnline",
  "in-lobby": "presenceLobby",
  "in-run": "presenceRun",
  offline: "presenceOffline",
};

export function useSocialState(port: SocialPort): SocialUiState {
  return useSyncExternalStore(port.subscribe, port.getState, port.getState);
}

/** Show a friend code as `ABCD-EFGH`. Pure view formatting. */
export function friendCodeText(code: string): string {
  return code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
}

/** The number on the Camp button: requests waiting for an answer. */
export function socialBadge(state: SocialUiState): number {
  return state.incoming.length + state.invites.length;
}

function Invites({
  port,
  state,
  t,
}: {
  readonly port: SocialPort;
  readonly state: SocialUiState;
  readonly t: SocialStrings;
}) {
  if (state.invites.length === 0) return null;
  return (
    <section aria-labelledby="hz-social-invites" data-testid="social-invites">
      <h3 id="hz-social-invites" className="hz-setting-label">
        {t.invitesHeading}
      </h3>
      <ul className="hz-social-list">
        {state.invites.map((i) => (
          <Row
            key={i.id}
            testId={`social-invite-${i.fromHandle}`}
            name={i.fromHandle}
            note={`${t.invitedYou} (${i.players}/${i.maxPlayers} ${t.inviteInfo}, ${i.difficulty})`}
            t={t}
          >
            <button
              type="button"
              className="hz-btn"
              data-variant="primary"
              disabled={state.busy}
              onClick={() => port.acceptInvite(i.id)}
            >
              {t.joinLobby}
            </button>
            <button
              type="button"
              className="hz-btn"
              disabled={state.busy}
              onClick={() => port.declineInvite(i.id)}
            >
              {t.decline}
            </button>
          </Row>
        ))}
      </ul>
    </section>
  );
}

function Row({
  testId,
  presence,
  name,
  note,
  t,
  children,
}: {
  readonly testId: string;
  readonly presence?: SocialPresence;
  readonly name: string;
  readonly note?: string;
  readonly t: SocialStrings;
  readonly children: React.ReactNode;
}) {
  return (
    <li className="hz-social-row" data-testid={testId} data-presence={presence}>
      {presence === undefined ? null : (
        <span
          className="hz-social-dot"
          data-presence={presence}
          role="img"
          aria-label={t[PRESENCE_KEY[presence]]}
        />
      )}
      <span className="hz-social-name">
        {name}
        {note === undefined ? null : <span className="hz-social-note">{note}</span>}
        {presence === undefined ? null : (
          <span className="hz-social-note">{t[PRESENCE_KEY[presence]]}</span>
        )}
      </span>
      <span className="hz-social-actions">{children}</span>
    </li>
  );
}

function Tabs({
  tab,
  setTab,
  state,
  t,
}: {
  readonly tab: Tab;
  readonly setTab: (tab: Tab) => void;
  readonly state: SocialUiState;
  readonly t: SocialStrings;
}) {
  const pending = state.incoming.length;
  const tabs: readonly (readonly [Tab, string])[] = [
    ["friends", t.tabFriends],
    ["requests", pending > 0 ? `${t.tabRequests} (${pending})` : t.tabRequests],
    ["blocked", t.tabBlocked],
  ];
  return (
    <div className="hz-seg" role="radiogroup" aria-label={t.heading} data-testid="social-tabs">
      {tabs.map(([key, label]) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={tab === key}
          data-testid={`social-tab-${key}`}
          onClick={() => setTab(key)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function Lists({
  port,
  state,
  t,
  tab,
}: {
  readonly port: SocialPort;
  readonly state: SocialUiState;
  readonly t: SocialStrings;
  readonly tab: Tab;
}) {
  const busy = state.busy;
  if (tab === "friends") {
    if (state.friends.length === 0)
      return (
        <p className="hz-help" data-testid="social-no-friends">
          {t.noFriends}
        </p>
      );
    return (
      <ul className="hz-social-list" aria-label={t.tabFriends}>
        {state.friends.map((f) => (
          <Row
            key={f.id}
            testId={`social-friend-${f.handle}`}
            presence={f.presence}
            name={f.handle}
            t={t}
          >
            <button
              type="button"
              className="hz-btn"
              disabled={busy}
              onClick={() => port.remove(f.id)}
            >
              {t.remove}
            </button>
            <button
              type="button"
              className="hz-btn"
              data-variant="danger"
              disabled={busy}
              onClick={() => port.block(f.id)}
            >
              {t.block}
            </button>
          </Row>
        ))}
      </ul>
    );
  }
  if (tab === "requests") {
    if (state.incoming.length === 0 && state.outgoing.length === 0) {
      return (
        <p className="hz-help" data-testid="social-no-requests">
          {t.noRequests}
        </p>
      );
    }
    return (
      <ul className="hz-social-list" aria-label={t.tabRequests}>
        {state.incoming.map((r) => (
          <Row
            key={`i${r.id}`}
            testId={`social-incoming-${r.handle}`}
            name={r.handle}
            note={t.incoming}
            t={t}
          >
            <button
              type="button"
              className="hz-btn"
              data-variant="primary"
              disabled={busy}
              onClick={() => port.accept(r.id)}
            >
              {t.accept}
            </button>
            <button
              type="button"
              className="hz-btn"
              disabled={busy}
              onClick={() => port.decline(r.id)}
            >
              {t.decline}
            </button>
            <button
              type="button"
              className="hz-btn"
              data-variant="danger"
              disabled={busy}
              onClick={() => port.block(r.id)}
            >
              {t.block}
            </button>
          </Row>
        ))}
        {state.outgoing.map((r) => (
          <Row
            key={`o${r.id}`}
            testId={`social-outgoing-${r.handle}`}
            name={r.handle}
            note={t.outgoing}
            t={t}
          >
            <button
              type="button"
              className="hz-btn"
              disabled={busy}
              onClick={() => port.remove(r.id)}
            >
              {t.cancel}
            </button>
          </Row>
        ))}
      </ul>
    );
  }
  if (state.blocked.length === 0)
    return (
      <p className="hz-help" data-testid="social-no-blocked">
        {t.noBlocked}
      </p>
    );
  return (
    <ul className="hz-social-list" aria-label={t.tabBlocked}>
      {state.blocked.map((b) => (
        <Row
          key={b.id}
          testId={`social-blocked-${b.handle ?? b.id}`}
          name={b.handle ?? t.leftBoards}
          t={t}
        >
          <button
            type="button"
            className="hz-btn"
            disabled={busy}
            onClick={() => port.unblock(b.id)}
          >
            {t.unblock}
          </button>
        </Row>
      ))}
    </ul>
  );
}

/** The body of the window, without the frame: what a test renders. */
export function SocialBody({
  port,
  locale,
}: {
  readonly port: SocialPort;
  readonly locale: Locale;
}) {
  const state = useSocialState(port);
  const t = socialStrings(locale);
  const [tab, setTab] = useState<Tab>("friends");
  const [target, setTarget] = useState("");
  let content;
  if (!state.available)
    content = (
      <p className="hz-help" data-testid="social-unavailable">
        {t.unavailable}
      </p>
    );
  else if (!state.signedIn)
    content = (
      <p className="hz-help" data-testid="social-sign-in-first">
        {t.signInFirst}
      </p>
    );
  else if (!state.hasHandle)
    content = (
      <p className="hz-help" data-testid="social-need-handle">
        {t.needHandle}
      </p>
    );
  else
    content = (
      <>
        <section aria-labelledby="hz-social-me" data-testid="social-me">
          <h3 id="hz-social-me" className="hz-setting-label">
            {t.yourName}: <span data-testid="social-handle">{state.handle}</span>
          </h3>
          <p className="hz-help">{t.yourCode}</p>
          <div className="hz-social-codebar">
            <span className="hz-coop-codebox" data-testid="social-code">
              {state.friendCode === null ? "" : friendCodeText(state.friendCode)}
            </span>
            <button
              type="button"
              className="hz-btn"
              data-testid="social-new-code"
              disabled={state.busy}
              onClick={() => port.regenerateCode()}
            >
              {t.newCode}
            </button>
          </div>
          <p className="hz-help">{t.codeHelp}</p>
        </section>
        <section aria-labelledby="hz-social-add" data-testid="social-add">
          <h3 id="hz-social-add" className="hz-setting-label">
            {t.addHeading}
          </h3>
          <label className="hz-help" htmlFor="hz-social-target">
            {t.addLabel}
          </label>
          <div className="hz-coop-join-row">
            <input
              id="hz-social-target"
              className="hz-lb-input"
              data-testid="social-target-input"
              value={target}
              maxLength={20}
              placeholder={t.addPlaceholder}
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => setTarget(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !state.busy && target.trim() !== "") {
                  port.addFriend(target);
                  setTarget("");
                }
              }}
            />
            <button
              type="button"
              className="hz-btn"
              data-variant="primary"
              data-testid="social-add-btn"
              disabled={state.busy || target.trim() === ""}
              onClick={() => {
                port.addFriend(target);
                setTarget("");
              }}
            >
              {t.add}
            </button>
          </div>
        </section>
        <Invites port={port} state={state} t={t} />
        <Tabs tab={tab} setTab={setTab} state={state} t={t} />
        <Lists port={port} state={state} t={t} tab={tab} />
      </>
    );
  return (
    <>
      <p className="hz-help">{t.help}</p>
      {state.message === null ? null : (
        <div className="hz-coop-message" role="status" data-testid="social-message">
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

/** The Camp's "Friends" button (with a count of waiting requests) and, when open, its window. */
export function SocialButton({
  port,
  locale,
}: {
  readonly port: SocialPort;
  readonly locale: Locale;
}) {
  const [open, setOpen] = useState(false);
  const state = useSocialState(port);
  const t = socialStrings(locale);
  useEffect(() => {
    port.refresh();
  }, [port]);
  useEffect(() => {
    if (open) port.refresh();
  }, [open, port]);
  const badge = socialBadge(state);
  return (
    <>
      <button
        type="button"
        className="hz-btn"
        data-testid="social-open"
        onClick={() => setOpen(true)}
      >
        {t.open}
        {badge > 0 ? (
          <span className="hz-social-badge" data-testid="social-badge" aria-label={`${badge}`}>
            {badge}
          </span>
        ) : null}
      </button>
      {!open && state.invites[0] !== undefined ? (
        <div className="hz-social-toast" role="status" data-testid="social-toast">
          <span>
            {state.invites[0].fromHandle} {t.invitedYou}
          </span>
          <button
            type="button"
            className="hz-btn"
            data-variant="primary"
            data-testid="social-toast-join"
            onClick={() => port.acceptInvite(state.invites[0]?.id ?? "")}
          >
            {t.joinLobby}
          </button>
          <button
            type="button"
            className="hz-btn"
            onClick={() => port.declineInvite(state.invites[0]?.id ?? "")}
          >
            {t.decline}
          </button>
        </div>
      ) : null}
      {open ? (
        <div className="hz-coop-scrim">
          <div
            className="hz-window hz-coop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="hz-social-title"
            data-testid="social-window"
            onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
              if (event.key !== "Escape") return;
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
            }}
          >
            <div className="hz-window-bar">
              <h2 id="hz-social-title" className="hz-window-title">
                {t.heading}
              </h2>
              <button
                type="button"
                className="hz-btn"
                data-testid="social-close"
                data-autofocus="true"
                onClick={() => setOpen(false)}
              >
                {t.close}
              </button>
            </div>
            <div className="hz-window-body">
              <SocialBody port={port} locale={locale} />
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
