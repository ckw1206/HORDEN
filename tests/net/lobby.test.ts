import { describe, expect, it } from "vitest";
import { MemoryLobbyServer, formatCode, normalizeCode, parseSnapshot } from "@/services/net";

const base = {
  creatureId: "emberling",
  modeId: "survival",
  difficulty: "Normal",
  contentVersion: "cv1",
  maxPlayers: 3,
} as const;

describe("normalizeCode", () => {
  it("accepts typed variations and rejects look-alike characters", () => {
    expect(normalizeCode(" abc-def ")).toBe("ABCDEF");
    expect(normalizeCode("ABC DEF")).toBe("ABCDEF");
    expect(normalizeCode("ABC0EF")).toBeNull();
    expect(normalizeCode("ABCDE")).toBeNull();
    expect(formatCode("ABCDEF")).toBe("ABC-DEF");
  });
});

describe("MemoryLobbyServer (the double repeats the SQL rules)", () => {
  it("creates, joins, readies and starts; the host closes on leave", async () => {
    const server = new MemoryLobbyServer();
    const host = server.as("h");
    const g1 = server.as("g1");
    const created = await host.create({ ...base, displayName: "Host" });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const id = created.snapshot.lobby.id;
    const code = created.snapshot.lobby.code;
    expect(
      await g1.join({
        code: code.toLowerCase(),
        displayName: "G1",
        creatureId: "",
        contentVersion: "cv0",
      }),
    ).toEqual({ ok: false, reason: "version-mismatch" });
    const joined = await g1.join({
      code,
      displayName: "G1",
      creatureId: "",
      contentVersion: "cv1",
    });
    expect(joined.ok && joined.snapshot.members.map((m) => m.slot)).toEqual([0, 1]);
    expect(await host.start(id)).toEqual({ ok: false, reason: "not-ready" });
    expect(await g1.start(id)).toEqual({ ok: false, reason: "not-host" });
    await host.setReady(id, true, null);
    await g1.setReady(id, true, "mage");
    const started = await host.start(id);
    expect(started.ok && started.snapshot.lobby.status).toBe("started");
    expect(
      await server
        .as("late")
        .join({ code, displayName: "L", creatureId: "", contentVersion: "cv1" }),
    ).toEqual({ ok: false, reason: "started" });
    await host.leave();
    expect(await g1.get(id)).toMatchObject({ lobby: { status: "closed" } });
  });

  it("refuses a full lobby and an outsider's reads", async () => {
    const server = new MemoryLobbyServer();
    const r = await server.as("h").create({ ...base, maxPlayers: 2, displayName: "H" });
    if (!r.ok) throw new Error("create");
    const code = r.snapshot.lobby.code;
    await server.as("a").join({ code, displayName: "A", creatureId: "", contentVersion: "cv1" });
    expect(
      await server.as("b").join({ code, displayName: "B", creatureId: "", contentVersion: "cv1" }),
    ).toEqual({ ok: false, reason: "full" });
    expect(await server.as("b").get(r.snapshot.lobby.id)).toBeNull();
    expect(await server.as("x").create({ ...base, displayName: "<b>" })).toEqual({
      ok: false,
      reason: "bad-name",
    });
  });
});

describe("parseSnapshot", () => {
  it("maps the RPC JSON and rejects junk", () => {
    const json = {
      lobby: {
        id: "i",
        code: "ABCDEF",
        host_id: "h",
        mode_id: "survival",
        difficulty: "Hard",
        seed: "42",
        content_version: "cv1",
        max_players: 4,
        status: "open",
      },
      members: [{ user_id: "h", slot: 0, display_name: "H", creature_id: "mage", ready: true }],
    };
    expect(parseSnapshot(json)).toMatchObject({
      lobby: { hostId: "h", seed: "42", maxPlayers: 4 },
      members: [{ userId: "h", ready: true }],
    });
    expect(parseSnapshot(null)).toBeNull();
    expect(parseSnapshot({ lobby: json.lobby })).toBeNull();
  });
});
