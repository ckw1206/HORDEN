import { describe, expect, it } from "vitest";
import {
  MemorySocialServer,
  PRESENCE_TTL_MS,
  formatFriendCode,
  normalizeFriendCode,
  type SocialClient,
} from "@/services/social";

function world() {
  let t = 1_000_000;
  const server = new MemorySocialServer(() => t);
  const names = { a: "Alice", b: "Bob", c: "Cara" } as const;
  const clients = {} as Record<keyof typeof names, SocialClient>;
  for (const k of ["a", "b", "c"] as const) {
    server.setHandle(k, names[k]);
    clients[k] = server.as(k);
  }
  return { server, ...clients, advance: (ms: number) => (t += ms) };
}

describe("friend codes", () => {
  it("normalise typed variations and refuse look-alikes", () => {
    expect(normalizeFriendCode(" abcd-efgh ")).toBe("ABCDEFGH");
    expect(normalizeFriendCode("ABCD-EFG0")).toBeNull();
    expect(normalizeFriendCode("ABCDEFG")).toBeNull();
    expect(formatFriendCode("ABCDEFGH")).toBe("ABCD-EFGH");
  });
});

describe("MemorySocialServer (the double repeats the SQL rules)", () => {
  it("needs a handle before a profile", async () => {
    const server = new MemorySocialServer();
    expect(await server.as("x").ensureProfile()).toEqual({ ok: false, reason: "no-profile" });
  });

  it("requests by handle, accepts, lists both sides, and removes", async () => {
    const w = world();
    await Promise.all([w.a.ensureProfile(), w.b.ensureProfile()]);
    expect(await w.a.request("nobody")).toEqual({ ok: false, reason: "not-found" });
    expect(await w.a.request("ALICE")).toEqual({ ok: false, reason: "self" });
    expect(await w.a.request("bob")).toEqual({ ok: true, value: "pending" });
    const bobView = await w.b.list();
    expect(bobView.ok && bobView.value.incoming.map((r) => r.handle)).toEqual(["Alice"]);
    expect(await w.b.respond("b", true)).toEqual({ ok: false, reason: "not-found" });
    expect(await w.b.respond("a", true)).toEqual({ ok: true, value: null });
    expect(await w.a.request("Bob")).toEqual({ ok: false, reason: "already-friends" });
    const aliceView = await w.a.list();
    expect(aliceView.ok && aliceView.value.friends.map((f) => f.handle)).toEqual(["Bob"]);
    await w.b.remove("a");
    const after = await w.a.list();
    expect(after.ok && after.value.friends).toEqual([]);
  });

  it("a crossed request accepts, and a code works like a name", async () => {
    const w = world();
    const pa = await w.a.ensureProfile();
    const pb = await w.b.ensureProfile();
    if (!pa.ok || !pb.ok) throw new Error("profiles");
    await w.a.request(formatFriendCode(pb.value.friendCode).toLowerCase());
    expect(await w.b.request(pa.value.friendCode)).toEqual({ ok: true, value: "accepted" });
  });

  it("presence is hidden offline and expires without a heartbeat", async () => {
    const w = world();
    await Promise.all([w.a.ensureProfile(), w.b.ensureProfile()]);
    await w.a.request("bob");
    await w.b.respond("a", true);
    const seen = async () => {
      const r = await w.b.list();
      if (!r.ok) throw new Error("list");
      return r.value.friends[0];
    };
    expect(await seen()).toMatchObject({ online: false, status: null });
    await w.a.heartbeat("in-lobby");
    expect(await seen()).toMatchObject({ online: true, status: "in-lobby" });
    w.advance(PRESENCE_TTL_MS + 1);
    expect(await seen()).toMatchObject({ online: false, status: null });
    await w.a.heartbeat("online");
    await w.a.goOffline();
    expect(await seen()).toMatchObject({ online: false });
  });

  it("blocking removes the friendship and hides existence both ways", async () => {
    const w = world();
    await Promise.all([w.a.ensureProfile(), w.b.ensureProfile()]);
    await w.a.request("bob");
    await w.b.respond("a", true);
    expect(await w.b.block("a")).toEqual({ ok: true, value: null });
    expect(await w.b.block("b")).toEqual({ ok: false, reason: "self" });
    expect(await w.a.request("Bob")).toEqual({ ok: false, reason: "not-found" });
    expect(await w.b.request("Alice")).toEqual({ ok: false, reason: "not-found" });
    const blocks = await w.b.blocks();
    expect(blocks.ok && blocks.value).toEqual([{ userId: "a", handle: "Alice" }]);
    await w.b.unblock("a");
    expect(await w.b.request("Alice")).toEqual({ ok: true, value: "pending" });
  });

  it("limits requests to 20 an hour", async () => {
    const w = world();
    await w.a.ensureProfile();
    const results = [];
    for (let i = 0; i < 22; i++) results.push(await w.a.request(`nobody${i}`));
    expect(results.filter((r) => !r.ok && r.reason === "rate-limited")).toHaveLength(2);
    w.advance(3_600_001);
    expect(await w.a.request("nobody")).toEqual({ ok: false, reason: "not-found" });
  });

  it("tells watchers about their own changes only", async () => {
    const w = world();
    await Promise.all([w.a.ensureProfile(), w.b.ensureProfile()]);
    let fired = 0;
    const off = w.b.watch(() => fired++);
    await w.a.request("bob");
    off();
    await w.a.request("bob");
    expect(fired).toBe(1);
  });
});

describe("MemorySocialServer invites (the double repeats 0005)", () => {
  async function party() {
    const w = world();
    await Promise.all([w.a.ensureProfile(), w.b.ensureProfile(), w.c.ensureProfile()]);
    await w.a.request("bob");
    await w.b.respond("a", true);
    w.server.setLobby("L1", {
      code: "ABCDEF",
      modeId: "survival",
      difficulty: "Normal",
      maxPlayers: 2,
      members: new Set(["a"]),
      open: true,
    });
    return w;
  }

  it("needs an online friend and a member inviter", async () => {
    const w = await party();
    expect(await w.a.invite("L1", "b")).toEqual({ ok: false, reason: "offline" });
    await w.b.heartbeat("online");
    expect(await w.b.invite("L1", "a")).toEqual({ ok: false, reason: "not-member" });
    expect(await w.a.invite("L1", "c")).toEqual({ ok: false, reason: "not-friends" });
    expect(await w.a.invite("L1", "b")).toEqual({ ok: true, value: null });
  });

  it("lists, accepts with the code, and cannot resolve twice", async () => {
    const w = await party();
    await w.b.heartbeat("online");
    await w.a.invite("L1", "b");
    await w.a.invite("L1", "b"); // refreshes, never duplicates
    const list = await w.b.invites();
    expect(list.ok && list.value).toMatchObject([
      { fromHandle: "Alice", players: 1, maxPlayers: 2, difficulty: "Normal" },
    ]);
    const id = list.ok ? (list.value[0]?.id ?? "") : "";
    expect(await w.b.resolveInvite(id, true)).toEqual({ ok: true, value: { code: "ABCDEF" } });
    expect(await w.b.resolveInvite(id, true)).toEqual({ ok: false, reason: "expired" });
    expect(await w.b.invites()).toEqual({ ok: true, value: [] });
  });

  it("expires after five minutes, and when the lobby fills or closes", async () => {
    const w = await party();
    await w.b.heartbeat("online");
    await w.a.invite("L1", "b");
    w.advance(299_000);
    await w.b.heartbeat("online");
    expect((await w.b.invites()).ok).toBe(true);
    w.advance(2_000);
    await w.b.heartbeat("online");
    expect(await w.b.invites()).toEqual({ ok: true, value: [] });
    await w.a.invite("L1", "b");
    const lob = { ...{ code: "ABCDEF", modeId: "survival", difficulty: "Normal", maxPlayers: 2 } };
    w.server.setLobby("L1", { ...lob, members: new Set(["a", "x"]), open: true });
    expect(await w.b.invites()).toEqual({ ok: true, value: [] });
    w.server.setLobby("L1", { ...lob, members: new Set(["a"]), open: false });
    expect(await w.a.invite("L1", "b")).toEqual({ ok: false, reason: "not-open" });
  });

  it("a decline is final and a block hides the inviter", async () => {
    const w = await party();
    await w.b.heartbeat("online");
    await w.a.invite("L1", "b");
    const first = await w.b.invites();
    const id = first.ok ? (first.value[0]?.id ?? "") : "";
    expect(await w.b.resolveInvite(id, false)).toEqual({ ok: true, value: null });
    expect(await w.b.invites()).toEqual({ ok: true, value: [] });
    await w.a.invite("L1", "b");
    await w.b.block("a");
    expect(await w.b.invites()).toEqual({ ok: true, value: [] });
  });
});
