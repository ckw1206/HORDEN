/**
 * `ui/settings/social-panel` — the Camp's "Friends" button and the Friends window
 * (`docs/design/26-social-friends-party-chat.md` §5). The window opens on the friend list, online
 * first, each friend with a Message button and a "…" menu; Requests (with lobby invites) and Blocked
 * sit beside it, and adding a friend and your own code sit small at the foot. A friend's conversation
 * replaces the lists in the same window. It reads one {@link SocialPort} (and the conversation's
 * {@link ChatPort}) and knows nothing behind them. The notification center mounts the window once.
 */

import {
  useEffect,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Glyph, type Locale } from "../root/kit";
import { LobbyChat } from "./chat-panel";
import type { ChatPort } from "./chat-view";
import { socialStrings, type SocialStrings } from "./social-strings";
import type {
  FriendView,
  SocialMessage,
  SocialPort,
  SocialPresence,
  SocialUiState,
} from "./social-view";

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

/** The number on the Camp button: requests and invites waiting, plus unread friend messages. */
export function socialBadge(state: SocialUiState): number {
  return (
    state.incoming.length + state.invites.length + state.unread.reduce((n, u) => n + u.count, 0)
  );
}

function Dot({ presence, t }: { readonly presence: SocialPresence; readonly t: SocialStrings }) {
  return (
    <span
      className="hz-social-dot"
      data-presence={presence}
      role="img"
      aria-label={t[PRESENCE_KEY[presence]]}
    />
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
  readonly children: ReactNode;
}) {
  return (
    <li className="hz-social-row" data-testid={testId} data-presence={presence}>
      {presence === undefined ? null : <Dot presence={presence} t={t} />}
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
  const pending = state.incoming.length + state.invites.length;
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

function FriendRow({
  f,
  port,
  state,
  t,
}: {
  readonly f: FriendView;
  readonly port: SocialPort;
  readonly state: SocialUiState;
  readonly t: SocialStrings;
}) {
  const unread = state.unread.find((u) => u.id === f.id)?.count ?? 0;
  return (
    <Row testId={`social-friend-${f.handle}`} presence={f.presence} name={f.handle} t={t}>
      {state.messagesReady ? (
        <button
          type="button"
          className="hz-btn"
          data-variant={unread > 0 ? "primary" : undefined}
          data-testid={`social-message-${f.handle}`}
          onClick={() => port.openChat(f.id)}
        >
          <Glyph name="message" size={16} />
          {t.message}
          {unread > 0 ? (
            <span className="hz-social-badge" aria-label={`${unread} ${t.unreadFrom} ${f.handle}`}>
              {unread}
            </span>
          ) : null}
        </button>
      ) : null}
      <details className="hz-social-more">
        <summary
          className="hz-icon-btn"
          aria-label={`${t.more} ${f.handle}`}
          data-testid={`social-more-${f.handle}`}
        >
          <Glyph name="more" size={20} />
        </summary>
        <div className="hz-window hz-social-menu">
          <button
            type="button"
            className="hz-btn"
            disabled={state.busy}
            onClick={() => port.remove(f.id)}
          >
            {t.remove}
          </button>
          <button
            type="button"
            className="hz-btn"
            data-variant="danger"
            disabled={state.busy}
            onClick={() => port.block(f.id)}
          >
            {t.block}
          </button>
        </div>
      </details>
    </Row>
  );
}

function Friends({
  port,
  state,
  t,
}: {
  readonly port: SocialPort;
  readonly state: SocialUiState;
  readonly t: SocialStrings;
}) {
  if (state.friends.length === 0)
    return (
      <p className="hz-help" data-testid="social-no-friends">
        {t.noFriends}
      </p>
    );
  const online = state.friends.filter((f) => f.presence !== "offline");
  const offline = state.friends.filter((f) => f.presence === "offline");
  const group = (key: string, label: string, list: readonly FriendView[]) =>
    list.length === 0 ? null : (
      <section aria-label={label} data-testid={`social-group-${key}`}>
        <h3 className="hz-social-group">
          {label} · {list.length}
        </h3>
        <ul className="hz-social-list">
          {list.map((f) => (
            <FriendRow key={f.id} f={f} port={port} state={state} t={t} />
          ))}
        </ul>
      </section>
    );
  return (
    <div className="hz-social-scroll" data-testid="social-friends">
      {group("online", t.groupOnline, online)}
      {group("offline", t.groupOffline, offline)}
    </div>
  );
}

function Requests({
  port,
  state,
  t,
}: {
  readonly port: SocialPort;
  readonly state: SocialUiState;
  readonly t: SocialStrings;
}) {
  const busy = state.busy;
  if (state.invites.length === 0 && state.incoming.length === 0 && state.outgoing.length === 0)
    return (
      <p className="hz-help" data-testid="social-no-requests">
        {t.noRequests}
      </p>
    );
  return (
    <ul className="hz-social-list hz-social-scroll" aria-label={t.tabRequests}>
      {state.invites.map((i) => (
        <Row
          key={`v${i.id}`}
          testId={`social-invite-${i.fromHandle}`}
          name={i.fromHandle}
          note={`${t.invitedYou} (${i.players}/${i.maxPlayers} ${t.inviteInfo}, ${i.difficulty})`}
          t={t}
        >
          <button
            type="button"
            className="hz-btn"
            data-variant="primary"
            disabled={busy}
            onClick={() => port.acceptInvite(i.id)}
          >
            {t.joinLobby}
          </button>
          <button
            type="button"
            className="hz-btn"
            disabled={busy}
            onClick={() => port.declineInvite(i.id)}
          >
            {t.decline}
          </button>
        </Row>
      ))}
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

function Blocked({
  port,
  state,
  t,
}: {
  readonly port: SocialPort;
  readonly state: SocialUiState;
  readonly t: SocialStrings;
}) {
  if (state.blocked.length === 0)
    return (
      <p className="hz-help" data-testid="social-no-blocked">
        {t.noBlocked}
      </p>
    );
  return (
    <ul className="hz-social-list hz-social-scroll" aria-label={t.tabBlocked}>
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
            disabled={state.busy}
            onClick={() => port.unblock(b.id)}
          >
            {t.unblock}
          </button>
        </Row>
      ))}
    </ul>
  );
}

/** The window's foot: add a friend, then your name and friend code, small. */
function Foot({
  port,
  state,
  t,
}: {
  readonly port: SocialPort;
  readonly state: SocialUiState;
  readonly t: SocialStrings;
}) {
  const [target, setTarget] = useState("");
  const send = (): void => {
    if (state.busy || target.trim() === "") return;
    port.addFriend(target);
    setTarget("");
  };
  return (
    <footer className="hz-social-foot">
      <section aria-labelledby="hz-social-add" data-testid="social-add">
        <label id="hz-social-add" className="hz-social-group" htmlFor="hz-social-target">
          {t.addHeading}: {t.addLabel}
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
              if (e.key === "Enter") send();
            }}
          />
          <button
            type="button"
            className="hz-btn"
            data-variant="primary"
            data-testid="social-add-btn"
            disabled={state.busy || target.trim() === ""}
            onClick={send}
          >
            <Glyph name="userPlus" size={16} />
            {t.add}
          </button>
        </div>
      </section>
      <p className="hz-social-me" data-testid="social-me">
        <span>
          {t.yourName}: <b data-testid="social-handle">{state.handle}</b>
        </span>
        <span title={t.yourCode}>
          {t.codeShort}{" "}
          <span className="hz-social-code" data-testid="social-code">
            {state.friendCode === null ? "" : friendCodeText(state.friendCode)}
          </span>
        </span>
        <button
          type="button"
          className="hz-social-link"
          data-testid="social-new-code"
          title={t.codeHelp}
          disabled={state.busy}
          onClick={() => port.regenerateCode()}
        >
          {t.newCode}
        </button>
      </p>
      <p className="hz-social-fine">{t.help}</p>
    </footer>
  );
}

function Conversation({
  port,
  state,
  chat,
  locale,
  t,
}: {
  readonly port: SocialPort;
  readonly state: SocialUiState;
  readonly chat: ChatPort | undefined;
  readonly locale: Locale;
  readonly t: SocialStrings;
}) {
  const friend = state.friends.find((f) => f.id === state.chatWith);
  return (
    <div className="hz-social-convo" data-testid="social-convo">
      <div className="hz-social-convo-head">
        <button
          type="button"
          className="hz-btn"
          data-testid="social-back"
          onClick={() => port.openChat(null)}
        >
          ‹ {t.back}
        </button>
        {friend === undefined ? null : (
          <span className="hz-social-note">
            <Dot presence={friend.presence} t={t} /> {t[PRESENCE_KEY[friend.presence]]}
          </span>
        )}
      </div>
      {state.messagesReady && chat !== undefined ? (
        <LobbyChat
          port={chat}
          locale={locale}
          heading={friend?.handle ?? t.message}
          toggle={false}
        />
      ) : (
        <p className="hz-help" data-testid="social-chat-unavailable">
          {t.chatUnavailable}
        </p>
      )}
    </div>
  );
}

/** The body of the window, without the frame: what a test renders. */
export function SocialBody({
  port,
  locale,
  chat,
}: {
  readonly port: SocialPort;
  readonly locale: Locale;
  /** The open friend conversation, when friend messages are wired. */
  readonly chat?: ChatPort | undefined;
}) {
  const state = useSocialState(port);
  const t = socialStrings(locale);
  const [tab, setTab] = useState<Tab>("friends");
  let content: ReactNode;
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
  else if (state.chatWith !== null)
    content = <Conversation port={port} state={state} chat={chat} locale={locale} t={t} />;
  else
    content = (
      <>
        <Tabs tab={tab} setTab={setTab} state={state} t={t} />
        {tab === "friends" ? (
          <Friends port={port} state={state} t={t} />
        ) : tab === "requests" ? (
          <Requests port={port} state={state} t={t} />
        ) : (
          <Blocked port={port} state={state} t={t} />
        )}
        <Foot port={port} state={state} t={t} />
      </>
    );
  return (
    <>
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

/** The Friends window, shown while the port says it is open. */
export function FriendsWindow({
  port,
  locale,
  chat,
}: {
  readonly port: SocialPort;
  readonly locale: Locale;
  readonly chat?: ChatPort | undefined;
}) {
  const state = useSocialState(port);
  const t = socialStrings(locale);
  const open = state.windowOpen;
  useEffect(() => {
    if (open) port.refresh();
  }, [open, port]);
  if (!open) return null;
  const online = state.friends.filter((f) => f.presence !== "offline").length;
  return (
    <div className="hz-coop-scrim">
      <div
        className="hz-window hz-coop hz-friends"
        role="dialog"
        aria-modal="true"
        aria-labelledby="hz-social-title"
        data-testid="social-window"
        onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
          if (event.key !== "Escape") return;
          event.preventDefault();
          event.stopPropagation();
          if (state.chatWith !== null) port.openChat(null);
          else port.closeWindow();
        }}
      >
        <div className="hz-window-bar">
          <h2 id="hz-social-title" className="hz-window-title">
            {t.heading}
          </h2>
          {state.friends.length > 0 ? (
            <span className="hz-social-online" data-testid="social-online-count">
              <span className="hz-social-dot" data-presence="online" aria-hidden="true" />
              {online} {t.onlineCount}
            </span>
          ) : null}
          <button
            type="button"
            className="hz-btn"
            data-testid="social-close"
            data-autofocus="true"
            onClick={() => port.closeWindow()}
          >
            {t.close}
          </button>
        </div>
        <div className="hz-window-body">
          <SocialBody port={port} locale={locale} chat={chat} />
        </div>
      </div>
    </div>
  );
}

/** The Camp's "Friends" button, with a count of what is waiting. It opens the Friends window. */
export function SocialButton({
  port,
  locale,
}: {
  readonly port: SocialPort;
  readonly locale: Locale;
}) {
  const state = useSocialState(port);
  const t = socialStrings(locale);
  useEffect(() => {
    port.refresh();
  }, [port]);
  const badge = socialBadge(state);
  return (
    <button
      type="button"
      className="hz-btn"
      data-testid="social-open"
      onClick={() => port.openWindow()}
    >
      {t.open}
      {badge > 0 ? (
        <span className="hz-social-badge" data-testid="social-badge" aria-label={`${badge}`}>
          {badge}
        </span>
      ) : null}
    </button>
  );
}
