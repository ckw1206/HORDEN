import { describe, expect, it } from "vitest";
import { createChatController } from "@/app/chat";
import { MemoryChatServer, cleanChatBody } from "@/services/social";

function setup() {
  let t = 1_000_000;
  const members = new Map<string, Set<string>>([["L1", new Set(["a", "b"])]]);
  const blocks = new Set<string>();
  const server = new MemoryChatServer({
    now: () => t,
    isMember: (l, u) => members.get(l)?.has(u) === true,
    isBlocked: (x, y) => blocks.has(`${x}>${y}`) || blocks.has(`${y}>${x}`),
    nameOf: (_l, u) => (u === "a" ? "Ana" : u === "b" ? "Bo" : u),
  });
  return { server, members, blocks, advance: (ms: number) => (t += ms) };
}

describe("cleanChatBody", () => {
  it("strips control and zero-width characters and collapses whitespace", () => {
    expect(cleanChatBody("  hello ​  there\u0007 ")).toBe("hello there");
    expect(cleanChatBody("a‮c")).toBe("ac");
    expect(cleanChatBody("​ \n ")).toBe("");
  });
});

describe("MemoryChatServer (the double repeats 0006)", () => {
  it("only members send and read", async () => {
    const w = setup();
    const out = w.server.as("x");
    expect(await out.send("L1", "hi")).toEqual({ ok: false, reason: "not-member" });
    expect(await out.history("L1", 0)).toEqual({ ok: false, reason: "not-member" });
    expect((await w.server.as("a").send("L1", "hi")).ok).toBe(true);
  });

  it("limits length, rate and duplicates", async () => {
    const w = setup();
    const a = w.server.as("a");
    expect(await a.send("L1", " ")).toEqual({ ok: false, reason: "bad-body" });
    expect(await a.send("L1", "x".repeat(201))).toEqual({ ok: false, reason: "too-long" });
    expect((await a.send("L1", "x".repeat(200))).ok).toBe(true);
    await a.send("L1", "same");
    await a.send("L1", "same");
    expect(await a.send("L1", "same")).toEqual({ ok: false, reason: "duplicate" });
    await a.send("L1", "n1");
    await a.send("L1", "n2");
    await a.send("L1", "n3");
    expect(await a.send("L1", "n4")).toEqual({ ok: false, reason: "rate-limited" });
    w.advance(10_001);
    expect((await a.send("L1", "n4")).ok).toBe(true);
  });

  it("history follows the cursor, hides blocked players and reports store the text", async () => {
    const w = setup();
    const a = w.server.as("a");
    const b = w.server.as("b");
    await a.send("L1", "one");
    await b.send("L1", "two");
    const all = await a.history("L1", 0);
    expect(all.ok && all.value.map((m) => [m.name, m.body])).toEqual([
      ["Ana", "one"],
      ["Bo", "two"],
    ]);
    const after = await a.history("L1", 1);
    expect(after.ok && after.value.map((m) => m.body)).toEqual(["two"]);
    w.blocks.add("a>b");
    const hidden = await a.history("L1", 0);
    expect(hidden.ok && hidden.value.map((m) => m.body)).toEqual(["one"]);
    expect(await a.report(1, "abuse")).toEqual({ ok: false, reason: "self" });
    expect(await a.report(2, "abuse")).toEqual({ ok: true, value: null });
    expect(w.server.reported).toEqual([
      { reporter: "a", reported: "b", reason: "abuse", body: "two" },
    ]);
  });
});

describe("chat controller", () => {
  function controller() {
    const w = setup();
    let lobby: string | null = null;
    const subs = new Set<() => void>();
    const blockedIds = new Set<string>();
    const blocked: string[] = [];
    const store = new Map<string, string>();
    const ctl = createChatController({
      client: w.server.as("a"),
      lobbyId: () => lobby,
      subscribeLobby: (fn) => (subs.add(fn), () => subs.delete(fn)),
      userId: async () => "a",
      blockedIds: () => blockedIds,
      blockUser: (id) => blocked.push(id),
      storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v) },
      now: () => 5,
    });
    const enter = (id: string | null) => {
      lobby = id;
      for (const s of [...subs]) s();
    };
    const settle = () => new Promise((r) => setTimeout(r, 0));
    return { w, ctl, enter, settle, blocked, blockedIds, store };
  }

  it("idle outside a lobby, follows the lobby, loads history and receives new messages", async () => {
    const { w, ctl, enter, settle } = controller();
    expect(ctl.getState().lobbyId).toBeNull();
    await w.server.as("b").send("L1", "before you came");
    enter("L1");
    await settle();
    expect(ctl.getState().lines.map((l) => l.body)).toEqual(["before you came"]);
    await w.server.as("b").send("L1", "live");
    await settle();
    expect(ctl.getState().lines.map((l) => l.body)).toEqual(["before you came", "live"]);
    ctl.send("  hi  all ");
    await settle();
    expect(ctl.getState().lines.at(-1)).toMatchObject({ body: "hi all", mine: true });
    enter(null);
    expect(ctl.getState().lines).toEqual([]);
  });

  it("maps refusals to errors and checks locally first", async () => {
    const { ctl, enter, settle } = controller();
    enter("L1");
    await settle();
    ctl.send("   ");
    expect(ctl.getState().error).toBe("empty");
    ctl.send("x".repeat(201));
    expect(ctl.getState().error).toBe("tooLong");
    for (let i = 0; i < 7; i++) {
      ctl.send(`m${i}`);
      await settle();
    }
    expect(ctl.getState().error).toBe("rateLimited");
    ctl.dismissError();
    expect(ctl.getState().error).toBeNull();
  });

  it("mutes locally, blocks through the friends controller, reports, and remembers the on/off setting", async () => {
    const { w, ctl, enter, settle, blocked, store } = controller();
    enter("L1");
    await settle();
    await w.server.as("b").send("L1", "hey");
    await settle();
    ctl.mute("b");
    expect(ctl.getState().lines).toEqual([]);
    ctl.unmute("b");
    expect(ctl.getState().lines).toHaveLength(1);
    const id = ctl.getState().lines[0]?.id ?? 0;
    ctl.report(id, "spam");
    await settle();
    expect(ctl.getState().error).toBe("reported");
    ctl.block("b");
    expect(blocked).toEqual(["b"]);
    expect(ctl.getState().lines).toEqual([]);
    ctl.setEnabled(false);
    expect(store.get("horden-chat-enabled")).toBe("off");
    ctl.send("ignored while off");
    await settle();
    expect(w.server.as("a").history("L1", 0)).resolves.toMatchObject({ ok: true });
  });
});
