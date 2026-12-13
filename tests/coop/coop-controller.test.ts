import { describe, expect, it } from "vitest";
import { createCoopController, type CoopSession } from "@/app/coop";
import { MemoryLobbyServer, MemorySignalingHub, type CoopBackend } from "@/services/net";
import { FakeRtcUniverse } from "../net/fake-rtc";

const flush = async () => {
  for (let i = 0; i < 40; i++) await Promise.resolve();
};

function world() {
  const server = new MemoryLobbyServer();
  const signals = new Map<string, MemorySignalingHub>();
  const rtc = new FakeRtcUniverse();
  const sessions: CoopSession[] = [];
  function player(id: string, name: string) {
    const backend: CoopBackend = {
      lobby: server.as(id),
      openSignaling: (lobbyId, localId) => {
        const hub = signals.get(lobbyId) ?? new MemorySignalingHub();
        signals.set(lobbyId, hub);
        return hub.join(localId);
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
  return { server, player, sessions, rtc };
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
});
