import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { missingKeys } from "@/ui/root/kit";
import {
  SOCIAL_CATALOG,
  SOCIAL_IDLE_STATE,
  SocialBody,
  friendCodeText,
  socialBadge,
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
});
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
  renderToStaticMarkup(<SocialBody port={port(s)} locale={locale} />);

describe("SocialBody", () => {
  it("explains each blocked state and offers nothing", () => {
    expect(html(SOCIAL_IDLE_STATE)).toContain("social-unavailable");
    expect(html({ ...on, signedIn: false })).toContain("social-sign-in-first");
    expect(html({ ...on, hasHandle: false })).toContain("social-need-handle");
    expect(html({ ...on, hasHandle: false })).not.toContain("social-add-btn");
  });

  it("shows the name, the code, the add form and the friends tab", () => {
    const h = html(on);
    expect(h).toContain("Kyle");
    expect(h).toContain("ABCD-EFGH");
    expect(h).toContain("social-add-btn");
    expect(h).toContain("social-friend-Ana");
    expect(h).toContain("In a lobby");
    expect(h).toContain("Requests (1)");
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
  it("lists invites with Join and Decline and counts them in the badge", () => {
    const h = html(inv);
    expect(h).toContain("social-invite-Pal");
    expect(h).toContain("invites you to a lobby (1/3 players, Hard)");
    expect(socialBadge(inv)).toBe(2);
  });
  it("is in Traditional Chinese too", () => {
    expect(html(inv, "zh-Hant-TW")).toContain("邀請你加入房間");
  });
});
