import { describe, expect, it } from "vitest";
import { createCoopController, type CoopSession } from "@/app/coop";
import {
  MemoryLobbyServer,
  MemorySignalingHub,
  type CoopBackend,
  type IceResult,
} from "@/services/net";
import { FakeRtcUniverse } from "../net/fake-rtc";

const flush = async () => {
  for (let i = 0; i < 40; i++) await Promise.resolve();
};

const RELAY_OK: IceResult = {
  ok: true,
  config: {
    iceServers: [
      { urls: ["turns:turn.test:5349?transport=tcp"], username: "1:u", credential: "c" },
    ],
    expiresAt: 1,
  },
};

function world(relay: () => IceResult = () => RELAY_OK) {
  const server = new MemoryLobbyServer();
  const signals = new Map<string, MemorySignalingHub>();
  const rtc = new FakeRtcUniverse();
  const sessions: CoopSession[] = [];
  const relayCalls: string[] = [];
  function player(id: string, name: string) {
    const backend: CoopBackend = {
      lobby: server.as(id),
      openSignaling: (lobbyId, localId) => {
        const hub = signals.get(lobbyId) ?? new MemorySignalingHub();
        signals.set(lobbyId, hub);
        return hub.join(localId);
      },
      relay: (lobbyId) => {
        relayCalls.push(lobbyId);
        return Promise.resolve(relay());
      },
    };
    const c = createCoopController({
      backend,
      userId: () => Promise.resolve(id),
      contentVersion: "cv1",
      displayName: () => name,
      creatureId: () => "emberling",
      createConnection: () => rtc.create(),
      setTimer: () => 0,
      clearTimer: () => undefined,
      onSessionReady: (s) => sessions.push(s),
    });
    c.refresh();
    return c;
  }
  return { server, player, sessions, rtc, relayCalls };
}

describe("coop controller", () => {
  it("runs create -> join -> ready -> start -> connected for two players", async () => {
    const w = world();
    const host = w.player("h", "Host");
    const guest = w.player("g", "Guest");
    await flush();
    expect(host.getState().signedIn).toBe(true);

    host.create({ difficulty: "Hard", maxPlayers: 2 });
    await flush();
    const code = host.getState().code!;
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    expect(host.getState()).toMatchObject({
      phase: "lobby",
      isHost: true,
      difficulty: "Hard",
      canStart: false,
    });

    guest.join(code.toLowerCase());
    await flush();
    expect(guest.getState().members.map((m) => m.name)).toEqual(["Host", "Guest"]);
    expect(host.getState().members).toHaveLength(2); // the host heard about it through watch()

    guest.setReady(true);
    host.setReady(true);
    await flush();
    expect(host.getState().canStart).toBe(true);
    expect(guest.getState().canStart).toBe(false);

    host.start();
    await flush();
    expect(host.getState().phase).toBe("ready");
    expect(guest.getState().phase).toBe("ready");
    expect(w.sessions.map((s) => s.localSlot).sort()).toEqual([0, 1]);
    expect(host.getState().members.every((m) => m.connected)).toBe(true);
  });

  it("reports failures as messages and stays usable", async () => {
    const w = world();
    const guest = w.player("g", "Guest");
    await flush();
    guest.join("ZZZZZZ");
    await flush();
    expect(guest.getState()).toMatchObject({ phase: "idle", message: "notFound" });
    guest.join("nope");
    expect(guest.getState().message).toBe("notFound");
    guest.dismissMessage();
    expect(guest.getState().message).toBeNull();
  });

  it("returns a guest to the start with a message when the host closes the lobby", async () => {
    const w = world();
    const host = w.player("h", "Host");
    const guest = w.player("g", "Guest");
    await flush();
    host.create({ difficulty: "Normal", maxPlayers: 3 });
    await flush();
    guest.join(host.getState().code!);
    await flush();
    host.leave();
    await flush();
    expect(host.getState().phase).toBe("idle");
    expect(guest.getState()).toMatchObject({ phase: "idle", message: "lobbyClosed", code: null });
  });

  it("says a player could not connect when a link never opens", async () => {
    const w = world();
    w.rtc.blocked = true;
    const host = w.player("h", "Host");
    const guest = w.player("g", "Guest");
    await flush();
    host.create({ difficulty: "Normal", maxPlayers: 2 });
    await flush();
    guest.join(host.getState().code!);
    await flush();
    guest.setReady(true);
    host.setReady(true);
    await flush();
    host.start();
    await flush();
    expect(host.getState().phase).toBe("connecting");
    expect(w.sessions).toHaveLength(0);
  });

  it("asks the relay for credentials once the lobby starts, not before", async () => {
    const w = world();
    const host = w.player("h", "Host");
    const guest = w.player("g", "Guest");
    await flush();
    host.create({ difficulty: "Normal", maxPlayers: 2 });
    await flush();
    guest.join(host.getState().code!);
    await flush();
    guest.setReady(true);
    host.setReady(true);
    await flush();
    expect(w.relayCalls).toEqual([]);
    host.start();
    await flush();
    expect(w.relayCalls).toHaveLength(2);
    expect(host.getState().phase).toBe("ready");
  });

  it("fails clearly, and never connects directly, when the relay is unreachable", async () => {
    const w = world(() => ({ ok: false, reason: "network" }));
    const host = w.player("h", "Host");
    const guest = w.player("g", "Guest");
    await flush();
    host.create({ difficulty: "Normal", maxPlayers: 2 });
    await flush();
    guest.join(host.getState().code!);
    await flush();
    guest.setReady(true);
    host.setReady(true);
    await flush();
    host.start();
    await flush();
    expect(host.getState()).toMatchObject({ phase: "connecting", message: "relayUnavailable" });
    expect(w.sessions).toHaveLength(0);
    expect(w.rtc.connections.size).toBe(0); // no RTCPeerConnection was even created
    // A watch tick must not hammer the credential service again.
    const calls = w.relayCalls.length;
    await flush();
    expect(w.relayCalls).toHaveLength(calls);
  });

  it("says so when the relay is not configured", async () => {
    const w = world(() => ({ ok: false, reason: "not-configured" }));
    const host = w.player("h", "Host");
    const guest = w.player("g", "Guest");
    await flush();
    host.create({ difficulty: "Normal", maxPlayers: 2 });
    await flush();
    guest.join(host.getState().code!);
    await flush();
    guest.setReady(true);
    host.setReady(true);
    await flush();
    host.start();
    await flush();
    expect(host.getState().message).toBe("relayNotConfigured");
  });

  it.each([
    ["unauthenticated", "relayAuth"],
    ["not-member", "relayNotMember"],
    ["missing", "relayMissing"],
  ] as const)("names a %s relay refusal by its own message", async (reason, message) => {
    const w = world(() => ({ ok: false, reason }));
    const host = w.player("h", "Host");
    const guest = w.player("g", "Guest");
    await flush();
    host.create({ difficulty: "Normal", maxPlayers: 2 });
    await flush();
    guest.join(host.getState().code!);
    await flush();
    guest.setReady(true);
    host.setReady(true);
    await flush();
    host.start();
    await flush();
    expect(host.getState().message).toBe(message);
  });
});

describe("coop controller: inviting friends", () => {
  it("lists online friends outside runs, marks an invited one, and un-marks on refusal", async () => {
    const { MemorySocialServer } = await import("@/services/social");
    const social = new MemorySocialServer();
    for (const [id, name] of [
      ["h", "Host"],
      ["f1", "Ana"],
      ["f2", "Bo"],
      ["f3", "Cy"],
    ] as const) {
      social.setHandle(id, name);
      await social.as(id).ensureProfile();
    }
    for (const [id, name] of [
      ["f1", "Ana"],
      ["f2", "Bo"],
      ["f3", "Cy"],
    ] as const) {
      await social.as("h").request(name);
      await social.as(id).respond("h", true);
    }
    await social.as("f1").heartbeat("in-lobby");
    await social.as("f2").heartbeat("in-run");
    // f3 never sent a heartbeat: offline.
    const calls: [string, string][] = [];
    const base = social.as("h");
    let refuse = false;
    const client = {
      ...base,
      invite: async (lobbyId: string, friendId: string) => {
        calls.push([lobbyId, friendId]);
        return refuse
          ? ({ ok: false, reason: "offline" } as const)
          : ({ ok: true, value: null } as const);
      },
    };
    const server = new MemoryLobbyServer();
    const host = createCoopController({
      backend: {
        lobby: server.as("h"),
        openSignaling: () => new MemorySignalingHub().join("h"),
        relay: () => Promise.resolve(RELAY_OK),
      },
      userId: () => Promise.resolve("h"),
      contentVersion: "cv1",
      displayName: () => "Host",
      creatureId: () => "emberling",
      social: client,
      createConnection: () => new FakeRtcUniverse().create(),
      setTimer: () => 0,
      clearTimer: () => undefined,
    });
    host.refresh();
    await flush();
    host.create({ difficulty: "Normal", maxPlayers: 3 });
    await flush();
    expect(host.getState().invitable).toEqual([{ id: "f1", handle: "Ana", invited: false }]);
    host.invite("f1");
    expect(host.getState().invitable[0]?.invited).toBe(true);
    await flush();
    expect(calls).toHaveLength(1);
    expect(calls[0]?.[1]).toBe("f1");
    refuse = true;
    host.invite("f1");
    await flush();
    expect(host.getState().message).toBe("inviteFailed");
    host.dispose();
  });
});
