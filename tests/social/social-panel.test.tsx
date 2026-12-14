import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { missingKeys } from "@/ui/root/kit";
import {
  CHAT_IDLE_STATE,
  NotificationList,
  SOCIAL_CATALOG,
  SOCIAL_IDLE_STATE,
  SocialBody,
  countText,
  friendCodeText,
  noticeTime,
  notifyCount,
  socialBadge,
  type ChatPort,
  type SocialPort,
  type SocialUiState,
} from "@/ui/settings";

const port = (state: SocialUiState): SocialPort => ({
  getState: () => state,
  subscribe: () => () => undefined,
  refresh: () => undefined,
  addFriend: () => undefined,
  accept: () => undefined,
  decline: () => undefined,
  remove: () => undefined,
  block: () => undefined,
  unblock: () => undefined,
  acceptInvite: () => undefined,
  declineInvite: () => undefined,
  regenerateCode: () => undefined,
  dismissMessage: () => undefined,
  openWindow: () => undefined,
  closeWindow: () => undefined,
  openChat: () => undefined,
  markNoticesSeen: () => undefined,
});
const chat: ChatPort = {
  getState: () => ({ ...CHAT_IDLE_STATE, available: true, lobbyId: "1" }),
  subscribe: () => () => undefined,
  send: () => undefined,
  mute: () => undefined,
  unmute: () => undefined,
  block: () => undefined,
  report: () => undefined,
  setEnabled: () => undefined,
  dismissError: () => undefined,
};
const on: SocialUiState = {
  ...SOCIAL_IDLE_STATE,
  available: true,
  signedIn: true,
  hasHandle: true,
  handle: "Kyle",
  friendCode: "ABCDEFGH",
  friends: [
    { id: "1", handle: "Ana", presence: "in-lobby" },
    { id: "2", handle: "Bo", presence: "offline" },
  ],
  incoming: [{ id: "3", handle: "Cy" }],
  outgoing: [{ id: "4", handle: "Di" }],
  blocked: [{ id: "5", handle: null }],
};
const html = (s: SocialUiState, locale: "en-US" | "zh-Hant-TW" = "en-US") =>
  renderToStaticMarkup(<SocialBody port={port(s)} locale={locale} chat={chat} />);

describe("SocialBody", () => {
  it("explains each blocked state and offers nothing", () => {
    expect(html(SOCIAL_IDLE_STATE)).toContain("social-unavailable");
    expect(html({ ...on, signedIn: false })).toContain("social-sign-in-first");
    expect(html({ ...on, hasHandle: false })).toContain("social-need-handle");
    expect(html({ ...on, hasHandle: false })).not.toContain("social-add-btn");
  });

  it("opens on the friend list, online first, with the add form and code at the foot", () => {
    const h = html(on);
    expect(h).toContain("Kyle");
    expect(h).toContain("ABCD-EFGH");
    expect(h).toContain("social-add-btn");
    expect(h).toContain("social-friend-Ana");
    expect(h).toContain("In a lobby");
    expect(h).toContain("Requests (1)");
    expect(h.indexOf("social-group-online")).toBeLessThan(h.indexOf("social-group-offline"));
    expect(h.indexOf("social-friends")).toBeLessThan(h.indexOf("social-me"));
    // Remove and Block sit behind each friend's "…" menu.
    expect(h).toContain("social-more-Ana");
  });

  it("offers Message only once friend messages are set up, with the unread count", () => {
    expect(html(on)).not.toContain("social-message-Ana");
    const h = html({
      ...on,
      messagesReady: true,
      unread: [{ id: "1", handle: "Ana", count: 3, preview: "hi", at: 0 }],
    });
    expect(h).toContain("social-message-Bo");
    expect(h).toMatch(/data-testid="social-message-Ana"[^]*?>3</);
  });

  it("shows a friend's conversation in place of the lists", () => {
    const h = html({ ...on, messagesReady: true, chatWith: "1" });
    expect(h).toContain("social-convo");
    expect(h).toContain("social-back");
    expect(h).toContain("chat-input");
    expect(h).toContain("Ana");
    expect(h).not.toContain("social-tabs");
    expect(html({ ...on, chatWith: "1" })).toContain("social-chat-unavailable");
  });

  it("disables actions while busy and shows messages", () => {
    const h = html({ ...on, busy: true, message: "notFound" });
    expect(h).toContain("social-message");
    expect(h).toMatch(
      /data-testid="social-new-code"[^>]*disabled|disabled=""[^>]*data-testid="social-new-code"/,
    );
  });

  it("renders in Traditional Chinese", () => {
    const h = html(on, "zh-Hant-TW");
    expect(h).toContain("你的好友代碼");
    expect(h).toContain("在房間中");
  });

  it("formats the code and counts the badge", () => {
    expect(friendCodeText("ABCDEFGH")).toBe("ABCD-EFGH");
    expect(socialBadge(on)).toBe(1);
    expect(socialBadge(SOCIAL_IDLE_STATE)).toBe(0);
  });

  it("has a Traditional Chinese string for every key", () => {
    expect(missingKeys(SOCIAL_CATALOG, "zh-Hant-TW")).toEqual([]);
  });
});

describe("invites", () => {
  const inv: SocialUiState = {
    ...on,
    invites: [{ id: "i1", fromHandle: "Pal", players: 1, maxPlayers: 3, difficulty: "Hard" }],
  };
  it("counts invites on the Requests tab and in the badge", () => {
    expect(html(inv)).toContain("Requests (2)");
    expect(socialBadge(inv)).toBe(2);
  });
});

describe("NotificationList", () => {
  const now = Date.UTC(2026, 11, 14, 20, 0);
  const list = (s: SocialUiState, locale: "en-US" | "zh-Hant-TW" = "en-US") =>
    renderToStaticMarkup(
      <NotificationList
        state={s}
        port={port(s)}
        locale={locale}
        now={now}
        onDone={() => undefined}
      />,
    );
  const busy: SocialUiState = {
    ...on,
    invites: [{ id: "i1", fromHandle: "Pal", players: 1, maxPlayers: 3, difficulty: "Hard" }],
    unread: [{ id: "1", handle: "Ana", count: 2, preview: "gg", at: now - 60_000 }],
    notices: [
      {
        id: 7,
        title: "Patch out",
        body: "New map",
        titleZh: "更新上線",
        bodyZh: null,
        at: now - 86_400_000 * 3,
        seen: false,
      },
    ],
  };

  it("says what shows here when there is nothing", () => {
    expect(list({ ...on, incoming: [] })).toContain("notify-empty");
  });

  it("lists invites, requests, messages and news, in that order, each with its action", () => {
    const h = list(busy);
    const at = (id: string) => h.indexOf(id);
    expect(at("notify-invite-Pal")).toBeGreaterThan(-1);
    expect(at("notify-invite-Pal")).toBeLessThan(at("notify-request-Cy"));
    expect(at("notify-request-Cy")).toBeLessThan(at("notify-message-Ana"));
    expect(at("notify-message-Ana")).toBeLessThan(at("notify-notice-7"));
    expect(h).toContain("invites you to a lobby");
    expect(h).toContain("wants to be your friend");
    expect(h).toContain("Reply");
    expect(h).toContain("gg");
    expect(h).toContain("Patch out");
  });

  it("is in Traditional Chinese, with the owner's Chinese title when given", () => {
    const h = list(busy, "zh-Hant-TW");
    expect(h).toContain("更新上線");
    expect(h).toContain("New map");
    expect(h).toContain("通知");
  });

  it("counts everything waiting, unseen news included", () => {
    expect(notifyCount(busy)).toBe(1 + 1 + 2 + 1);
    expect(notifyCount({ ...busy, notices: [{ ...busy.notices[0]!, seen: true }] })).toBe(4);
    expect(countText(7)).toBe("7");
    expect(countText(150)).toBe("99+");
  });

  it("writes times as digits only", () => {
    expect(noticeTime(now - 60_000, now, "en-US")).toMatch(/^[\d:/ .]+$/);
    expect(noticeTime(now - 86_400_000 * 3, now, "zh-Hant-TW")).toMatch(/^[\d/ .]+$/);
  });
});
