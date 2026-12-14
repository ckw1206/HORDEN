/**
 * `ui/settings/notify-panel` — the notification center in the hub's top bar
 * (`docs/design/26-social-friends-party-chat.md` §3.4, §5): a bell with a count of what is waiting,
 * and a list of lobby invites, friend requests, unread friend messages and the owner's game news,
 * each with its own action. It also hosts the Friends window, so the window opens from any tab.
 * It reads one {@link SocialPort} and knows nothing behind it.
 */

import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Glyph, pickLocalized, type GlyphName, type Locale } from "../root/kit";
import type { ChatPort } from "./chat-view";
import { FriendsWindow, socialBadge, useSocialState } from "./social-panel";
import { socialStrings, type SocialStrings } from "./social-strings";
import type { SocialPort, SocialUiState } from "./social-view";

/** The bell's number: everything that waits for the player, unseen game news included. */
export function notifyCount(state: SocialUiState): number {
  return socialBadge(state) + state.notices.filter((n) => !n.seen).length;
}

/** "99+" past 99. */
export function countText(count: number): string {
  return count > 99 ? "99+" : String(count);
}

/** A time as digits only: the clock for today, else month and day. */
export function noticeTime(at: number, now: number, locale: Locale): string {
  const when = new Date(at);
  const today = new Date(now).toDateString() === when.toDateString();
  return new Intl.DateTimeFormat(
    locale,
    today
      ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }
      : { month: "numeric", day: "numeric" },
  ).format(when);
}

function Item({
  testId,
  glyph,
  kind,
  title,
  body,
  time,
  children,
}: {
  readonly testId: string;
  readonly glyph: GlyphName;
  readonly kind: string;
  readonly title: string;
  readonly body?: string;
  readonly time?: string;
  readonly children?: ReactNode;
}) {
  return (
    <li className="hz-notify-item" data-testid={testId} data-kind={kind}>
      <span className="hz-chip-tile hz-notify-tile" data-kind={kind}>
        <Glyph name={glyph} size={16} />
      </span>
      <span className="hz-notify-text">
        <span className="hz-notify-title">{title}</span>
        {body === undefined || body === "" ? null : <span className="hz-notify-body">{body}</span>}
      </span>
      {time === undefined ? null : <time className="hz-notify-time">{time}</time>}
      {children === undefined ? null : <span className="hz-notify-actions">{children}</span>}
    </li>
  );
}

/** The open list, hook-free: what a test renders. */
export function NotificationList({
  state,
  port,
  locale,
  now,
  onDone,
}: {
  readonly state: SocialUiState;
  readonly port: Pick<
    SocialPort,
    "acceptInvite" | "declineInvite" | "accept" | "decline" | "openWindow"
  >;
  readonly locale: Locale;
  readonly now: number;
  /** Called after an action that leaves the list (Join, Reply, opening Friends). */
  readonly onDone: () => void;
}) {
  const t: SocialStrings = socialStrings(locale);
  const empty =
    state.invites.length === 0 &&
    state.incoming.length === 0 &&
    state.unread.length === 0 &&
    state.notices.length === 0;
  return (
    <div className="hz-window hz-notify-menu" data-testid="notify-menu">
      <div className="hz-window-bar">
        <h2 className="hz-window-title" id="hz-notify-title">
          {t.notifications}
        </h2>
        <button
          type="button"
          className="hz-btn"
          data-testid="notify-friends"
          onClick={() => {
            onDone();
            port.openWindow();
          }}
        >
          {t.openFriends}
        </button>
      </div>
      {empty ? (
        <p className="hz-help hz-notify-empty" data-testid="notify-empty">
          {t.nothingNew}
        </p>
      ) : (
        <ul className="hz-notify-list" aria-labelledby="hz-notify-title">
          {state.invites.map((i) => (
            <Item
              key={`v${i.id}`}
              testId={`notify-invite-${i.fromHandle}`}
              glyph="play"
              kind="invite"
              title={`${i.fromHandle} ${t.invitedYou}`}
              body={`${i.players}/${i.maxPlayers} ${t.inviteInfo}, ${i.difficulty}`}
            >
              <button
                type="button"
                className="hz-btn"
                data-variant="primary"
                disabled={state.busy}
                onClick={() => {
                  onDone();
                  port.acceptInvite(i.id);
                }}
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
            </Item>
          ))}
          {state.incoming.map((r) => (
            <Item
              key={`i${r.id}`}
              testId={`notify-request-${r.handle}`}
              glyph="userPlus"
              kind="request"
              title={`${r.handle} ${t.wantsFriend}`}
            >
              <button
                type="button"
                className="hz-btn"
                data-variant="primary"
                disabled={state.busy}
                onClick={() => port.accept(r.id)}
              >
                {t.accept}
              </button>
              <button
                type="button"
                className="hz-btn"
                disabled={state.busy}
                onClick={() => port.decline(r.id)}
              >
                {t.decline}
              </button>
            </Item>
          ))}
          {state.unread.map((u) => (
            <Item
              key={`m${u.id}`}
              testId={`notify-message-${u.handle}`}
              glyph="message"
              kind="message"
              title={`${u.handle} ${t.sentMessages} (${u.count})`}
              body={u.preview}
              time={noticeTime(u.at, now, locale)}
            >
              <button
                type="button"
                className="hz-btn"
                data-variant="primary"
                onClick={() => {
                  onDone();
                  port.openWindow(u.id);
                }}
              >
                {t.reply}
              </button>
            </Item>
          ))}
          {state.notices.map((n) => (
            <Item
              key={`n${n.id}`}
              testId={`notify-notice-${n.id}`}
              glyph="bell"
              kind={n.seen ? "notice" : "notice-new"}
              title={pickLocalized(locale, n.title, n.titleZh ?? undefined)}
              body={pickLocalized(locale, n.body, n.bodyZh ?? undefined)}
              time={noticeTime(n.at, now, locale)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

/** The bell, its list, and the Friends window they open. Drawn once, in the hub's top bar. */
export function NotificationCenter({
  port,
  chat,
  locale,
}: {
  readonly port: SocialPort;
  readonly chat?: ChatPort | undefined;
  readonly locale: Locale;
}) {
  const state = useSocialState(port);
  const t = socialStrings(locale);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const count = notifyCount(state);
  const close = (): void => {
    setOpen(false);
    port.markNoticesSeen();
  };
  const toggle = (): void => {
    if (open) close();
    else {
      setOpen(true);
      port.refresh();
    }
  };
  return (
    <div
      ref={root}
      className="hz-notify"
      data-testid="notify"
      onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
        if (!open || event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        close();
        root.current?.querySelector<HTMLButtonElement>(".hz-notify-btn")?.focus();
      }}
    >
      <button
        type="button"
        className="hz-icon-btn hz-notify-btn"
        aria-label={
          count > 0 ? `${t.notifications}: ${count} ${t.notificationsNew}` : t.notifications
        }
        aria-expanded={open}
        data-testid="notify-button"
        onClick={toggle}
      >
        <Glyph name="bell" size={20} />
        {count > 0 ? (
          <span className="hz-notify-count" data-testid="notify-count" aria-hidden="true">
            {countText(count)}
          </span>
        ) : null}
      </button>
      {open ? (
        <NotificationList
          state={state}
          port={port}
          locale={locale}
          now={Date.now()}
          onDone={close}
        />
      ) : null}
      {!open && !state.windowOpen && state.invites[0] !== undefined ? (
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
      <FriendsWindow port={port} locale={locale} chat={chat} />
    </div>
  );
}
