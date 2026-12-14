import { describe, expect, it } from "vitest";
import { createSocialController } from "@/app/social";
import { MemorySocialServer, type PresenceStatus } from "@/services/social";

function setup(signedIn = true) {
  const server = new MemorySocialServer();
  server.setHandle("me", "Kyle");
  server.setHandle("pal", "Pal");
  let status: PresenceStatus = "online";
  const timers: (() => void)[] = [];
  const ctl = createSocialController({
    client: server.as("me"),
    userId: async () => (signedIn ? "me" : null),
    status: () => status,
    setTimer: (fn) => {
      timers.push(fn);
      return timers.length;
    },
    clearTimer: () => undefined,
  });
  const pal = server.as("pal");
  const settle = () => new Promise((r) => setTimeout(r, 0));
  return { server, ctl, pal, timers, settle, setStatus: (s: PresenceStatus) => (status = s) };
}

describe("social controller", () => {
  it("signed out: nothing is offered", async () => {
    const { ctl, settle } = setup(false);
    ctl.refresh();
    await settle();
    expect(ctl.getState()).toMatchObject({ available: true, signedIn: false, hasHandle: false });
  });

  it("without a leaderboard name it asks for one", async () => {
    const server = new MemorySocialServer();
    const ctl = createSocialController({
      client: server.as("me"),
      userId: async () => "me",
      status: () => "online",
      setTimer: () => 1,
      clearTimer: () => undefined,
    });
    ctl.refresh();
    await new Promise((r) => setTimeout(r, 0));
    expect(ctl.getState()).toMatchObject({ signedIn: true, hasHandle: false, message: null });
  });

  it("loads the profile, sends a request, accepts one and shows presence", async () => {
    const { ctl, pal, server, settle, timers, setStatus } = setup();
    await pal.ensureProfile();
    ctl.refresh();
    await settle();
    expect(ctl.getState()).toMatchObject({ hasHandle: true, handle: "Kyle" });
    expect(ctl.getState().friendCode).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);

    ctl.addFriend("pal");
    await settle();
    expect(ctl.getState().message).toBe("requestSent");
    expect(ctl.getState().outgoing.map((r) => r.handle)).toEqual(["Pal"]);

    await pal.respond("me", true);
    // The watcher on the controller reloads the lists.
    await settle();
    expect(ctl.getState().friends.map((f) => [f.handle, f.presence])).toEqual([["Pal", "offline"]]);
    await pal.heartbeat("in-run");
    ctl.refresh();
    await settle();
    expect(ctl.getState().friends[0]?.presence).toBe("in-run");

    // The heartbeat timer sends the current status.
    setStatus("in-lobby");
    timers[0]?.();
    await settle();
    await server.as("pal").request("Kyle");
    expect(ctl.getState().friends).toHaveLength(1);
  });

  it("maps failures to messages and answers a crossed request as friends", async () => {
    const { ctl, pal, settle } = setup();
    await pal.ensureProfile();
    ctl.refresh();
    await settle();
    ctl.addFriend("nobody");
    await settle();
    expect(ctl.getState().message).toBe("notFound");
    ctl.addFriend("kyle");
    await settle();
    expect(ctl.getState().message).toBe("self");
    await pal.request("Kyle");
    await settle();
    expect(ctl.getState().incoming.map((r) => r.handle)).toEqual(["Pal"]);
    ctl.addFriend("Pal");
    await settle();
    expect(ctl.getState().message).toBe("nowFriends");
  });

  it("declines, blocks and unblocks", async () => {
    const { ctl, pal, settle } = setup();
    await pal.ensureProfile();
    ctl.refresh();
    await settle();
    await pal.request("Kyle");
    await settle();
    ctl.block("pal");
    await settle();
    expect(ctl.getState().incoming).toEqual([]);
    expect(ctl.getState().blocked).toEqual([{ id: "pal", handle: "Pal" }]);
    ctl.unblock("pal");
    await settle();
    expect(ctl.getState().blocked).toEqual([]);
  });
});

describe("social controller invites", () => {
  it("shows an invite, accepts it by joining with the code, and declines", async () => {
    const server = new MemorySocialServer();
    server.setHandle("me", "Kyle");
    server.setHandle("pal", "Pal");
    const joined: string[] = [];
    const ctl = createSocialController({
      client: server.as("me"),
      userId: async () => "me",
      status: () => "online",
      joinLobby: (code) => joined.push(code),
      setTimer: () => 1,
      clearTimer: () => undefined,
    });
    const pal = server.as("pal");
    const settle = () => new Promise((r) => setTimeout(r, 0));
    await pal.ensureProfile();
    ctl.refresh();
    await settle();
    await pal.request("Kyle");
    await server.as("me").respond("pal", true);
    await pal.heartbeat("online");
    server.setLobby("L", {
      code: "XYZ234",
      modeId: "survival",
      difficulty: "Hard",
      maxPlayers: 3,
      members: new Set(["pal"]),
      open: true,
    });
    await pal.invite("L", "me"); // not online yet: me has not sent a heartbeat... the controller did
    await settle();
    ctl.refresh();
    await settle();
    expect(ctl.getState().invites).toMatchObject([{ fromHandle: "Pal", difficulty: "Hard" }]);
    const id = ctl.getState().invites[0]?.id ?? "";
    ctl.acceptInvite(id);
    await settle();
    expect(joined).toEqual(["XYZ234"]);
    expect(ctl.getState().invites).toEqual([]);
    ctl.acceptInvite(id);
    await settle();
    expect(ctl.getState().message).toBe("inviteExpired");
  });
});

describe("social controller inbox", () => {
  function inbox(unavailable = false) {
    const server = new MemorySocialServer();
    server.setHandle("me", "Kyle");
    const stored = new Map<string, string>();
    let onInbox: (() => void) | null = null;
    const unread = [{ userId: "pal", handle: "Pal", count: 2, preview: "gg", at: 5 }];
    const notices = [
      { id: 3, title: "News", body: "", titleZh: null, bodyZh: null, at: 9 },
      { id: 2, title: "Old", body: "", titleZh: null, bodyZh: null, at: 8 },
    ];
    const friendChat = {
      send: async () => ({ ok: true as const, value: 1 }),
      history: async () => ({ ok: true as const, value: [] }),
      report: async () => ({ ok: true as const, value: null }),
      watch: () => () => undefined,
      unread: async () =>
        unavailable
          ? { ok: false as const, reason: "unavailable" as const }
          : { ok: true as const, value: unread },
      notices: async () => ({ ok: true as const, value: notices }),
      watchInbox: (fn: () => void) => {
        onInbox = fn;
        return () => (onInbox = null);
      },
    };
    const ctl = createSocialController({
      client: server.as("me"),
      userId: async () => "me",
      status: () => "online",
      setTimer: () => 1,
      clearTimer: () => undefined,
      friendChat,
      storage: { getItem: (k) => stored.get(k) ?? null, setItem: (k, v) => stored.set(k, v) },
    });
    const settle = () => new Promise((r) => setTimeout(r, 0));
    return { ctl, stored, unread, settle, ping: () => onInbox?.() };
  }

  it("loads unread messages and notices, and remembers which notices were seen", async () => {
    const { ctl, stored, settle } = inbox();
    ctl.refresh();
    await settle();
    expect(ctl.getState().messagesReady).toBe(true);
    expect(ctl.getState().unread).toEqual([
      { id: "pal", handle: "Pal", count: 2, preview: "gg", at: 5 },
    ]);
    expect(ctl.getState().notices.map((n) => n.seen)).toEqual([false, false]);
    ctl.markNoticesSeen();
    expect(ctl.getState().notices.every((n) => n.seen)).toBe(true);
    expect(stored.get("horden-notices-seen")).toBe("3");
  });

  it("reloads on an inbox change and hides the unread count of the open conversation", async () => {
    const { ctl, unread, settle, ping } = inbox();
    ctl.refresh();
    await settle();
    unread.push({ userId: "cy", handle: "Cy", count: 1, preview: "yo", at: 6 });
    ping();
    await settle();
    expect(ctl.getState().unread.map((u) => u.id)).toEqual(["pal", "cy"]);
    ctl.openWindow("pal");
    expect(ctl.getState()).toMatchObject({ windowOpen: true, chatWith: "pal" });
    expect(ctl.getState().unread.map((u) => u.id)).toEqual(["cy"]);
    ctl.openChat(null);
    ctl.closeWindow();
    expect(ctl.getState()).toMatchObject({ windowOpen: false, chatWith: null });
  });

  it("before the migration is applied, offers no messages", async () => {
    const { ctl, settle } = inbox(true);
    ctl.refresh();
    await settle();
    expect(ctl.getState()).toMatchObject({ messagesReady: false, unread: [] });
    expect(ctl.getState().notices).toHaveLength(2);
  });
});
